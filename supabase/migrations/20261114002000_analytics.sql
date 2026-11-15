-- Pretty Please · 2000 · analytics and hardening: demo-data labeling, admin KPIs with
-- date and college filters, and a daily series for charts.

-- Demo accounts (supabase/seed-demo.sql) are flagged and left out of every metric.
alter table public.users add column is_demo boolean not null default false;

create or replace function public.protect_demo_flag()
returns trigger
language plpgsql
as $$
begin
  if new.is_demo is distinct from old.is_demo and not public.is_privileged() then
    raise exception 'is_demo is set by the system' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger users_protect_demo before update of is_demo on public.users
  for each row execute function public.protect_demo_flag();

-- Events from demo accounts are synthetic, whoever records them.
create or replace function public.flag_synthetic_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Runs as owner, so check the session role directly: only server code may mark events synthetic.
  if new.is_synthetic and current_setting('role', true) in ('anon', 'authenticated') then
    raise exception 'Events cannot be marked synthetic from the app' using errcode = '42501';
  end if;
  if new.user_id is not null and exists (select 1 from public.users where id = new.user_id and is_demo) then
    new.is_synthetic := true;
  end if;
  if new.college_id is null and new.user_id is not null then
    select college_id into new.college_id from public.users where id = new.user_id;
  end if;
  return new;
end;
$$;
create trigger analytics_events_flag before insert on public.analytics_events
  for each row execute function public.flag_synthetic_event();

-- The insert policy compares is_synthetic before the trigger runs; keep it checking the client's value.
drop policy analytics_insert on public.analytics_events;
create policy analytics_insert on public.analytics_events for insert
  with check ((user_id is null or user_id = auth.uid())
              and char_length(props::text) <= 2000
              and name in ('search_performed', 'profile_viewed', 'booking_started', 'booking_requested', 'booking_responded',
                           'booking_cancelled', 'message_sent', 'favorite_added', 'review_submitted', 'signup_completed'));
grant insert on public.analytics_events to anon, authenticated;

create index analytics_events_college_time_idx on public.analytics_events (college_id, created_at desc);
create index bookings_created_idx on public.bookings (created_at);

-- Which college a booking belongs to: the technician's.
create or replace function private.booking_college(p_technician_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select college_id from public.technician_profiles where id = p_technician_id;
$$;

create or replace function public.admin_kpis(p_from timestamptz, p_to timestamptz, p_college uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  with b as (
    select bk.* from public.bookings bk
      join public.users cu on cu.id = bk.customer_id
      join public.technician_profiles tp on tp.id = bk.technician_id
      join public.users tu on tu.id = tp.user_id
     where bk.created_at >= p_from and bk.created_at < p_to
       and not cu.is_demo and not tu.is_demo
       and (p_college is null or tp.college_id = p_college)
  ), firsts as (
    select e.booking_id, min(e.created_at) filter (where e.to_status in ('confirmed', 'accepted_awaiting_payment', 'declined')) as answered_at
      from public.booking_events e where e.booking_id in (select id from b) group by e.booking_id
  ), ev as (
    select * from public.analytics_events
     where created_at >= p_from and created_at < p_to and not is_synthetic
       and (p_college is null or college_id = p_college)
  ), reviews as (
    select r.* from public.reviews r join b on b.id = r.booking_id where r.status = 'published'
  )
  select jsonb_build_object(
    'new_clients', (select count(*) from public.users u join public.user_roles ur on ur.user_id = u.id and ur.role = 'customer'
                     where u.created_at >= p_from and u.created_at < p_to and not u.is_demo and u.deleted_at is null
                       and (p_college is null or u.college_id = p_college)),
    'new_technicians', (select count(*) from public.technician_profiles tp join public.users u on u.id = tp.user_id
                         where tp.created_at >= p_from and tp.created_at < p_to and not u.is_demo
                           and (p_college is null or tp.college_id = p_college)),
    'approved_technicians', (select count(*) from public.technician_status_events e join public.technician_profiles tp on tp.id = e.technician_id
                              join public.users u on u.id = tp.user_id
                              where e.to_status = 'approved' and e.created_at >= p_from and e.created_at < p_to and not u.is_demo
                                and (p_college is null or tp.college_id = p_college)),
    'live_technicians', (select count(*) from public.technician_profiles tp join public.users u on u.id = tp.user_id
                          where tp.approval_status = 'approved' and private.in_good_standing(tp.user_id) and not u.is_demo
                            and (p_college is null or tp.college_id = p_college)),
    'searches', (select count(*) from ev where name = 'search_performed'),
    'profile_views', (select count(*) from ev where name = 'profile_viewed'),
    'booking_starts', (select count(*) from ev where name = 'booking_started'),
    'requests', (select count(*) from b),
    'confirmed', (select count(*) from b where status in ('confirmed', 'completed', 'no_show', 'disputed', 'cancellation_requested')
                  or (status = 'cancelled' and exists (select 1 from public.booking_events e where e.booking_id = b.id and e.to_status = 'confirmed'))),
    'declined', (select count(*) from b where status = 'declined'),
    'expired', (select count(*) from b where status = 'expired'),
    'cancelled_after_confirm', (select count(*) from b where status = 'cancelled' and exists (select 1 from public.booking_events e where e.booking_id = b.id and e.to_status = 'confirmed')),
    'late_cancellations', (select count(*) from b where status = 'cancelled' and cancel_late),
    'completed', (select count(*) from b where status = 'completed'),
    'no_shows', (select count(*) from b where status = 'no_show'),
    'completed_value_cents', (select coalesce(sum(total_cents), 0) from b where status = 'completed'),
    'median_response_minutes', (select round(percentile_cont(0.5) within group (order by extract(epoch from f.answered_at - b.created_at) / 60)::numeric)
                                  from firsts f join b on b.id = f.booking_id where f.answered_at is not null),
    'reviews', (select count(*) from reviews),
    'avg_rating', (select round(avg(rating)::numeric, 2) from reviews),
    'messages', (select count(*) from ev where name = 'message_sent'),
    'favorites', (select count(*) from ev where name = 'favorite_added'),
    'open_reports', (select count(*) from public.reports where status in ('open', 'investigating'))
  ) into v;
  return v;
end;
$$;

create or replace function public.admin_daily_series(p_from timestamptz, p_to timestamptz, p_college uuid default null)
returns table (day date, requests bigint, completed bigint, searches bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  return query
  with days as (
    select d::date as day from generate_series((p_from at time zone 'America/Los_Angeles')::date,
                                               ((p_to - interval '1 second') at time zone 'America/Los_Angeles')::date, interval '1 day') d
  )
  select days.day,
         (select count(*) from public.bookings bk join public.technician_profiles tp on tp.id = bk.technician_id
            join public.users cu on cu.id = bk.customer_id
           where (bk.created_at at time zone 'America/Los_Angeles')::date = days.day and not cu.is_demo
             and (p_college is null or tp.college_id = p_college)),
         (select count(*) from public.bookings bk join public.technician_profiles tp on tp.id = bk.technician_id
            join public.users cu on cu.id = bk.customer_id
           where bk.status = 'completed' and (bk.starts_at at time zone 'America/Los_Angeles')::date = days.day and not cu.is_demo
             and (p_college is null or tp.college_id = p_college)),
         (select count(*) from public.analytics_events e
           where e.name = 'search_performed' and not e.is_synthetic and (e.created_at at time zone 'America/Los_Angeles')::date = days.day
             and (p_college is null or e.college_id = p_college))
    from days
   order by days.day;
end;
$$;

grant execute on function public.admin_kpis(timestamptz, timestamptz, uuid) to authenticated;
grant execute on function public.admin_daily_series(timestamptz, timestamptz, uuid) to authenticated;

-- Overview totals leave demo accounts out too.
create or replace function public.admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then
    raise exception 'Staff only' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'customers',            (select count(*) from public.user_roles ur join public.users u on u.id = ur.user_id
                              where ur.role = 'customer' and u.deleted_at is null and not u.is_demo),
    'technicians',          (select count(*) from public.technician_profiles tp join public.users u on u.id = tp.user_id
                              where u.deleted_at is null and not u.is_demo),
    'live_technicians',     (select count(*) from public.technician_profiles tp join public.users u on u.id = tp.user_id
                              where tp.approval_status = 'approved' and private.in_good_standing(tp.user_id) and not u.is_demo),
    'applications_waiting', (select count(*) from public.technician_profiles where approval_status in ('submitted', 'under_review')),
    'open_reports',         (select count(*) from public.reports where status in ('open', 'investigating')),
    'suspended_accounts',   (select count(*) from public.users where suspended_at is not null and deleted_at is null),
    'disputed_bookings',    (select count(*) from public.bookings where status = 'disputed'),
    'booking_requests',     (select count(*) from public.bookings b join public.users u on u.id = b.customer_id where not u.is_demo),
    'confirmed_bookings',   (select count(*) from public.bookings b join public.users u on u.id = b.customer_id where b.status = 'confirmed' and not u.is_demo),
    'completed_bookings',   (select count(*) from public.bookings b join public.users u on u.id = b.customer_id where b.status = 'completed' and not u.is_demo));
end;
$$;
