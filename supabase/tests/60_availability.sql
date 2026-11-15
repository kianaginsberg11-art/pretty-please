-- Availability: open times from weekly hours, time off, extra hours, bookings, gaps, notice, time zones.
\set ON_ERROR_STOP on
\set QUIET on

insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000006a1', 'tia@example.com', '{"first_name":"Tia","last_name":"Times","roles":["technician"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000006a2', 'una@example.com', '{"first_name":"Una","last_name":"Other","roles":["technician"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000006c1', 'cal6@example.com', '{"first_name":"Cal","last_name":"Client","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now());

do $$
begin
  perform test.login('00000000-0000-0000-0000-0000000006a1');
  perform public.start_technician_draft('Tia Times');
  perform test.logout();
  perform test.login('00000000-0000-0000-0000-0000000006a2');
  perform public.start_technician_draft('Una Other');
  perform test.logout();
end $$;

create temp table a as
select tp.id as tid,
       (select id from public.technician_profiles where user_id = '00000000-0000-0000-0000-0000000006a2') as other_tid,
       -- A Monday two to three weeks out, as a local date.
       (date_trunc('week', now() at time zone 'America/Los_Angeles') + interval '2 weeks')::date as mon
  from public.technician_profiles tp where tp.user_id = '00000000-0000-0000-0000-0000000006a1';
grant select on a to anon, authenticated;

update public.technician_profiles set approval_status = 'approved', buffer_minutes = 0 where id = (select tid from a);
insert into public.services (id, technician_id, category_id, title, price_cents, duration_min)
values ('00000000-0000-0000-0000-00000000060a', (select tid from a), (select id from public.service_categories where slug = 'nails'), 'Gel manicure', 4000, 60);
insert into public.service_addons (id, service_id, name, price_cents, duration_min)
values ('00000000-0000-0000-0000-00000000060b', '00000000-0000-0000-0000-00000000060a', 'Nail art', 1000, 30);
insert into public.availability_rules (technician_id, weekday, start_time, end_time) values
  ((select tid from a), 1, '09:00', '12:00'),
  ((select tid from a), 0, '09:00', '17:00');

create temp view mon_slots as
select (s.starts_at at time zone 'America/Los_Angeles')::time as t
  from public.get_available_slots('00000000-0000-0000-0000-00000000060a', '{}', now(), 30) s
 where (s.starts_at at time zone 'America/Los_Angeles')::date = (select mon from a);
grant select on mon_slots to anon, authenticated;

begin;
set local role anon;
select test.ok((select count(*) = 9 and min(t) = '09:00' and max(t) = '11:00' from mon_slots),
               'a 3-hour block gives quarter-hour starts that end inside the block');
select test.ok((select count(*) = 7 from public.get_available_slots('00000000-0000-0000-0000-00000000060a', '{00000000-0000-0000-0000-00000000060b}', now(), 30) s
                 where (s.starts_at at time zone 'America/Los_Angeles')::date = (select mon from a)),
               'add-ons make the appointment longer, so fewer starts fit');
select test.ok((select min(starts_at) >= now() + interval '120 minutes' from public.get_available_slots('00000000-0000-0000-0000-00000000060a')),
               'nothing is offered inside the minimum notice');
select test.ok((select max(starts_at) <= now() + interval '60 days' from public.get_available_slots('00000000-0000-0000-0000-00000000060a', '{}', now(), 62)),
               'nothing is offered past the booking window');
select test.ok((select count(*) = 0 from public.availability_rules), 'visitors cannot read raw weekly hours');
rollback;

-- An existing booking blocks its time, plus the gap between clients
begin;
insert into public.bookings (customer_id, technician_id, service_id, status, starts_at, ends_at, blocked_until,
                             service_snapshot, policy_snapshot, subtotal_cents, total_cents)
values ('00000000-0000-0000-0000-0000000006c1', (select tid from a), '00000000-0000-0000-0000-00000000060a', 'confirmed',
        ((select mon from a) + time '10:00') at time zone 'America/Los_Angeles',
        ((select mon from a) + time '11:00') at time zone 'America/Los_Angeles',
        ((select mon from a) + time '11:00') at time zone 'America/Los_Angeles', '{}', '{}', 4000, 4000);
select test.ok((select array_agg(t order by t) = array['09:00'::time, '11:00'::time] from mon_slots),
               'a confirmed booking removes the times that would overlap it');
update public.technician_profiles set buffer_minutes = 15 where id = (select tid from a);
select test.ok((select array_agg(t order by t) = array['11:00'::time] from mon_slots),
               'the gap between clients is kept after each appointment');
rollback;

-- Time off and extra hours
begin;
insert into public.availability_exceptions (technician_id, starts_at, ends_at, kind) values
  ((select tid from a), ((select mon from a) + time '09:00') at time zone 'America/Los_Angeles',
                        ((select mon from a) + time '10:00') at time zone 'America/Los_Angeles', 'blocked'),
  ((select tid from a), ((select mon from a) + 1 + time '14:00') at time zone 'America/Los_Angeles',
                        ((select mon from a) + 1 + time '16:00') at time zone 'America/Los_Angeles', 'extra_hours');
select test.ok((select min(t) = '10:00' and count(*) = 5 from mon_slots), 'time off removes those hours');
select test.ok((select count(*) = 5 from public.get_available_slots('00000000-0000-0000-0000-00000000060a', '{}', now(), 30) s
                 where (s.starts_at at time zone 'America/Los_Angeles')::date = (select mon from a) + 1),
               'extra hours add times on a day with no weekly hours');
rollback;

-- Daylight saving: 9am local is a different UTC hour on either side of the change
select test.ok(
  (select lower(r) = timestamptz '2026-10-25 16:00+00'
     from unnest(private.open_time((select tid from a), '2026-10-25 00:00-07', '2026-10-26 00:00-07')) r),
  'Sunday before the change: 9am Pacific is 16:00 UTC');
select test.ok(
  (select lower(r) = timestamptz '2026-11-01 17:00+00' and upper(r) = timestamptz '2026-11-02 01:00+00'
     from unnest(private.open_time((select tid from a), '2026-11-01 00:00-07', '2026-11-02 00:00-08')) r),
  'Sunday of the change: 9am–5pm Pacific is 17:00–01:00 UTC');

-- Hidden technicians offer nothing
begin;
update public.users set suspended_at = now(), suspended_reason = 'Testing suspension' where id = '00000000-0000-0000-0000-0000000006a1';
select test.ok((select count(*) = 0 from public.get_available_slots('00000000-0000-0000-0000-00000000060a')), 'suspended technicians have no open times');
rollback;
begin;
update public.technician_profiles set approval_status = 'submitted' where id = (select tid from a);
select test.ok((select count(*) = 0 from public.get_available_slots('00000000-0000-0000-0000-00000000060a')), 'unapproved technicians have no open times');
rollback;

-- Owners manage their own time off only
begin;
select test.login('00000000-0000-0000-0000-0000000006a2');
select test.throws($$ insert into public.availability_exceptions (technician_id, starts_at, ends_at) values ((select tid from a), now() + interval '1 day', now() + interval '2 days') $$,
                   'technicians cannot add time off to someone else''s calendar', '42501');
insert into public.availability_exceptions (technician_id, starts_at, ends_at) values ((select other_tid from a), now() + interval '1 day', now() + interval '2 days');
select test.throws($$ insert into public.availability_exceptions (technician_id, starts_at, ends_at) values ((select other_tid from a), now() - interval '2 days', now() - interval '1 day') $$,
                   'time off in the past is refused', '22023');
rollback;

select test.ok(private.has_open_time((select tid from a), 30), 'search knows who has open times');
select test.ok((select free_until_hours = 24 from public.effective_cancellation_policy((select tid from a))),
               'technicians start on the default 24-hour policy');

\echo 'All availability tests passed.'
