-- Pretty Please · 2110 · card payments through Stripe Connect.
--
-- Technicians connect an Express account and choose to take cards. A booking
-- requested from such a technician is paid in the app: once accepted, the client
-- pays the deposit (or the full price) by Stripe Checkout and the webhook confirms
-- the booking. Refunds follow the cancellation policy frozen on the booking.
--
-- Money rules live here; Stripe calls live in the app (apps/web/src/lib/payments.ts),
-- which only ever calls the service-role functions below after Stripe answers.

-- Settings --------------------------------------------------------------------------------------
insert into public.platform_settings (key, value, is_public, description) values
  ('card_payments_enabled',      'false', true,  'Lets technicians who finished Stripe setup take card payments in the app.'),
  ('platform_fee_bps',           '0',     true,  'Pretty Please fee on each card payment, in basis points (100 = 1%). Paid by the technician.'),
  ('processing_fee_bps',         '290',   true,  'Card processing cost passed on to the technician, in basis points.'),
  ('processing_fee_fixed_cents', '30',    true,  'Fixed card processing cost per payment, in cents.')
on conflict (key) do nothing;

-- Range checks for the new settings.
create or replace function private.setting_max(p_key text)
returns numeric
language sql
immutable
as $$
  select case p_key
           when 'subscription_price_cents'   then 100000
           when 'trial_length_months'        then 12
           when 'request_ttl_hours'          then 168
           when 'payment_ttl_hours'          then 72
           when 'min_notice_minutes'         then 10080
           when 'platform_fee_bps'           then 3000
           when 'processing_fee_bps'         then 1000
           when 'processing_fee_fixed_cents' then 500
           when 'subscription_grace_days'    then 30
           when 'max_trial_extension_days'   then 365
           else 1000000 end;
$$;

create or replace function public.admin_set_setting(p_key text, p_value jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_before jsonb;
  v_num    numeric;
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  select value into v_before from public.platform_settings where key = p_key for update;
  if not found then
    raise exception 'Unknown setting %', p_key using errcode = 'P0002';
  end if;
  if jsonb_typeof(v_before) <> jsonb_typeof(p_value) then
    raise exception 'Setting % must stay a %', p_key, jsonb_typeof(v_before) using errcode = '22023';
  end if;
  if jsonb_typeof(p_value) = 'number' then
    v_num := p_value::text::numeric;
    if v_num <> trunc(v_num) or v_num < 0 or v_num > private.setting_max(p_key) then
      raise exception 'Value out of range for %', p_key using errcode = '22023';
    end if;
  end if;
  if p_key = 'trial_reminder_days' and exists (
       select 1 from jsonb_array_elements(p_value) e
        where jsonb_typeof(e) <> 'number' or e::text::numeric not between 1 and 60) then
    raise exception 'Reminder days must be whole numbers from 1 to 60' using errcode = '22023';
  end if;
  if v_before = p_value then
    return;
  end if;
  update public.platform_settings set value = p_value, updated_at = now(), updated_by = auth.uid() where key = p_key;
  insert into public.admin_audit_logs (admin_id, action, target_type, before, after)
  values (auth.uid(), 'setting.update', 'platform_setting',
          jsonb_build_object(p_key, v_before), jsonb_build_object(p_key, p_value));
end;
$$;

-- Connected accounts ------------------------------------------------------------------------------
-- Stripe holds identity and bank details; we keep only the account id and its status.
create table public.stripe_accounts (
  technician_id     uuid primary key references public.technician_profiles (id) on delete cascade,
  stripe_account_id text not null unique,
  charges_enabled   boolean not null default false,
  payouts_enabled   boolean not null default false,
  details_submitted boolean not null default false,
  requirements_due  text[] not null default '{}',
  disabled_reason   text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create trigger stripe_accounts_updated_at before update on public.stripe_accounts
  for each row execute function public.set_updated_at();
alter table public.stripe_accounts enable row level security;
create policy stripe_accounts_read on public.stripe_accounts for select to authenticated
  using (public.owns_technician(technician_id) or public.is_staff());

-- The technician's choice to take cards. Only effective while Stripe says charges are enabled.
alter table public.technician_profiles add column card_payments boolean not null default false;

create or replace function public.protect_card_payments()
returns trigger
language plpgsql
as $$
begin
  if new.card_payments is distinct from old.card_payments and not public.is_privileged() then
    raise exception 'Use the payouts page to change card payments' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger technician_profiles_card_payments before update of card_payments on public.technician_profiles
  for each row execute function public.protect_card_payments();

-- Payouts Stripe reports for connected accounts (shown on the earnings page).
create table public.stripe_payouts (
  stripe_payout_id text primary key,
  technician_id    uuid not null references public.technician_profiles (id) on delete cascade,
  amount_cents     integer not null,
  status           text not null,
  arrival_date     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index stripe_payouts_technician_idx on public.stripe_payouts (technician_id, created_at desc);
alter table public.stripe_payouts enable row level security;
create policy stripe_payouts_read on public.stripe_payouts for select to authenticated
  using (public.owns_technician(technician_id) or public.is_staff());

-- Every webhook event, once. Lets retries and duplicates be ignored safely.
create table public.stripe_events (
  id           text primary key,
  type         text not null,
  account      text,
  received_at  timestamptz not null default now(),
  processed_at timestamptz,
  error        text
);
alter table public.stripe_events enable row level security;

-- Bookings: what's due in the app, and what was paid and refunded ----------------------------------
alter table public.bookings
  add column amount_due_cents   integer not null default 0 check (amount_due_cents >= 0),
  add column paid_cents         integer not null default 0 check (paid_cents >= 0),
  add column refunded_cents     integer not null default 0 check (refunded_cents >= 0),
  add column refund_due_cents   integer check (refund_due_cents >= 0),
  add column balance_settled_at timestamptz,
  add column fee_snapshot       jsonb;

comment on column public.bookings.amount_due_cents is 'Card payment needed to confirm (the deposit, or the full price). 0 for off-platform bookings.';
comment on column public.bookings.refund_due_cents is 'Refund decided at cancellation from the frozen policy. Null when no decision was needed.';
comment on column public.bookings.fee_snapshot is 'Card fee rates frozen at request time, so a later fee change never affects this booking.';

-- Payments: one row per charge or refund ----------------------------------------------------------
alter table public.payments
  add column technician_id              uuid references public.technician_profiles (id),
  add column customer_id                uuid references public.users (id),
  add column stripe_checkout_session_id text unique,
  add column stripe_charge_id           text,
  add column checkout_url               text,
  add column checkout_expires_at        timestamptz,
  add column application_fee_cents      integer not null default 0 check (application_fee_cents >= 0),
  add column refunded_cents             integer not null default 0 check (refunded_cents >= 0),
  add column parent_payment_id          uuid references public.payments (id),
  add column reason                     text check (char_length(reason) <= 500),
  add column initiated_by               uuid references public.users (id),
  add column failure_message            text,
  add column submitted_at               timestamptz,
  add column succeeded_at               timestamptz,
  add constraint payments_refund_parent check ((kind = 'refund') = (parent_payment_id is not null));
create index payments_technician_idx on public.payments (technician_id, created_at desc);
create index payments_parent_idx on public.payments (parent_payment_id);
create index payments_pending_refunds_idx on public.payments (created_at) where kind = 'refund' and status = 'pending';

-- The checkout link belongs to the client alone.
revoke select on public.payments from authenticated;
grant select (id, booking_id, kind, amount_cents, status, created_at, updated_at, technician_id, customer_id,
              application_fee_cents, refunded_cents, parent_payment_id, reason, failure_message, succeeded_at)
  on public.payments to authenticated;

-- Fees ------------------------------------------------------------------------------------------------
create or replace function private.current_fee_snapshot()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'platform_bps',           coalesce((public.setting('platform_fee_bps'))::int, 0),
    'processing_bps',         coalesce((public.setting('processing_fee_bps'))::int, 0),
    'processing_fixed_cents', coalesce((public.setting('processing_fee_fixed_cents'))::int, 0));
$$;

-- Mirrors cardFeeCents() in packages/core/src/payments.ts.
create or replace function private.fee_cents(p_amount integer, p_snapshot jsonb)
returns integer
language sql
immutable
as $$
  select case when coalesce(p_amount, 0) <= 0 then 0 else
    least(p_amount - 1,
          round(p_amount * (coalesce((p_snapshot ->> 'platform_bps')::int, 0) + coalesce((p_snapshot ->> 'processing_bps')::int, 0)) / 10000.0)::int
          + coalesce((p_snapshot ->> 'processing_fixed_cents')::int, 0))
  end;
$$;

-- Can this technician be paid by card right now?
create or replace function private.card_ready(p_technician_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((public.setting('card_payments_enabled'))::boolean, false)
     and exists (select 1 from public.technician_profiles tp join public.stripe_accounts sa on sa.technician_id = tp.id
                  where tp.id = p_technician_id and tp.card_payments and sa.charges_enabled);
$$;

-- For booking pages: does this technician take cards in the app?
create or replace function public.technician_takes_cards(p_technician_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select private.card_ready(p_technician_id);
$$;
grant execute on function public.technician_takes_cards(uuid) to anon, authenticated;

-- Technician switch.
create or replace function public.set_card_payments(p_on boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tid uuid := (select id from public.technician_profiles where user_id = auth.uid());
begin
  if v_tid is null then
    raise exception 'Set up your technician profile first' using errcode = 'P0002';
  end if;
  if p_on and not coalesce((public.setting('card_payments_enabled'))::boolean, false) then
    raise exception 'Card payments aren''t open yet' using errcode = '55000';
  end if;
  if p_on and not exists (select 1 from public.stripe_accounts where technician_id = v_tid and charges_enabled) then
    raise exception 'Finish setting up payouts with Stripe first' using errcode = '55000';
  end if;
  update public.technician_profiles set card_payments = p_on where id = v_tid;
end;
$$;
grant execute on function public.set_card_payments(boolean) to authenticated;

-- Server-side Stripe sync (service role only) ----------------------------------------------------------

create or replace function public.stripe_link_account(p_technician_id uuid, p_account_id text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.stripe_accounts (technician_id, stripe_account_id) values (p_technician_id, p_account_id)
  on conflict (technician_id) do nothing;
$$;

create or replace function public.stripe_sync_account(
  p_account_id text, p_charges boolean, p_payouts boolean, p_details boolean, p_due text[], p_disabled text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tid uuid;
  v_was boolean;
begin
  select technician_id, charges_enabled into v_tid, v_was from public.stripe_accounts where stripe_account_id = p_account_id for update;
  if v_tid is null then
    return null;
  end if;
  update public.stripe_accounts
     set charges_enabled = coalesce(p_charges, false), payouts_enabled = coalesce(p_payouts, false),
         details_submitted = coalesce(p_details, false), requirements_due = coalesce(p_due, '{}'), disabled_reason = p_disabled
   where technician_id = v_tid;
  -- First time it's ready: turn cards on for them (they can switch it off).
  if p_charges and not v_was then
    update public.technician_profiles set card_payments = true where id = v_tid;
    perform private.notify((select user_id from public.technician_profiles where id = v_tid), 'payouts.ready', '{}'::jsonb, 'payouts-ready:' || v_tid);
  elsif not coalesce(p_charges, false) and v_was then
    perform private.notify((select user_id from public.technician_profiles where id = v_tid), 'payouts.needs_attention', '{}'::jsonb);
  end if;
  return v_tid;
end;
$$;

create or replace function public.stripe_record_payout(p_account_id text, p_payout_id text, p_amount integer, p_status text, p_arrival timestamptz)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.stripe_payouts (stripe_payout_id, technician_id, amount_cents, status, arrival_date)
  select p_payout_id, technician_id, p_amount, p_status, p_arrival from public.stripe_accounts where stripe_account_id = p_account_id
  on conflict (stripe_payout_id) do update set status = excluded.status, arrival_date = excluded.arrival_date, updated_at = now();
$$;

-- Webhook bookkeeping: returns false when the event was already handled.
create or replace function public.stripe_begin_event(p_id text, p_type text, p_account text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.stripe_events (id, type, account) values (p_id, p_type, p_account) on conflict (id) do nothing;
  return exists (select 1 from public.stripe_events where id = p_id and processed_at is null);
end;
$$;
create or replace function public.stripe_finish_event(p_id text, p_error text default null)
returns void
language sql
security definer
set search_path = public
as $$
  update public.stripe_events set processed_at = case when p_error is null then now() end, error = p_error where id = p_id;
$$;

-- Booking money -----------------------------------------------------------------------------------

create or replace function private.recalc_booking_money(p_booking_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.bookings b
     set paid_cents = coalesce((select sum(amount_cents) from public.payments
                                 where booking_id = b.id and kind <> 'refund' and status in ('succeeded', 'partially_refunded', 'refunded')), 0),
         refunded_cents = coalesce((select sum(amount_cents) from public.payments
                                     where booking_id = b.id and kind = 'refund' and status = 'succeeded'), 0)
   where b.id = p_booking_id;
$$;

-- Refund rule, mirrors cancellationRefundCents() in packages/core/src/payments.ts:
-- technicians cancelling, requests withdrawn before confirmation and on-time cancellations
-- get everything back; a late cancellation by the client keeps the deposit.
create or replace function private.cancellation_refund(b public.bookings, p_side public.booking_actor, p_late boolean)
returns integer
language sql
immutable
as $$
  select case
    when b.paid_cents - b.refunded_cents <= 0 then 0
    when p_side = 'customer' and b.status = 'confirmed' and p_late
      then greatest(0, b.paid_cents - b.refunded_cents - b.deposit_cents)
    else b.paid_cents - b.refunded_cents
  end;
$$;

-- Splits a refund across the booking's charges (newest first) as pending refund rows.
create or replace function private.queue_refund(p_booking_id uuid, p_amount integer, p_reason text, p_by uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  c record;
  v_left integer := p_amount;
  v_avail integer;
  v_take integer;
  n integer := 0;
begin
  if coalesce(p_amount, 0) <= 0 then
    return 0;
  end if;
  for c in
    select p.* from public.payments p
     where p.booking_id = p_booking_id and p.kind <> 'refund' and p.status in ('succeeded', 'partially_refunded')
     order by p.succeeded_at desc nulls last, p.created_at desc
     for update
  loop
    v_avail := c.amount_cents - c.refunded_cents
               - coalesce((select sum(r.amount_cents) from public.payments r where r.parent_payment_id = c.id and r.status = 'pending'), 0);
    v_take := least(v_left, v_avail);
    continue when v_take <= 0;
    insert into public.payments (booking_id, technician_id, customer_id, kind, amount_cents, status, parent_payment_id,
                                 reason, initiated_by, application_fee_cents)
    values (p_booking_id, c.technician_id, c.customer_id, 'refund', v_take, 'pending', c.id, p_reason, p_by,
            case when c.amount_cents > 0 then round(c.application_fee_cents::numeric * v_take / c.amount_cents)::int else 0 end);
    v_left := v_left - v_take;
    n := n + 1;
    exit when v_left = 0;
  end loop;
  if v_left > 0 then
    raise exception 'That''s more than what can still be refunded' using errcode = '22023';
  end if;
  return n;
end;
$$;

-- What's left to pay on a confirmed booking.
create or replace function private.balance_due(b public.bookings)
returns integer
language sql
immutable
as $$
  select case when b.payment_mode = 'stripe' and b.balance_settled_at is null and b.refunded_cents = 0
                   and b.status in ('confirmed', 'completed')
              then greatest(0, b.total_cents - b.paid_cents) else 0 end;
$$;

-- The state machine gains two system moves for instant booking.
create or replace function public.booking_transition_allowed(
  p_from public.booking_status, p_to public.booking_status, p_actor public.booking_actor)
returns boolean
language sql
immutable
as $$
  select exists (
  select 1 from (values
      ('pending', 'confirmed', 'technician'),
      ('pending', 'confirmed', 'system'),
      ('pending', 'accepted_awaiting_payment', 'technician'),
      ('pending', 'accepted_awaiting_payment', 'system'),
      ('pending', 'declined', 'technician'),
      ('pending', 'expired', 'system'),
      ('pending', 'cancelled', 'customer'),
      ('accepted_awaiting_payment', 'confirmed', 'system'),
      ('accepted_awaiting_payment', 'expired', 'system'),
      ('accepted_awaiting_payment', 'cancelled', 'customer'),
      ('confirmed', 'cancellation_requested', 'customer'),
      ('confirmed', 'cancellation_requested', 'technician'),
      ('cancellation_requested', 'cancelled', 'system'),
      ('cancellation_requested', 'cancelled', 'admin'),
      ('confirmed', 'completed', 'technician'),
      ('confirmed', 'completed', 'system'),
      ('confirmed', 'no_show', 'technician'),
      ('completed', 'disputed', 'customer'),
      ('completed', 'disputed', 'technician'),
      ('no_show', 'disputed', 'customer'),
      ('no_show', 'disputed', 'technician'),
      ('disputed', 'completed', 'admin'),
      ('disputed', 'no_show', 'admin'),
      ('disputed', 'cancelled', 'admin')
    ) as t(f, s, a)
    where t.f = p_from::text and t.s = p_to::text and t.a = p_actor::text
  );
$$;

-- Money columns are system-only, like status.
create or replace function public.protect_booking_money()
returns trigger
language plpgsql
as $$
begin
  if (new.amount_due_cents, new.paid_cents, new.refunded_cents, new.refund_due_cents, new.balance_settled_at, new.fee_snapshot, new.payment_mode)
     is distinct from (old.amount_due_cents, old.paid_cents, old.refunded_cents, old.refund_due_cents, old.balance_settled_at, old.fee_snapshot, old.payment_mode)
     and not public.is_privileged() then
    raise exception 'Payment details are set by the system' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger bookings_protect_money before update on public.bookings
  for each row execute function public.protect_booking_money();

-- Requesting: decide how this booking is paid; instant-book technicians skip the request step.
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
  v_total integer;
  v_deposit integer;
  v_card boolean;
  v_due integer;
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

  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'price_cents', a.price_cents, 'duration_min', a.duration_min) order by a.name), '[]'),
         coalesce(sum(a.price_cents), 0), coalesce(sum(a.duration_min), 0)
    into v_addons, v_addon_cents, v_addon_min
    from public.service_addons a
   where a.service_id = s.id and a.is_active and a.id = any(coalesce(p_addon_ids, '{}'));
  if jsonb_array_length(v_addons) <> coalesce(array_length(array(select distinct unnest(coalesce(p_addon_ids, '{}'))), 1), 0) then
    raise exception 'One of those add-ons isn''t available' using errcode = '22023';
  end if;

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
  v_total := s.price_cents + v_addon_cents;
  v_deposit := least(s.deposit_cents, v_total);
  -- Card payments need something to charge (Stripe's minimum is 50 cents; we use $1).
  v_due := case when v_deposit > 0 then v_deposit else v_total end;
  v_card := private.card_ready(tp.id) and v_due >= 100;

  perform set_config('pp.actor', 'customer', true);
  perform set_config('pp.instant', case when tp.booking_mode = 'instant' then 'on' else '' end, true);
  begin
    insert into public.bookings (
      customer_id, technician_id, service_id, location_id, status, starts_at, ends_at, blocked_until,
      service_snapshot, addons_snapshot, policy_snapshot, subtotal_cents, addons_cents, total_cents,
      deposit_cents, customer_notes, payment_mode, expires_at, amount_due_cents, fee_snapshot)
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
      s.price_cents, v_addon_cents, v_total,
      v_deposit,
      nullif(trim(coalesce(p_notes, '')), ''),
      case when v_card then 'stripe' else 'off_platform' end::public.payment_mode,
      least(now() + make_interval(hours => tp.request_ttl_hours), p_starts_at),
      case when v_card then v_due else 0 end,
      case when v_card then private.current_fee_snapshot() end)
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'That time was just taken. Choose another time.' using errcode = 'PP409';
  end;

  -- Instant booking: no waiting on the technician.
  if tp.booking_mode = 'instant' then
    if v_card then
      update public.bookings set expires_at = least(now() + make_interval(hours => tp.payment_ttl_hours), p_starts_at) where id = v_id;
      perform private.move_booking(v_id, 'accepted_awaiting_payment', 'system', 'Instant booking');
    else
      update public.bookings set expires_at = null where id = v_id;
      perform private.move_booking(v_id, 'confirmed', 'system', 'Instant booking');
    end if;
  end if;
  perform set_config('pp.instant', '', true);
  return v_id;
end;
$$;

-- Accepting a card booking holds the slot while the client pays (never past the start time).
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
  if char_length(coalesce(p_reason, '')) > 500 then
    raise exception 'Keep the message to 500 characters' using errcode = '22023';
  end if;
  if p_accept then
    if b.payment_mode = 'off_platform' then
      update public.bookings set expires_at = null where id = b.id;
      perform private.move_booking(b.id, 'confirmed', 'technician', nullif(trim(coalesce(p_reason, '')), ''));
      return 'confirmed';
    end if;
    update public.bookings
       set expires_at = least(now() + make_interval(hours => (select payment_ttl_hours from public.technician_profiles where id = b.technician_id)), b.starts_at)
     where id = b.id;
    perform private.move_booking(b.id, 'accepted_awaiting_payment', 'technician', nullif(trim(coalesce(p_reason, '')), ''));
    return 'accepted_awaiting_payment';
  end if;
  perform private.move_booking(b.id, 'declined', 'technician', nullif(trim(coalesce(p_reason, '')), ''));
  return 'declined';
end;
$$;

-- Checkout ------------------------------------------------------------------------------------------

-- Called by the client (through the app) before Stripe Checkout opens. Returns what to charge,
-- or the still-open checkout to reuse.
create or replace function public.prepare_booking_payment(p_booking_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bookings;
  v_kind public.payment_kind;
  v_amount integer;
  v_open public.payments;
  v_pay uuid;
  v_account text;
  v_email text;
begin
  select * into b from public.bookings where id = p_booking_id for update;
  if private.booking_side(b) <> 'customer' then
    raise exception 'Only the client can pay for this booking' using errcode = '42501';
  end if;
  if b.payment_mode <> 'stripe' then
    raise exception 'This booking is paid directly to your technician' using errcode = '55000';
  end if;
  if b.status = 'accepted_awaiting_payment' and (b.expires_at <= now() or b.starts_at <= now()) then
    perform private.move_booking(b.id, 'expired', 'system', 'Not paid in time');
    raise exception 'The time to pay ran out, so the slot was released. Book again to choose a time.' using errcode = '55000';
  end if;

  if b.status = 'accepted_awaiting_payment' then
    v_amount := b.amount_due_cents - (b.paid_cents - b.refunded_cents);
    v_kind := case when b.amount_due_cents < b.total_cents then 'deposit' else 'full' end;
  elsif private.balance_due(b) > 0 then
    v_amount := private.balance_due(b);
    v_kind := 'balance';
  else
    raise exception 'There''s nothing to pay on this booking' using errcode = '55000';
  end if;
  if v_amount < 50 then
    raise exception 'There''s nothing to pay on this booking' using errcode = '55000';
  end if;

  select sa.stripe_account_id into v_account from public.stripe_accounts sa where sa.technician_id = b.technician_id and sa.charges_enabled;
  if v_account is null then
    raise exception '% can''t take card payments right now. Message them to arrange payment.', b.service_snapshot ->> 'technician_name'
      using errcode = '55000';
  end if;

  -- Reuse an open checkout for the same amount; close any others.
  select * into v_open from public.payments
   where booking_id = b.id and kind = v_kind and status = 'pending' and amount_cents = v_amount
     and checkout_url is not null and checkout_expires_at > now() + interval '2 minutes'
   order by created_at desc limit 1;
  if v_open.id is not null then
    return jsonb_build_object('payment_id', v_open.id, 'checkout_url', v_open.checkout_url);
  end if;
  update public.payments set status = 'cancelled'
   where booking_id = b.id and kind <> 'refund' and status = 'pending' and stripe_checkout_session_id is null;

  insert into public.payments (booking_id, technician_id, customer_id, kind, amount_cents, status, application_fee_cents)
  values (b.id, b.technician_id, b.customer_id, v_kind, v_amount, 'pending',
          private.fee_cents(v_amount, coalesce(b.fee_snapshot, private.current_fee_snapshot())))
  returning id into v_pay;
  select email into v_email from public.users where id = b.customer_id;

  return jsonb_build_object(
    'payment_id', v_pay,
    'kind', v_kind,
    'amount_cents', v_amount,
    'fee_cents', private.fee_cents(v_amount, coalesce(b.fee_snapshot, private.current_fee_snapshot())),
    'destination', v_account,
    'customer_email', v_email,
    'service', b.service_snapshot ->> 'title',
    'technician_name', b.service_snapshot ->> 'technician_name',
    'starts_at', b.starts_at,
    'timezone', coalesce(b.service_snapshot ->> 'timezone', 'America/Los_Angeles'),
    'pay_by', case when b.status = 'accepted_awaiting_payment' then b.expires_at end);
end;
$$;
grant execute on function public.prepare_booking_payment(uuid) to authenticated;

create or replace function public.attach_checkout_session(p_payment_id uuid, p_session_id text, p_url text, p_expires_at timestamptz)
returns void
language sql
security definer
set search_path = public
as $$
  update public.payments
     set stripe_checkout_session_id = p_session_id, checkout_url = p_url, checkout_expires_at = p_expires_at
   where id = p_payment_id and status = 'pending';
$$;

-- Stripe says the checkout was paid. Idempotent. Confirms the booking, or refunds when the
-- booking closed in the meantime.
create or replace function public.record_checkout_paid(
  p_payment_id uuid, p_session_id text, p_payment_intent text, p_charge text, p_amount integer, p_fee integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pay public.payments;
  b public.bookings;
  v_refunds integer := 0;
begin
  select * into v_pay from public.payments
   where (p_payment_id is not null and id = p_payment_id) or (p_session_id is not null and stripe_checkout_session_id = p_session_id)
   order by (id = p_payment_id) desc
   limit 1
   for update;
  if v_pay.id is null then
    return jsonb_build_object('result', 'unknown');
  end if;
  if v_pay.status in ('succeeded', 'partially_refunded', 'refunded') then
    return jsonb_build_object('result', 'duplicate', 'booking_id', v_pay.booking_id);
  end if;
  select * into b from public.bookings where id = v_pay.booking_id for update;

  update public.payments
     set status = 'succeeded', stripe_checkout_session_id = coalesce(stripe_checkout_session_id, p_session_id),
         stripe_payment_intent_id = p_payment_intent, stripe_charge_id = p_charge,
         amount_cents = coalesce(p_amount, amount_cents), application_fee_cents = coalesce(p_fee, application_fee_cents),
         checkout_url = null, succeeded_at = now(), failure_message = null
   where id = v_pay.id;
  perform private.recalc_booking_money(b.id);
  select * into b from public.bookings where id = b.id;

  if v_pay.kind = 'balance' then
    perform private.note_booking_event(b.id, 'customer', 'Paid the remaining balance (' || to_char(coalesce(p_amount, v_pay.amount_cents) / 100.0, 'FM$999,990.00') || ')');
    return jsonb_build_object('result', 'balance_paid', 'booking_id', b.id);
  end if;

  if b.status = 'accepted_awaiting_payment' and b.paid_cents - b.refunded_cents >= b.amount_due_cents then
    update public.bookings set expires_at = null where id = b.id;
    perform private.move_booking(b.id, 'confirmed', 'system',
      'Paid ' || to_char(coalesce(p_amount, v_pay.amount_cents) / 100.0, 'FM$999,990.00') || ' by card');
    return jsonb_build_object('result', 'confirmed', 'booking_id', b.id);
  end if;

  -- Paid after the slot was released or the booking was already paid: send it straight back.
  v_refunds := private.queue_refund(b.id, coalesce(p_amount, v_pay.amount_cents),
    case when b.status = 'accepted_awaiting_payment' then 'Payment didn''t cover the amount due'
         when b.status in ('confirmed', 'completed') then 'Paid twice'
         else 'Paid after the booking closed' end, null);
  update public.bookings set refund_due_cents = coalesce(refund_due_cents, 0) + coalesce(p_amount, v_pay.amount_cents) where id = b.id;
  return jsonb_build_object('result', 'refund_needed', 'booking_id', b.id, 'refunds', v_refunds);
end;
$$;

-- A checkout closed without paying (expired, abandoned or failed).
create or replace function public.record_checkout_closed(p_session_id text, p_failure text default null)
returns void
language sql
security definer
set search_path = public
as $$
  update public.payments
     set status = case when p_failure is null then 'cancelled' else 'failed' end::public.payment_status,
         failure_message = p_failure, checkout_url = null
   where stripe_checkout_session_id = p_session_id and status = 'pending';
$$;

-- Open checkouts that should be closed: their booking moved on, or Stripe's session timed out.
create or replace function public.claim_stale_checkouts(p_limit integer default 50)
returns table (payment_id uuid, session_id text)
language sql
security definer
set search_path = public
as $$
  select p.id, p.stripe_checkout_session_id
    from public.payments p join public.bookings b on b.id = p.booking_id
   where p.status = 'pending' and p.kind <> 'refund' and p.stripe_checkout_session_id is not null
     and (p.checkout_expires_at < now()
          or (p.kind in ('deposit', 'full') and b.status <> 'accepted_awaiting_payment')
          or (p.kind = 'balance' and private.balance_due(b) = 0))
   order by p.created_at
   limit greatest(1, least(coalesce(p_limit, 50), 200));
$$;

-- Refunds ---------------------------------------------------------------------------------------------

-- Refund rows waiting to be sent to Stripe. Claimed rows aren't handed out again for 10 minutes.
create or replace function public.claim_refunds(p_booking_id uuid default null, p_limit integer default 50)
returns table (refund_id uuid, booking_id uuid, payment_intent text, amount_cents integer)
language sql
security definer
set search_path = public
as $$
  with picked as (
    select r.id from public.payments r
     where r.kind = 'refund' and r.status = 'pending' and r.stripe_refund_id is null
       and (r.submitted_at is null or r.submitted_at < now() - interval '10 minutes')
       and (p_booking_id is null or r.booking_id = p_booking_id)
     order by r.created_at
     limit greatest(1, least(coalesce(p_limit, 50), 200))
     for update skip locked
  ), marked as (
    update public.payments r set submitted_at = now() from picked where r.id = picked.id
    returning r.id, r.booking_id, r.parent_payment_id, r.amount_cents
  )
  select m.id, m.booking_id, parent.stripe_payment_intent_id, m.amount_cents
    from marked m join public.payments parent on parent.id = m.parent_payment_id;
$$;

-- Stripe's answer for one refund (from the API call or the webhook). Idempotent.
create or replace function public.record_refund_result(p_refund_id uuid, p_stripe_refund_id text, p_status text, p_failure text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.payments;
  v_parent public.payments;
  b public.bookings;
  v_new public.payment_status := case p_status when 'succeeded' then 'succeeded'
                                               when 'failed' then 'failed' when 'canceled' then 'failed'
                                               else 'pending' end;
begin
  select * into r from public.payments where id = p_refund_id and kind = 'refund' for update;
  if r.id is null or r.status in ('succeeded', 'failed') then
    return;
  end if;
  update public.payments
     set stripe_refund_id = coalesce(p_stripe_refund_id, stripe_refund_id), status = v_new,
         failure_message = case when v_new = 'failed' then coalesce(p_failure, 'Stripe couldn''t send this refund') end,
         succeeded_at = case when v_new = 'succeeded' then now() end
   where id = r.id;
  if v_new <> 'succeeded' then
    return;
  end if;
  update public.payments p
     set refunded_cents = p.refunded_cents + r.amount_cents,
         status = case when p.refunded_cents + r.amount_cents >= p.amount_cents then 'refunded' else 'partially_refunded' end::public.payment_status
   where p.id = r.parent_payment_id
  returning * into v_parent;
  perform private.recalc_booking_money(r.booking_id);
  select * into b from public.bookings where id = r.booking_id;
  perform private.notify(b.customer_id, 'payment.refunded',
    jsonb_build_object('booking_id', b.id, 'service', b.service_snapshot ->> 'title', 'starts_at', b.starts_at,
                       'technician_name', b.service_snapshot ->> 'technician_name', 'amount_cents', r.amount_cents),
    'refund:' || r.id);
end;
$$;

-- A refund Stripe told us about. Usually one we started (metadata carries our id); one made
-- in the Stripe dashboard is recorded too.
create or replace function public.record_stripe_refund(
  p_stripe_refund_id text, p_payment_intent text, p_amount integer, p_status text, p_refund_id uuid default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_parent public.payments;
begin
  select id into v_id from public.payments
   where kind = 'refund' and (stripe_refund_id = p_stripe_refund_id or (p_refund_id is not null and id = p_refund_id))
   limit 1;
  if v_id is null then
    select * into v_parent from public.payments where stripe_payment_intent_id = p_payment_intent and kind <> 'refund';
    if v_parent.id is null then
      return;
    end if;
    insert into public.payments (booking_id, technician_id, customer_id, kind, amount_cents, status, parent_payment_id, reason, stripe_refund_id, submitted_at,
                                 application_fee_cents)
    values (v_parent.booking_id, v_parent.technician_id, v_parent.customer_id, 'refund', p_amount, 'pending', v_parent.id,
            'Refunded in Stripe', p_stripe_refund_id, now(),
            case when v_parent.amount_cents > 0 then round(v_parent.application_fee_cents::numeric * p_amount / v_parent.amount_cents)::int else 0 end)
    returning id into v_id;
  end if;
  perform public.record_refund_result(v_id, p_stripe_refund_id, p_status);
end;
$$;

-- Cancelling: decide the refund from the frozen policy, then finish the cancellation.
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
  v_refund integer;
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
    v_refund := private.cancellation_refund(b, 'customer', false);
    update public.bookings set cancelled_by = auth.uid(), cancel_reason = v_reason, cancel_late = false,
                               refund_due_cents = case when b.paid_cents > 0 then v_refund end where id = b.id;
    perform private.queue_refund(b.id, v_refund, 'Request withdrawn', auth.uid());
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
  v_refund := private.cancellation_refund(b, v_side, v_late);
  update public.bookings set cancelled_by = auth.uid(), cancel_reason = v_reason, cancel_late = v_late,
                             refund_due_cents = case when b.paid_cents > 0 then v_refund end where id = b.id;
  perform private.move_booking(b.id, 'cancellation_requested', v_side, v_reason);
  perform private.queue_refund(b.id, v_refund,
    case when v_side = 'technician' then 'Technician cancelled'
         when v_late then 'Late cancellation: deposit kept' else 'Cancelled in time' end, auth.uid());
  -- Refunds go out in the background; the slot frees up now.
  perform private.move_booking(b.id, 'cancelled', 'system',
                               case when v_late then 'Cancelled inside the free-cancellation window' else 'Cancelled' end);
  return 'cancelled';
end;
$$;

-- The technician took the rest in person.
create or replace function public.mark_balance_paid(p_booking_id uuid)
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
    raise exception 'Only the technician can do this' using errcode = '42501';
  end if;
  if private.balance_due(b) = 0 then
    raise exception 'There''s no balance left on this booking' using errcode = '55000';
  end if;
  update public.bookings set balance_settled_at = now() where id = b.id;
  perform private.note_booking_event(b.id, 'technician', 'Marked the remaining balance as paid in person');
end;
$$;
grant execute on function public.mark_balance_paid(uuid) to authenticated;

-- Admin refunds and disputes -----------------------------------------------------------------------------

create or replace function public.admin_refund_booking(p_booking_id uuid, p_amount integer, p_reason text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bookings;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  n integer;
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  select * into b from public.bookings where id = p_booking_id for update;
  if b.id is null then
    raise exception 'Booking not found' using errcode = 'P0002';
  end if;
  if char_length(coalesce(v_reason, '')) < 5 then
    raise exception 'Say why you''re refunding' using errcode = '22023';
  end if;
  if coalesce(p_amount, 0) <= 0 then
    raise exception 'Enter an amount to refund' using errcode = '22023';
  end if;
  n := private.queue_refund(b.id, p_amount, v_reason, auth.uid());
  update public.bookings set refund_due_cents = coalesce(refund_due_cents, 0) + p_amount where id = b.id;
  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, before, after)
  values (auth.uid(), 'booking.refund', 'booking', b.id,
          jsonb_build_object('paid_cents', b.paid_cents, 'refunded_cents', b.refunded_cents),
          jsonb_build_object('refund_cents', p_amount, 'reason', v_reason));
  perform private.note_booking_event(b.id, 'admin', 'Refund of ' || to_char(p_amount / 100.0, 'FM$999,990.00') || ' started by Pretty Please');
  return n;
end;
$$;
grant execute on function public.admin_refund_booking(uuid, integer, text) to authenticated;

-- A refund Stripe couldn't send: try it again.
create or replace function public.admin_retry_refund(p_refund_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.payments;
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  select * into r from public.payments where id = p_refund_id and kind = 'refund' for update;
  if r.id is null or r.status <> 'failed' then
    raise exception 'Only failed refunds can be retried' using errcode = '55000';
  end if;
  update public.payments set status = 'pending', stripe_refund_id = null, submitted_at = null, failure_message = null where id = r.id;
  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, before, after)
  values (auth.uid(), 'refund.retry', 'booking', r.booking_id, jsonb_build_object('refund_id', r.id, 'failure', r.failure_message), '{}'::jsonb);
end;
$$;
grant execute on function public.admin_retry_refund(uuid) to authenticated;

drop function if exists public.admin_resolve_dispute(uuid, public.booking_status, text);
create or replace function public.admin_resolve_dispute(p_booking_id uuid, p_outcome public.booking_status, p_note text, p_refund_cents integer default 0)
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
  if coalesce(p_refund_cents, 0) < 0 or coalesce(p_refund_cents, 0) > b.paid_cents - b.refunded_cents then
    raise exception 'The refund can be at most %', to_char((b.paid_cents - b.refunded_cents) / 100.0, 'FM$999,990.00') using errcode = '22023';
  end if;
  if coalesce(p_refund_cents, 0) > 0 then
    perform private.queue_refund(b.id, p_refund_cents, 'Dispute decision: ' || v_note, auth.uid());
    update public.bookings set refund_due_cents = coalesce(refund_due_cents, 0) + p_refund_cents where id = b.id;
  end if;
  perform private.move_booking(b.id, p_outcome, 'admin', v_note);
  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, before, after)
  values (auth.uid(), 'booking.resolve_dispute', 'booking', b.id,
          jsonb_build_object('status', b.status),
          jsonb_build_object('status', p_outcome, 'note', v_note, 'refund_cents', coalesce(p_refund_cents, 0)));
end;
$$;
grant execute on function public.admin_resolve_dispute(uuid, public.booking_status, text, integer) to authenticated;

-- Earnings -------------------------------------------------------------------------------------------------

-- Totals for the signed-in technician, from payment records only.
create or replace function public.my_earnings(p_from timestamptz, p_to timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tid uuid := (select id from public.technician_profiles where user_id = auth.uid());
  v jsonb;
begin
  if v_tid is null then
    raise exception 'Technicians only' using errcode = '42501';
  end if;
  with charges as (
    select * from public.payments where technician_id = v_tid and kind <> 'refund'
       and status in ('succeeded', 'partially_refunded', 'refunded') and succeeded_at >= p_from and succeeded_at < p_to
  ), refunds as (
    select * from public.payments where technician_id = v_tid and kind = 'refund' and status = 'succeeded'
       and succeeded_at >= p_from and succeeded_at < p_to
  )
  select jsonb_build_object(
    'gross_cents',      coalesce((select sum(amount_cents) from charges), 0),
    'refunds_cents',    coalesce((select sum(amount_cents) from refunds), 0),
    'fees_cents',       coalesce((select sum(application_fee_cents) from charges), 0) - coalesce((select sum(application_fee_cents) from refunds), 0),
    'net_cents',        coalesce((select sum(amount_cents - application_fee_cents) from charges), 0)
                        - coalesce((select sum(amount_cents - application_fee_cents) from refunds), 0),
    'payments',         (select count(*) from charges),
    'completed_paid',   (select count(*) from public.bookings b where b.technician_id = v_tid and b.status = 'completed'
                           and b.payment_mode = 'stripe' and b.paid_cents > 0 and b.starts_at >= p_from and b.starts_at < p_to),
    'pending_refunds_cents', coalesce((select sum(amount_cents) from public.payments where technician_id = v_tid and kind = 'refund' and status = 'pending'), 0)
  ) into v;
  return v;
end;
$$;
grant execute on function public.my_earnings(timestamptz, timestamptz) to authenticated;

-- Notifications for the payment steps ----------------------------------------------------------------------
create or replace function private.notify_booking_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bookings;
  v_tech_user uuid;
  v_payload jsonb;
  v_other uuid;
begin
  select * into b from public.bookings where id = new.booking_id;
  select user_id into v_tech_user from public.technician_profiles where id = b.technician_id;
  v_payload := jsonb_build_object(
    'booking_id', b.id, 'service', b.service_snapshot ->> 'title', 'starts_at', b.starts_at,
    'technician_name', b.service_snapshot ->> 'technician_name',
    'customer_name', (select first_name from public.users where id = b.customer_id),
    'reason', new.reason, 'proposed_starts_at', b.proposed_starts_at,
    'amount_cents', b.amount_due_cents, 'expires_at', b.expires_at, 'paid', b.payment_mode = 'stripe');

  if new.from_status = new.to_status then
    v_other := case when new.actor = 'customer' then v_tech_user else b.customer_id end;
    if new.reason like 'Proposed a new time%' then
      perform private.notify(v_other, 'booking.reschedule_proposed', v_payload);
    elsif new.reason like 'Moved to%' then
      perform private.notify(v_other, 'booking.rescheduled', v_payload);
    elsif new.reason = 'Kept the original time' then
      perform private.notify(v_other, 'booking.reschedule_declined', v_payload);
    elsif new.reason like 'Paid the remaining balance%' then
      perform private.notify(v_tech_user, 'booking.balance_paid', v_payload || jsonb_build_object('amount_cents', b.total_cents - b.amount_due_cents));
    end if;
    return new;
  end if;

  case new.to_status
    when 'pending' then
      -- Instant bookings announce themselves once they're settled below.
      if coalesce(current_setting('pp.instant', true), '') <> 'on' then
        perform private.notify(v_tech_user, 'booking.requested', v_payload);
      end if;
    when 'accepted_awaiting_payment' then
      perform private.notify(b.customer_id, 'booking.payment_due', v_payload);
      if new.actor = 'system' then
        perform private.notify(v_tech_user, 'booking.instant', v_payload || '{"awaiting_payment":true}');
      end if;
    when 'confirmed' then
      if new.actor = 'system' and new.reason like 'Paid%' then
        perform private.notify(b.customer_id, 'booking.paid', v_payload || jsonb_build_object('amount_cents', b.paid_cents));
        perform private.notify(v_tech_user, 'booking.payment_received', v_payload || jsonb_build_object('amount_cents', b.paid_cents));
      else
        perform private.notify(b.customer_id, 'booking.confirmed', v_payload);
        if new.actor = 'system' and new.reason = 'Instant booking' then
          perform private.notify(v_tech_user, 'booking.instant', v_payload);
        end if;
      end if;
    when 'declined' then
      perform private.notify(b.customer_id, 'booking.declined', v_payload);
    when 'expired' then
      perform private.notify(b.customer_id, 'booking.expired', v_payload || jsonb_build_object('unpaid', new.from_status = 'accepted_awaiting_payment'));
      if new.from_status = 'accepted_awaiting_payment' then
        perform private.notify(v_tech_user, 'booking.payment_expired', v_payload);
      end if;
    when 'cancelled' then
      if new.actor = 'admin' then
        perform private.notify(b.customer_id, 'booking.dispute_resolved', v_payload || jsonb_build_object('outcome', 'cancelled'));
        perform private.notify(v_tech_user, 'booking.dispute_resolved', v_payload || jsonb_build_object('outcome', 'cancelled'));
      else
        perform private.notify(case when b.cancelled_by = b.customer_id then v_tech_user else b.customer_id end,
                               'booking.cancelled', v_payload || jsonb_build_object('by', case when b.cancelled_by = b.customer_id then 'customer' else 'technician' end,
                                                                                     'late', b.cancel_late, 'reason', b.cancel_reason,
                                                                                     'refund_cents', b.refund_due_cents));
      end if;
    when 'completed' then
      if new.actor = 'admin' then
        perform private.notify(b.customer_id, 'booking.dispute_resolved', v_payload || jsonb_build_object('outcome', 'completed'));
        perform private.notify(v_tech_user, 'booking.dispute_resolved', v_payload || jsonb_build_object('outcome', 'completed'));
      else
        perform private.notify(b.customer_id, 'booking.review_invite', v_payload, 'review:' || b.id);
      end if;
    when 'no_show' then
      if new.actor = 'admin' then
        perform private.notify(b.customer_id, 'booking.dispute_resolved', v_payload || jsonb_build_object('outcome', 'no_show'));
        perform private.notify(v_tech_user, 'booking.dispute_resolved', v_payload || jsonb_build_object('outcome', 'no_show'));
      else
        perform private.notify(b.customer_id, 'booking.no_show', v_payload);
      end if;
    when 'disputed' then
      perform private.notify(case when new.actor = 'customer' then v_tech_user else b.customer_id end, 'booking.disputed', v_payload);
    else
      null;
  end case;
  return new;
end;
$$;

-- Clients see payment handles (pilot) and card payments the same way.
drop policy if exists payment_methods_confirmed_client on public.technician_payment_methods;
create policy payment_methods_confirmed_client on public.technician_payment_methods for select to authenticated
  using (exists (select 1 from public.bookings b
                  where b.technician_id = technician_payment_methods.technician_id
                    and b.customer_id = auth.uid()
                    and b.payment_mode = 'off_platform'
                    and b.status in ('confirmed', 'cancellation_requested', 'completed')));

-- Permissions -------------------------------------------------------------------------------------------------
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.stripe_link_account(uuid, text)',
    'public.stripe_sync_account(text, boolean, boolean, boolean, text[], text)',
    'public.stripe_record_payout(text, text, integer, text, timestamptz)',
    'public.stripe_begin_event(text, text, text)',
    'public.stripe_finish_event(text, text)',
    'public.attach_checkout_session(uuid, text, text, timestamptz)',
    'public.record_checkout_paid(uuid, text, text, text, integer, integer)',
    'public.record_checkout_closed(text, text)',
    'public.claim_stale_checkouts(integer)',
    'public.claim_refunds(uuid, integer)',
    'public.record_refund_result(uuid, text, text, text)',
    'public.record_stripe_refund(text, text, integer, text, uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
revoke execute on function private.queue_refund(uuid, integer, text, uuid) from public, anon, authenticated;
revoke execute on function private.recalc_booking_money(uuid) from public, anon, authenticated;
