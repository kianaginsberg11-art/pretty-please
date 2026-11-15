-- Pretty Please · 1500 · availability: open times, time off, cancellation policy choice
-- Mirrors packages/core/src/availability.ts (computeSlots). This SQL is authoritative:
-- booking requests and reschedules are checked here, never only in the browser.

-- Time a booking blocks: the appointment plus the larger of the service's clean-up
-- time and the technician's gap between clients.
create or replace function private.blocked_minutes(p_duration integer, p_service_buffer integer, p_technician_gap integer)
returns integer
language sql
immutable
as $$
  select p_duration + greatest(coalesce(p_service_buffer, 0), coalesce(p_technician_gap, 0));
$$;

-- Working time between two instants: weekly hours (in the technician's own time
-- zone, so daylight-saving changes are handled) plus extra hours, minus time off.
create or replace function private.open_time(p_technician_id uuid, p_from timestamptz, p_to timestamptz)
returns tstzmultirange
language sql
stable
security definer
set search_path = public
as $$
  with tp as (
    select timezone from public.technician_profiles where id = p_technician_id
  ), days as (
    select d::date as day
      from tp, generate_series((p_from at time zone tp.timezone)::date - 1,
                               (p_to at time zone tp.timezone)::date + 1, interval '1 day') d
  ), weekly as (
    select tstzrange((days.day + r.start_time) at time zone tp.timezone,
                     (days.day + r.end_time) at time zone tp.timezone, '[)') as r
      from days, tp, public.availability_rules r
     where r.technician_id = p_technician_id and r.weekday = extract(dow from days.day)
  ), extra as (
    select tstzrange(starts_at, ends_at, '[)') from public.availability_exceptions
     where technician_id = p_technician_id and kind = 'extra_hours' and ends_at > p_from and starts_at < p_to
  ), off as (
    select tstzrange(starts_at, ends_at, '[)') as r from public.availability_exceptions
     where technician_id = p_technician_id and kind = 'blocked' and ends_at > p_from and starts_at < p_to
  )
  select (coalesce((select range_agg(x.r) from (select r from weekly union all select * from extra) x), '{}'::tstzmultirange)
          - coalesce((select range_agg(r) from off), '{}'::tstzmultirange))
         * tstzmultirange(tstzrange(p_from, p_to, '[)'));
$$;

-- Time already taken: bookings that hold the slot, and synced calendar busy blocks.
create or replace function private.busy_time(p_technician_id uuid, p_from timestamptz, p_to timestamptz, p_exclude_booking uuid default null)
returns tstzmultirange
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(range_agg(r), '{}'::tstzmultirange) from (
    select b.blocked_range as r from public.bookings b
     where b.technician_id = p_technician_id
       and b.status in ('pending', 'accepted_awaiting_payment', 'confirmed', 'cancellation_requested')
       and (b.expires_at is null or b.status not in ('pending', 'accepted_awaiting_payment') or b.expires_at > now())
       and b.id is distinct from p_exclude_booking
       and b.blocked_range && tstzrange(p_from, p_to, '[)')
    union all
    select tstzrange(e.starts_at, e.ends_at, '[)') from public.external_busy_blocks e
     where e.technician_id = p_technician_id and e.ends_at > p_from and e.starts_at < p_to
  ) x;
$$;

-- Is one specific time bookable? Used by request_booking and reschedules.
create or replace function private.slot_is_open(
  p_technician_id uuid, p_starts_at timestamptz, p_duration_min integer, p_blocked_min integer,
  p_exclude_booking uuid default null, p_ignore_notice boolean default false)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  tp public.technician_profiles;
  v_end timestamptz := p_starts_at + make_interval(mins => p_duration_min);
  v_blocked timestamptz := p_starts_at + make_interval(mins => p_blocked_min);
begin
  select * into tp from public.technician_profiles where id = p_technician_id;
  if tp.id is null then
    return false;
  end if;
  if not p_ignore_notice and p_starts_at < now() + make_interval(mins => tp.min_notice_minutes) then
    return false;
  end if;
  if p_starts_at > now() + make_interval(days => tp.max_advance_days) then
    return false;
  end if;
  return private.open_time(p_technician_id, p_starts_at - interval '1 day', v_blocked + interval '1 day')
           @> tstzrange(p_starts_at, v_end, '[)')
     and not (private.busy_time(p_technician_id, p_starts_at, v_blocked, p_exclude_booking)
              && tstzrange(p_starts_at, v_blocked, '[)'));
end;
$$;

-- Bookable start times for a service (with optional add-ons) over a range of days.
-- Starts land on the quarter hour.
create or replace function public.get_available_slots(
  p_service_id uuid,
  p_addon_ids uuid[] default '{}',
  p_from timestamptz default null,
  p_days integer default 14,
  p_exclude_booking uuid default null)
returns table (starts_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  s  public.services;
  tp public.technician_profiles;
  v_duration integer;
  v_blocked  integer;
  v_from timestamptz;
  v_to   timestamptz;
  v_open tstzmultirange;
  v_busy tstzmultirange;
begin
  select * into s from public.services where id = p_service_id and is_active and archived_at is null;
  if s.id is null then
    return;
  end if;
  select * into tp from public.technician_profiles where id = s.technician_id;
  if not public.is_technician_bookable(tp.id) or not private.in_good_standing(tp.user_id) then
    return;
  end if;
  select s.duration_min + coalesce(sum(a.duration_min), 0) into v_duration
    from public.service_addons a
   where a.service_id = s.id and a.is_active and a.id = any(coalesce(p_addon_ids, '{}'));
  v_blocked := private.blocked_minutes(v_duration, s.buffer_min, tp.buffer_minutes);

  v_from := greatest(coalesce(p_from, now()), now() + make_interval(mins => tp.min_notice_minutes));
  v_to   := least(coalesce(p_from, now()) + make_interval(days => least(greatest(coalesce(p_days, 14), 1), 62)),
                  now() + make_interval(days => tp.max_advance_days));
  if v_to <= v_from then
    return;
  end if;
  v_open := private.open_time(tp.id, v_from, v_to + make_interval(mins => v_duration));
  v_busy := private.busy_time(tp.id, v_from, v_to + make_interval(mins => v_blocked), p_exclude_booking);

  return query
  select distinct t
    from unnest(v_open) w,
         generate_series(to_timestamp(ceil(extract(epoch from greatest(lower(w), v_from)) / 900) * 900),
                         upper(w) - make_interval(mins => v_duration),
                         interval '15 minutes') t
   where t < v_to
     and w @> tstzrange(t, t + make_interval(mins => v_duration), '[)')
     and not (v_busy && tstzrange(t, t + make_interval(mins => v_blocked), '[)'))
   order by t;
end;
$$;
grant execute on function public.get_available_slots(uuid, uuid[], timestamptz, integer, uuid) to anon, authenticated;

-- Does this technician have any open time in the next N days (for their shortest service)?
create or replace function private.has_open_time(p_technician_id uuid, p_days integer)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.get_available_slots(
      (select id from public.services where technician_id = p_technician_id and is_active and archived_at is null
        order by duration_min limit 1), '{}', now(), p_days)
  );
$$;
grant execute on function private.has_open_time(uuid, integer) to anon, authenticated;

-- Time off and extra hours ------------------------------------------------------------

alter table public.availability_exceptions
  add constraint availability_exceptions_max_length check (ends_at - starts_at <= interval '62 days');

create or replace function public.guard_availability_exception()
returns trigger
language plpgsql
as $$
begin
  if public.is_privileged() then
    return new;
  end if;
  if tg_op = 'INSERT' and new.ends_at <= now() then
    raise exception 'That time has already passed' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger availability_exceptions_guard before insert or update on public.availability_exceptions
  for each row execute function public.guard_availability_exception();

-- Cancellation policy: technicians pick 24, 48 or 72 hours; null means the platform default.
create or replace function public.effective_cancellation_policy(p_technician_id uuid)
returns public.cancellation_policies
language sql
stable
security definer
set search_path = public
as $$
  select cp.* from public.cancellation_policies cp
   where cp.id = coalesce((select cancellation_policy_id from public.technician_profiles where id = p_technician_id),
                          (select id from public.cancellation_policies where is_default limit 1));
$$;
grant execute on function public.effective_cancellation_policy(uuid) to anon, authenticated;
