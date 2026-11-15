-- Pretty Please · 1600 · booking: requests, responses, cancellations, reschedules,
-- outcomes, disputes, payment handles and the jobs that expire and complete bookings.
-- Every status change goes through these functions; the client never sets status.

alter table public.bookings
  add column cancel_late boolean,
  add column dispute_reason text check (char_length(dispute_reason) <= 2000);

comment on column public.bookings.cancel_late is 'True when cancelled inside the free-cancellation window (Phase 1: informational).';

-- Payment handles (pilot) ------------------------------------------------------------------
-- Shown to a client only once their booking is confirmed, labeled as not processed by us.
create table public.technician_payment_methods (
  id            uuid primary key default gen_random_uuid(),
  technician_id uuid not null references public.technician_profiles (id) on delete cascade,
  kind          text not null check (kind in ('venmo', 'zelle', 'cash_app', 'paypal', 'apple_cash', 'cash', 'other')),
  handle        text check (char_length(handle) <= 80),
  created_at    timestamptz not null default now(),
  unique (technician_id, kind)
);
alter table public.technician_payment_methods enable row level security;

create policy payment_methods_owner on public.technician_payment_methods for all to authenticated
  using (public.owns_technician(technician_id)) with check (public.owns_technician(technician_id));
create policy payment_methods_confirmed_client on public.technician_payment_methods for select to authenticated
  using (exists (select 1 from public.bookings b
                  where b.technician_id = technician_payment_methods.technician_id
                    and b.customer_id = auth.uid()
                    and b.status in ('confirmed', 'cancellation_requested', 'completed')));

-- Helpers ------------------------------------------------------------------------------------

-- System moves (expiry, auto-complete) aren't attributed to whoever happened to trigger them.
create or replace function public.log_booking_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.booking_actor := coalesce(nullif(current_setting('pp.actor', true), ''), 'customer')::public.booking_actor;
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.booking_events (booking_id, from_status, to_status, actor, actor_id, reason)
    values (new.id, case when tg_op = 'UPDATE' then old.status end, new.status, v_actor,
            case when v_actor = 'system' then null else auth.uid() end,
            nullif(current_setting('pp.reason', true), ''));
  end if;
  return new;
end;
$$;

-- Moves a booking with a named actor; the guard trigger checks the state machine.
create or replace function private.move_booking(p_booking_id uuid, p_to public.booking_status, p_actor public.booking_actor, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform set_config('pp.actor', p_actor::text, true);
  perform set_config('pp.reason', coalesce(p_reason, ''), true);
  update public.bookings set status = p_to where id = p_booking_id;
  perform set_config('pp.reason', '', true);
end;
$$;

-- Adds a timeline entry that isn't a status change (reschedules).
create or replace function private.note_booking_event(p_booking_id uuid, p_actor public.booking_actor, p_reason text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.booking_events (booking_id, from_status, to_status, actor, actor_id, reason)
  select id, status, status, p_actor, auth.uid(), p_reason from public.bookings where id = p_booking_id;
$$;

-- Requests and payment holds that ran out of time, or whose start time passed unanswered.
create or replace function private.expire_stale_bookings(p_technician_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  n integer := 0;
begin
  for r in
    select id from public.bookings
     where status in ('pending', 'accepted_awaiting_payment')
       and (expires_at <= now() or starts_at <= now())
       and (p_technician_id is null or technician_id = p_technician_id)
     for update skip locked
  loop
    perform private.move_booking(r.id, 'expired', 'system', 'No response in time');
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- The caller's side of a booking, or an error if they're not part of it.
create or replace function private.booking_side(b public.bookings)
returns public.booking_actor
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if b.id is null then
    raise exception 'Booking not found' using errcode = 'P0002';
  end if;
  if b.customer_id = auth.uid() then
    return 'customer';
  elsif public.owns_technician(b.technician_id) then
    return 'technician';
  end if;
  raise exception 'Booking not found' using errcode = 'P0002';
end;
$$;

-- Requesting -----------------------------------------------------------------------------------

create or replace function public.request_booking(
  p_service_id  uuid,
  p_addon_ids   uuid[],
  p_starts_at   timestamptz,
  p_location_id uuid default null,
  p_notes       text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  s   public.services;
  tp  public.technician_profiles;
  loc public.service_locations;
  pol public.cancellation_policies;
  v_addons   jsonb;
  v_addon_cents integer;
  v_addon_min   integer;
  v_duration integer;
  v_blocked  integer;
  v_id uuid;
  v_off_platform boolean := coalesce((public.setting('pilot_off_platform_payments'))::boolean, true);
begin
  if auth.uid() is null then
    raise exception 'Log in to book' using errcode = '42501';
  end if;
  if not public.is_email_verified() then
    raise exception 'Confirm your email address before booking' using errcode = '42501';
  end if;
  select * into s from public.services where id = p_service_id and is_active and archived_at is null;
  if s.id is null then
    raise exception 'That service isn''t available any more' using errcode = 'P0002';
  end if;
  select * into tp from public.technician_profiles where id = s.technician_id;
  if tp.user_id = auth.uid() then
    raise exception 'You can''t book yourself' using errcode = '22023';
  end if;
  if not public.is_technician_bookable(tp.id) or not private.in_good_standing(tp.user_id) then
    raise exception 'This technician isn''t taking bookings right now' using errcode = 'P0002';
  end if;
  if char_length(coalesce(p_notes, '')) > 1000 then
    raise exception 'Keep notes to 1,000 characters' using errcode = '22023';
  end if;
  if (select count(*) from public.bookings where customer_id = auth.uid() and status = 'pending') >= 10
     or (select count(*) from public.bookings where customer_id = auth.uid() and technician_id = tp.id and status = 'pending') >= 3 then
    raise exception 'You have several requests waiting already. Wait for a reply, or cancel one first.' using errcode = '54000';
  end if;

  -- Add-ons must belong to this service.
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'price_cents', a.price_cents, 'duration_min', a.duration_min) order by a.name), '[]'),
         coalesce(sum(a.price_cents), 0), coalesce(sum(a.duration_min), 0)
    into v_addons, v_addon_cents, v_addon_min
    from public.service_addons a
   where a.service_id = s.id and a.is_active and a.id = any(coalesce(p_addon_ids, '{}'));
  if jsonb_array_length(v_addons) <> coalesce(array_length(array(select distinct unnest(coalesce(p_addon_ids, '{}'))), 1), 0) then
    raise exception 'One of those add-ons isn''t available' using errcode = '22023';
  end if;

  -- Where: the chosen area, or the only one.
  if p_location_id is null then
    if (select count(*) from public.service_locations where technician_id = tp.id and is_active) > 1 then
      raise exception 'Choose where you''d like your appointment' using errcode = '22023';
    end if;
    select * into loc from public.service_locations where technician_id = tp.id and is_active limit 1;
  else
    select * into loc from public.service_locations where id = p_location_id and technician_id = tp.id and is_active;
    if loc.id is null then
      raise exception 'That location isn''t available' using errcode = '22023';
    end if;
  end if;

  v_duration := s.duration_min + v_addon_min;
  v_blocked := private.blocked_minutes(v_duration, s.buffer_min, tp.buffer_minutes);

  perform private.expire_stale_bookings(tp.id);
  if p_starts_at is null or extract(epoch from p_starts_at)::bigint % 900 <> 0
     or not private.slot_is_open(tp.id, p_starts_at, v_duration, v_blocked) then
    raise exception 'That time isn''t available. Choose another time.' using errcode = 'PP409';
  end if;

  pol := public.effective_cancellation_policy(tp.id);

  perform set_config('pp.actor', 'customer', true);
  begin
    insert into public.bookings (
      customer_id, technician_id, service_id, location_id, status, starts_at, ends_at, blocked_until,
      service_snapshot, addons_snapshot, policy_snapshot, subtotal_cents, addons_cents, total_cents,
      deposit_cents, customer_notes, payment_mode, expires_at)
    values (
      auth.uid(), tp.id, s.id, loc.id, 'pending', p_starts_at,
      p_starts_at + make_interval(mins => v_duration),
      p_starts_at + make_interval(mins => v_blocked),
      jsonb_build_object('title', s.title, 'description', s.description, 'price_cents', s.price_cents,
                         'price_type', s.price_type, 'duration_min', v_duration, 'prep_notes', s.prep_notes,
                         'category', (select name from public.service_categories where id = s.category_id),
                         'technician_name', tp.display_name, 'technician_slug', tp.slug,
                         'location_label', loc.public_label, 'location_kind', loc.kind, 'timezone', tp.timezone),
      v_addons,
      jsonb_build_object('name', pol.name, 'free_until_hours', pol.free_until_hours, 'description', pol.description),
      s.price_cents, v_addon_cents, s.price_cents + v_addon_cents,
      least(s.deposit_cents, s.price_cents + v_addon_cents),
      nullif(trim(coalesce(p_notes, '')), ''),
      case when v_off_platform then 'off_platform' else 'stripe' end::public.payment_mode,
      least(now() + make_interval(hours => tp.request_ttl_hours), p_starts_at))
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'That time was just taken. Choose another time.' using errcode = 'PP409';
  end;
  return v_id;
end;
$$;

-- Technician answers ------------------------------------------------------------------------------

create or replace function public.respond_to_booking(p_booking_id uuid, p_accept boolean, p_reason text default null)
returns public.booking_status
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bookings;
begin
  select * into b from public.bookings where id = p_booking_id for update;
  if private.booking_side(b) <> 'technician' then
    raise exception 'Only the technician can answer a request' using errcode = '42501';
  end if;
  if b.status <> 'pending' then
    raise exception 'This request was already answered' using errcode = '55000';
  end if;
  if b.expires_at <= now() or b.starts_at <= now() then
    perform private.move_booking(b.id, 'expired', 'system', 'No response in time');
    return 'expired';
  end if;
  if p_accept then
    if b.payment_mode = 'off_platform' then
      update public.bookings set expires_at = null where id = b.id;
      perform private.move_booking(b.id, 'confirmed', 'technician', nullif(trim(coalesce(p_reason, '')), ''));
      return 'confirmed';
    end if;
    -- Phase 2: payment collected on-platform.
    update public.bookings set expires_at = now() + make_interval(hours => (select payment_ttl_hours from public.technician_profiles where id = b.technician_id))
     where id = b.id;
    perform private.move_booking(b.id, 'accepted_awaiting_payment', 'technician');
    return 'accepted_awaiting_payment';
  end if;
  if char_length(coalesce(p_reason, '')) > 500 then
    raise exception 'Keep the message to 500 characters' using errcode = '22023';
  end if;
  perform private.move_booking(b.id, 'declined', 'technician', nullif(trim(coalesce(p_reason, '')), ''));
  return 'declined';
end;
$$;

-- Cancelling -------------------------------------------------------------------------------------

create or replace function public.cancel_booking(p_booking_id uuid, p_reason text default null)
returns public.booking_status
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bookings;
  v_side public.booking_actor;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_late boolean;
begin
  select * into b from public.bookings where id = p_booking_id for update;
  v_side := private.booking_side(b);
  if char_length(coalesce(v_reason, '')) > 500 then
    raise exception 'Keep the reason to 500 characters' using errcode = '22023';
  end if;

  if b.status in ('pending', 'accepted_awaiting_payment') then
    if v_side <> 'customer' then
      raise exception 'Decline the request instead' using errcode = '55000';
    end if;
    update public.bookings set cancelled_by = auth.uid(), cancel_reason = v_reason, cancel_late = false where id = b.id;
    perform private.move_booking(b.id, 'cancelled', 'customer', coalesce(v_reason, 'Request withdrawn'));
    return 'cancelled';
  end if;

  if b.status <> 'confirmed' then
    raise exception 'This booking can''t be cancelled now' using errcode = '55000';
  end if;
  if b.starts_at <= now() then
    raise exception 'This appointment has started. Report an issue instead.' using errcode = '55000';
  end if;
  if v_side = 'technician' and v_reason is null then
    raise exception 'Tell your client why you''re cancelling' using errcode = '22023';
  end if;
  v_late := v_side = 'customer'
            and now() > b.starts_at - make_interval(hours => coalesce((b.policy_snapshot ->> 'free_until_hours')::int, 24));
  update public.bookings set cancelled_by = auth.uid(), cancel_reason = v_reason, cancel_late = v_late where id = b.id;
  perform private.move_booking(b.id, 'cancellation_requested', v_side, v_reason);
  -- Phase 1 has no refunds to work out, so the system completes the cancellation at once.
  perform private.move_booking(b.id, 'cancelled', 'system',
                               case when v_late then 'Cancelled inside the free-cancellation window' else 'Cancelled' end);
  return 'cancelled';
end;
$$;

-- Rescheduling: one side proposes, the other approves. The booking stays confirmed meanwhile.

create or replace function public.propose_reschedule(p_booking_id uuid, p_starts_at timestamptz)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bookings;
  v_side public.booking_actor;
  v_duration integer;
  v_blocked integer;
begin
  select * into b from public.bookings where id = p_booking_id for update;
  v_side := private.booking_side(b);
  if b.status <> 'confirmed' or b.starts_at <= now() then
    raise exception 'Only upcoming confirmed bookings can be moved' using errcode = '55000';
  end if;
  if not private.in_good_standing(auth.uid()) then
    raise exception 'Your account can''t make changes right now' using errcode = '42501';
  end if;
  v_duration := extract(epoch from b.ends_at - b.starts_at)::int / 60;
  v_blocked := extract(epoch from b.blocked_until - b.starts_at)::int / 60;
  if p_starts_at = b.starts_at then
    raise exception 'Choose a different time' using errcode = '22023';
  end if;
  if extract(epoch from p_starts_at)::bigint % 900 <> 0
     or not private.slot_is_open(b.technician_id, p_starts_at, v_duration, v_blocked, b.id) then
    raise exception 'That time isn''t available. Choose another time.' using errcode = 'PP409';
  end if;
  update public.bookings set proposed_starts_at = p_starts_at, proposed_by = auth.uid() where id = b.id;
  perform private.note_booking_event(b.id, v_side,
    'Proposed a new time: ' || to_char(p_starts_at at time zone coalesce(b.service_snapshot ->> 'timezone', 'America/Los_Angeles'), 'Dy Mon FMDD, FMHH12:MI AM'));
end;
$$;

create or replace function public.respond_reschedule(p_booking_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bookings;
  v_side public.booking_actor;
  v_duration integer;
  v_blocked integer;
begin
  select * into b from public.bookings where id = p_booking_id for update;
  v_side := private.booking_side(b);
  if b.proposed_starts_at is null or b.status <> 'confirmed' then
    raise exception 'There''s no new time waiting for an answer' using errcode = '55000';
  end if;
  if not p_accept then
    update public.bookings set proposed_starts_at = null, proposed_by = null where id = b.id;
    perform private.note_booking_event(b.id, v_side,
      case when b.proposed_by = auth.uid() then 'Withdrew the new time' else 'Kept the original time' end);
    return;
  end if;
  if b.proposed_by = auth.uid() then
    raise exception 'The other person needs to approve the new time' using errcode = '42501';
  end if;
  v_duration := extract(epoch from b.ends_at - b.starts_at)::int / 60;
  v_blocked := extract(epoch from b.blocked_until - b.starts_at)::int / 60;
  if not private.slot_is_open(b.technician_id, b.proposed_starts_at, v_duration, v_blocked, b.id, true)
     or b.proposed_starts_at <= now() then
    raise exception 'That time isn''t available any more' using errcode = 'PP409';
  end if;
  begin
    update public.bookings
       set starts_at = b.proposed_starts_at,
           ends_at = b.proposed_starts_at + make_interval(mins => v_duration),
           blocked_until = b.proposed_starts_at + make_interval(mins => v_blocked),
           proposed_starts_at = null, proposed_by = null
     where id = b.id;
  exception when exclusion_violation then
    raise exception 'That time was just taken' using errcode = 'PP409';
  end;
  perform private.note_booking_event(b.id, v_side,
    'Moved to ' || to_char(b.proposed_starts_at at time zone coalesce(b.service_snapshot ->> 'timezone', 'America/Los_Angeles'), 'Dy Mon FMDD, FMHH12:MI AM'));
end;
$$;

-- After the appointment ---------------------------------------------------------------------------

create or replace function public.mark_booking_outcome(p_booking_id uuid, p_outcome public.booking_status)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bookings;
begin
  select * into b from public.bookings where id = p_booking_id for update;
  if private.booking_side(b) <> 'technician' then
    raise exception 'Only the technician can mark the outcome' using errcode = '42501';
  end if;
  if p_outcome not in ('completed', 'no_show') then
    raise exception 'Choose completed or no-show' using errcode = '22023';
  end if;
  if b.status <> 'confirmed' then
    raise exception 'Only confirmed bookings can be marked' using errcode = '55000';
  end if;
  if b.starts_at > now() then
    raise exception 'You can mark this after the appointment starts' using errcode = '55000';
  end if;
  perform private.move_booking(b.id, p_outcome, 'technician');
end;
$$;

-- Report an issue: within 7 days of the appointment. Completed or no-show bookings become disputed.
create or replace function public.report_booking_issue(p_booking_id uuid, p_category public.report_category, p_details text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bookings;
  v_side public.booking_actor;
  v_details text := nullif(trim(coalesce(p_details, '')), '');
begin
  select * into b from public.bookings where id = p_booking_id for update;
  v_side := private.booking_side(b);
  if not public.is_email_verified() then
    raise exception 'Your account can''t send reports right now' using errcode = '42501';
  end if;
  if char_length(coalesce(v_details, '')) < 10 or char_length(v_details) > 2000 then
    raise exception 'Tell us what happened (a sentence or two)' using errcode = '22023';
  end if;
  if exists (select 1 from public.reports where reporter_id = auth.uid() and subject_type = 'booking'
               and subject_id = b.id and status in ('open', 'investigating')) then
    raise exception 'You''ve already reported this booking' using errcode = '23505';
  end if;
  if b.starts_at > now() or b.status not in ('confirmed', 'completed', 'no_show', 'disputed') then
    raise exception 'Issues can be reported once the appointment has started' using errcode = '55000';
  end if;
  if now() > b.ends_at + interval '7 days' then
    raise exception 'Issues can be reported up to 7 days after the appointment' using errcode = '55000';
  end if;
  insert into public.reports (reporter_id, subject_type, subject_id, category, details)
  values (auth.uid(), 'booking', b.id, p_category, v_details);
  if b.status in ('completed', 'no_show') then
    update public.bookings set dispute_reason = v_details where id = b.id;
    perform private.move_booking(b.id, 'disputed', v_side, 'Reported an issue');
  end if;
end;
$$;

create or replace function public.admin_resolve_dispute(p_booking_id uuid, p_outcome public.booking_status, p_note text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bookings;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  select * into b from public.bookings where id = p_booking_id for update;
  if b.id is null then
    raise exception 'Booking not found' using errcode = 'P0002';
  end if;
  if b.status <> 'disputed' then
    raise exception 'This booking isn''t disputed' using errcode = '55000';
  end if;
  if p_outcome not in ('completed', 'no_show', 'cancelled') then
    raise exception 'Choose completed, no-show or cancelled' using errcode = '22023';
  end if;
  if char_length(coalesce(v_note, '')) < 5 then
    raise exception 'Say what was decided' using errcode = '22023';
  end if;
  perform private.move_booking(b.id, p_outcome, 'admin', v_note);
  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, before, after)
  values (auth.uid(), 'booking.resolve_dispute', 'booking', b.id,
          jsonb_build_object('status', b.status), jsonb_build_object('status', p_outcome, 'note', v_note));
end;
$$;

-- Admin booking list --------------------------------------------------------------------------------

create or replace function public.admin_bookings(p_status text default null, p_limit integer default 25, p_offset integer default 0)
returns table (id uuid, status public.booking_status, starts_at timestamptz, service_title text, total_cents integer,
               customer_id uuid, customer_name text, technician_id uuid, technician_name text, created_at timestamptz, total bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then
    raise exception 'Staff only' using errcode = '42501';
  end if;
  return query
  select b.id, b.status, b.starts_at, b.service_snapshot ->> 'title', b.total_cents,
         b.customer_id, trim(u.first_name || ' ' || u.last_name), b.technician_id, tp.display_name, b.created_at,
         count(*) over ()
    from public.bookings b
    join public.users u on u.id = b.customer_id
    join public.technician_profiles tp on tp.id = b.technician_id
   where p_status is null or b.status::text = p_status
   order by b.created_at desc
   limit least(greatest(coalesce(p_limit, 25), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

-- Scheduled jobs ------------------------------------------------------------------------------------
-- Run every 5 minutes (pg_cron below, or the /api/cron route with CRON_SECRET).

create or replace function public.run_booking_jobs()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_expired integer;
  v_completed integer := 0;
  r record;
begin
  v_expired := private.expire_stale_bookings();
  -- Confirmed appointments the technician didn't mark are completed 24 hours after they end.
  for r in select id from public.bookings where status = 'confirmed' and ends_at < now() - interval '24 hours' for update skip locked loop
    perform private.move_booking(r.id, 'completed', 'system', 'Completed automatically 24 hours after the appointment');
    v_completed := v_completed + 1;
  end loop;
  return jsonb_build_object('expired', v_expired, 'completed', v_completed);
end;
$$;

revoke execute on function public.run_booking_jobs() from public, anon, authenticated;
grant execute on function public.run_booking_jobs() to service_role;
revoke execute on function private.expire_stale_bookings(uuid) from public, anon, authenticated;
revoke execute on function private.move_booking(uuid, public.booking_status, public.booking_actor, text) from public, anon, authenticated;
revoke execute on function private.note_booking_event(uuid, public.booking_actor, text) from public, anon, authenticated;

grant execute on function public.request_booking(uuid, uuid[], timestamptz, uuid, text) to authenticated;
grant execute on function public.respond_to_booking(uuid, boolean, text) to authenticated;
grant execute on function public.cancel_booking(uuid, text) to authenticated;
grant execute on function public.propose_reschedule(uuid, timestamptz) to authenticated;
grant execute on function public.respond_reschedule(uuid, boolean) to authenticated;
grant execute on function public.mark_booking_outcome(uuid, public.booking_status) to authenticated;
grant execute on function public.report_booking_issue(uuid, public.report_category, text) to authenticated;
grant execute on function public.admin_resolve_dispute(uuid, public.booking_status, text) to authenticated;
grant execute on function public.admin_bookings(text, integer, integer) to authenticated;
revoke execute on function public.request_booking(uuid, uuid[], timestamptz, uuid, text) from anon;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('pp-booking-jobs', '*/5 * * * *', 'select public.run_booking_jobs()');
  end if;
end $$;
