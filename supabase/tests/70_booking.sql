-- Booking: request → accept/decline/expire → cancel/reschedule → outcome → dispute.
\set ON_ERROR_STOP on
\set QUIET on

insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000007a1', 'bea7@example.com', '{"first_name":"Bea","last_name":"Brush","roles":["technician"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000007a2', 'oli7@example.com', '{"first_name":"Oli","last_name":"Other","roles":["technician"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000007c1', 'cleo7@example.com', '{"first_name":"Cleo","last_name":"Client","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000007c2', 'dina7@example.com', '{"first_name":"Dina","last_name":"Second","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000007ad', 'adm7@example.com', '{"first_name":"Ada","last_name":"Admin","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now());
insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000007ad', 'admin');

do $$
begin
  perform test.login('00000000-0000-0000-0000-0000000007a1');
  perform public.start_technician_draft('Bea Brush');
  perform test.logout();
  perform test.login('00000000-0000-0000-0000-0000000007a2');
  perform public.start_technician_draft('Oli Other');
  perform test.logout();
end $$;

create temp table k as
select tp.id as tid,
       (date_trunc('week', now() at time zone 'America/Los_Angeles') + interval '2 weeks')::date as mon
  from public.technician_profiles tp where tp.user_id = '00000000-0000-0000-0000-0000000007a1';
alter table k add column at10 timestamptz, add column at13 timestamptz;
update k set at10 = (mon + time '10:00') at time zone 'America/Los_Angeles', at13 = (mon + time '13:00') at time zone 'America/Los_Angeles';
grant select on k to anon, authenticated;

update public.technician_profiles set approval_status = 'approved', buffer_minutes = 0 where id = (select tid from k);
insert into public.services (id, technician_id, category_id, title, price_cents, duration_min, deposit_cents)
values ('00000000-0000-0000-0000-00000000070a', (select tid from k), (select id from public.service_categories where slug = 'brows'), 'Brow lamination', 5500, 60, 1000);
insert into public.service_addons (id, service_id, name, price_cents, duration_min)
values ('00000000-0000-0000-0000-00000000070b', '00000000-0000-0000-0000-00000000070a', 'Tint', 1500, 15);
insert into public.service_locations (id, technician_id, kind, public_label)
values ('00000000-0000-0000-0000-00000000070c', (select tid from k), 'home_studio', 'Foothill area');
insert into public.private_addresses (location_id, line1, city, postal_code)
values ('00000000-0000-0000-0000-00000000070c', '12 Secret St', 'San Luis Obispo', '93405');
insert into public.technician_payment_methods (technician_id, kind, handle) values ((select tid from k), 'venmo', '@bea-brush');
insert into public.availability_rules (technician_id, weekday, start_time, end_time)
select (select tid from k), d, '08:00', '20:00' from generate_series(0, 6) d;

-- ---------------------------------------------------------------------------
-- Requesting
-- ---------------------------------------------------------------------------
begin;
select test.login('00000000-0000-0000-0000-0000000007c1');
create temp table b1 on commit preserve rows as select public.request_booking('00000000-0000-0000-0000-00000000070a', '{00000000-0000-0000-0000-00000000070b}', (select at10 from k), null, 'First time!') as id;
select test.logout();
commit;
grant select on b1 to authenticated;

select test.ok((select status = 'pending' and total_cents = 7000 and addons_cents = 1500 and deposit_cents = 1000
                       and ends_at = (select at10 from k) + interval '75 minutes'
                       and service_snapshot ->> 'title' = 'Brow lamination'
                       and policy_snapshot ->> 'free_until_hours' = '24'
                       and location_id = '00000000-0000-0000-0000-00000000070c'
                       and expires_at <= now() + interval '24 hours'
                  from public.bookings where id = (select id from b1)),
               'a request is pending with prices, length, policy and place frozen in');
select test.ok((select count(*) = 1 from public.booking_events where booking_id = (select id from b1) and to_status = 'pending' and actor = 'customer'),
               'the request starts the timeline');

begin;
select test.login('00000000-0000-0000-0000-0000000007c2');
select test.throws($$ select public.request_booking('00000000-0000-0000-0000-00000000070a', '{}', (select at10 from k) + interval '30 minutes') $$,
                   'an overlapping request for a held time is refused', 'PP409');
select test.throws($$ select public.request_booking('00000000-0000-0000-0000-00000000070a', '{}', (select at10 from k) + interval '7 minutes') $$,
                   'start times must be on the quarter hour', 'PP409');
select test.throws($$ select public.request_booking('00000000-0000-0000-0000-00000000070a', '{}', now() + interval '30 minutes') $$,
                   'times inside the minimum notice are refused', 'PP409');
select test.throws($$ select public.request_booking('00000000-0000-0000-0000-00000000070a', '{00000000-0000-0000-0000-00000000070a}', (select at13 from k)) $$,
                   'add-ons from another service are refused', '22023');
select test.ok((select count(*) = 0 from public.bookings where id = (select id from b1)), 'other clients cannot see someone else''s booking');
rollback;

begin;
-- Acceptance test E at the table level: the constraint itself refuses overlaps.
select test.throws($$ insert into public.bookings (customer_id, technician_id, service_id, status, starts_at, ends_at, blocked_until, service_snapshot, policy_snapshot, subtotal_cents, total_cents)
                      values ('00000000-0000-0000-0000-0000000007c2', (select tid from k), '00000000-0000-0000-0000-00000000070a', 'pending',
                              (select at10 from k), (select at10 from k) + interval '1 hour', (select at10 from k) + interval '1 hour', '{}', '{}', 0, 0) $$,
                   'the database refuses two slot-holding bookings that overlap', '23P01');
rollback;

begin;
select test.login('00000000-0000-0000-0000-0000000007a1');
select test.throws($$ select public.request_booking('00000000-0000-0000-0000-00000000070a', '{}', (select at13 from k)) $$, 'technicians cannot book themselves', '22023');
rollback;

begin;
update public.users set suspended_at = now(), suspended_reason = 'Testing suspension' where id = '00000000-0000-0000-0000-0000000007c2';
select test.login('00000000-0000-0000-0000-0000000007c2');
select test.throws($$ select public.request_booking('00000000-0000-0000-0000-00000000070a', '{}', (select at13 from k)) $$, 'suspended accounts cannot book', '42501');
rollback;

begin;
select test.login('00000000-0000-0000-0000-0000000007c1');
update public.bookings set status = 'confirmed' where id = (select id from b1);
select test.logout();
select test.ok((select status = 'pending' from public.bookings where id = (select id from b1)), 'clients cannot change status by writing to the table');
rollback;

-- ---------------------------------------------------------------------------
-- Answering
-- ---------------------------------------------------------------------------
begin;
select test.login('00000000-0000-0000-0000-0000000007c1');
select test.throws($$ select public.respond_to_booking((select id from b1), true) $$, 'clients cannot accept their own request', '42501');
select test.ok((select count(*) = 0 from public.private_addresses), 'the exact address is hidden while the request is pending');
select test.ok((select count(*) = 0 from public.technician_payment_methods), 'payment handles are hidden while the request is pending');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000007a2');
select test.throws($$ select public.respond_to_booking((select id from b1), true) $$, 'other technicians cannot answer it', 'P0002');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000007a1');
select test.ok(public.respond_to_booking((select id from b1), true) = 'confirmed', 'the technician accepts: confirmed straight away during the pilot');
select test.throws($$ select public.respond_to_booking((select id from b1), false) $$, 'a request can only be answered once', '55000');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000007c1');
select test.ok((select line1 = '12 Secret St' from public.private_addresses), 'the client sees the exact address once confirmed');
select test.ok((select handle = '@bea-brush' from public.technician_payment_methods), 'the client sees payment handles once confirmed');
select test.ok((select count(*) = 1 from public.users where id = '00000000-0000-0000-0000-0000000007a1'), 'the client can see the technician''s name');

-- Cancelling early: free
select test.ok(public.cancel_booking((select id from b1), 'Plans changed') = 'cancelled', 'the client cancels a confirmed booking');
select test.ok((select status = 'cancelled' and cancel_late = false and cancelled_by = auth.uid() from public.bookings where id = (select id from b1)),
               'an early cancellation is free');
select test.ok((select array_agg(to_status::text order by created_at) = array['pending', 'confirmed', 'cancellation_requested', 'cancelled']
                  from public.booking_events where booking_id = (select id from b1)),
               'the timeline records every step');
select test.ok((select count(*) = 1 from public.get_available_slots('00000000-0000-0000-0000-00000000070a', '{}', now(), 30) where starts_at = (select at10 from k)),
               'cancelling frees the time');
rollback;

begin;
select test.login('00000000-0000-0000-0000-0000000007a1');
select test.ok(public.respond_to_booking((select id from b1), false, 'Fully booked that day') = 'declined', 'the technician declines');
select test.ok((select reason = 'Fully booked that day' from public.booking_events where booking_id = (select id from b1) and to_status = 'declined'),
               'the decline message is kept');
select test.ok((select count(*) = 1 from public.get_available_slots('00000000-0000-0000-0000-00000000070a', '{}', now(), 30) where starts_at = (select at10 from k)),
               'declining frees the time');
rollback;

-- Expiry (acceptance test J)
begin;
update public.bookings set expires_at = now() - interval '1 minute' where id = (select id from b1);
select test.ok((select count(*) = 1 from public.get_available_slots('00000000-0000-0000-0000-00000000070a', '{}', now(), 30) where starts_at = (select at10 from k)),
               'an expired request stops blocking the time even before the job runs');
select test.login('00000000-0000-0000-0000-0000000007a1');
select test.ok(public.respond_to_booking((select id from b1), true) = 'expired', 'accepting an expired request marks it expired instead');
rollback;

begin;
update public.bookings set expires_at = now() - interval '1 minute' where id = (select id from b1);
select test.ok((public.run_booking_jobs() ->> 'expired')::int >= 1, 'the job expires requests that ran out of time');
select test.ok((select status = 'expired' from public.bookings where id = (select id from b1)), 'the request is now expired');
select test.ok((select actor = 'system' and actor_id is null from public.booking_events where booking_id = (select id from b1) and to_status = 'expired'),
               'expiry is recorded as the system');
select test.login('00000000-0000-0000-0000-0000000007c1');
select test.throws($$ select public.run_booking_jobs() $$, 'members cannot run the jobs', '42501');
rollback;

-- ---------------------------------------------------------------------------
-- Confirmed: late cancellation, technician cancellation, reschedule, outcome, dispute
-- ---------------------------------------------------------------------------
begin;
select test.login('00000000-0000-0000-0000-0000000007a1');
select public.respond_to_booking((select id from b1), true);
commit;

begin;
update public.bookings set starts_at = now() + interval '3 hours', ends_at = now() + interval '4 hours', blocked_until = now() + interval '4 hours' where id = (select id from b1);
select test.login('00000000-0000-0000-0000-0000000007c1');
select public.cancel_booking((select id from b1), null);
select test.ok((select cancel_late from public.bookings where id = (select id from b1)), 'a cancellation inside 24 hours is marked late');
rollback;

begin;
select test.login('00000000-0000-0000-0000-0000000007a1');
select test.throws($$ select public.cancel_booking((select id from b1), '') $$, 'technicians must give clients a reason', '22023');
select public.cancel_booking((select id from b1), 'I''m sick, so sorry');
select test.ok((select status = 'cancelled' and cancel_late = false from public.bookings where id = (select id from b1)), 'technician cancellations are never charged as late');
rollback;

begin;
select test.login('00000000-0000-0000-0000-0000000007c1');
select public.propose_reschedule((select id from b1), (select at13 from k));
select test.throws($$ select public.respond_reschedule((select id from b1), true) $$, 'the person who proposed a time cannot approve it', '42501');
select test.ok((select starts_at = (select at10 from k) and status = 'confirmed' from public.bookings where id = (select id from b1)),
               'the booking keeps its time until the other side agrees');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000007a1');
select public.respond_reschedule((select id from b1), true);
select test.ok((select starts_at = (select at13 from k) and ends_at = (select at13 from k) + interval '75 minutes' and proposed_starts_at is null
                  from public.bookings where id = (select id from b1)),
               'approving moves the booking, keeping its length');
select test.ok((select count(*) = 1 from public.get_available_slots('00000000-0000-0000-0000-00000000070a', '{}', now(), 30) where starts_at = (select at10 from k)),
               'the old time opens up');
select test.ok((select count(*) = 2 from public.booking_events where booking_id = (select id from b1) and from_status = to_status),
               'proposal and move are both on the timeline');
rollback;

begin;
select test.login('00000000-0000-0000-0000-0000000007c2');
select public.request_booking('00000000-0000-0000-0000-00000000070a', '{}', (select at13 from k));
select test.logout();
select test.login('00000000-0000-0000-0000-0000000007c1');
select test.throws($$ select public.propose_reschedule((select id from b1), (select at13 from k)) $$, 'you cannot move onto a time that is held', 'PP409');
rollback;

begin;
select test.login('00000000-0000-0000-0000-0000000007a1');
select test.throws($$ select public.mark_booking_outcome((select id from b1), 'completed') $$, 'outcomes wait until the appointment starts', '55000');
select test.logout();
update public.bookings set starts_at = now() - interval '2 hours', ends_at = now() - interval '1 hour', blocked_until = now() - interval '1 hour' where id = (select id from b1);
select test.login('00000000-0000-0000-0000-0000000007c1');
select test.throws($$ select public.mark_booking_outcome((select id from b1), 'completed') $$, 'clients cannot mark the outcome', '42501');
select test.throws($$ select public.cancel_booking((select id from b1), 'Too late') $$, 'started appointments cannot be cancelled', '55000');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000007a1');
select public.mark_booking_outcome((select id from b1), 'completed');
select test.ok((select status = 'completed' and completed_at is not null from public.bookings where id = (select id from b1)), 'the technician marks it completed');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000007c1');
select test.throws($$ select public.report_booking_issue((select id from b1), 'unsatisfactory_service', 'short') $$, 'issue reports need details', '22023');
select public.report_booking_issue((select id from b1), 'unsatisfactory_service', 'The set lifted after one day.');
select test.ok((select status = 'disputed' from public.bookings where id = (select id from b1)), 'reporting an issue disputes a completed booking');
select test.ok((select count(*) = 1 from public.reports where subject_type = 'booking' and subject_id = (select id from b1)), 'and files a report for admins');
select test.throws($$ select public.report_booking_issue((select id from b1), 'other', 'Reporting the same thing twice') $$, 'one open report per booking per person', '23505');
select test.throws($$ select public.admin_resolve_dispute((select id from b1), 'completed', 'Looks fine') $$, 'members cannot resolve disputes', '42501');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000007ad');
select test.ok((select count(*) >= 1 from public.admin_bookings('disputed')), 'admins see disputed bookings');
select public.admin_resolve_dispute((select id from b1), 'completed', 'Offered a free touch-up; client agreed.');
select test.ok((select status = 'completed' from public.bookings where id = (select id from b1)), 'admins settle the dispute');
select test.ok((select count(*) = 1 from public.admin_audit_logs where action = 'booking.resolve_dispute' and target_id = (select id from b1)),
               'the decision is in the audit log');
rollback;

begin;
update public.bookings set starts_at = now() - interval '27 hours', ends_at = now() - interval '26 hours', blocked_until = now() - interval '26 hours' where id = (select id from b1);
select public.run_booking_jobs();
select test.ok((select status = 'completed' from public.bookings where id = (select id from b1)), 'unmarked bookings complete automatically a day after they end');
rollback;

\echo 'All booking tests passed.'
