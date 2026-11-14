-- Business-rule tests. Each block maps to a spec acceptance test where one applies.
-- Run with scripts/db-test.sh. Any failure raises and stops the run.
\set ON_ERROR_STOP on
\set QUIET on

-- ---------------------------------------------------------------------------
-- Setup (as the database owner, i.e. server-side code)
-- ---------------------------------------------------------------------------
-- a1 = customer Ana · b1 = technician Bea · c1 = unrelated Cal · d1 = technician Dee · e1 = unverified Eve
insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000a1', 'ana@calpoly.edu', '{"first_name":"Ana","last_name":"Lopez"}', now()),
  ('00000000-0000-0000-0000-0000000000b1', 'bea@example.com', '{"full_name":"Bea Kim"}', now()),
  ('00000000-0000-0000-0000-0000000000c1', 'cal@example.com', '{"first_name":"Cal","last_name":"Diaz"}', now()),
  ('00000000-0000-0000-0000-0000000000d1', 'dee@example.com', '{"first_name":"Dee","last_name":"Ng"}', now()),
  ('00000000-0000-0000-0000-0000000000e1', 'eve@example.com', '{"first_name":"Eve","last_name":"Ross"}', null);

select test.ok((select first_name = 'Bea' and last_name = 'Kim' from public.users where id = '00000000-0000-0000-0000-0000000000b1'),
               'auth sign-up creates a public user and splits a Google full name');
select test.ok((select email_verified_at is null from public.users where id = '00000000-0000-0000-0000-0000000000e1'),
               'unconfirmed email stays unverified');

insert into public.user_roles (user_id, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'customer'),
  ('00000000-0000-0000-0000-0000000000c1', 'customer'),
  ('00000000-0000-0000-0000-0000000000e1', 'customer'),
  ('00000000-0000-0000-0000-0000000000b1', 'technician'),
  ('00000000-0000-0000-0000-0000000000d1', 'technician'),
  ('00000000-0000-0000-0000-0000000000a1', 'technician');  -- Ana is dual-role (test C)

insert into public.technician_profiles (id, user_id, display_name, slug, approval_status) values
  ('00000000-0000-0000-0000-00000000aaa1', '00000000-0000-0000-0000-0000000000b1', 'Bea''s Gel-X Nails', 'beas-gelx', 'approved'),
  ('00000000-0000-0000-0000-00000000aaa2', '00000000-0000-0000-0000-0000000000d1', 'Dee Lashes', 'dee-lashes', 'approved');

insert into public.services (id, technician_id, category_id, title, price_cents, duration_min, buffer_min) values
  ('00000000-0000-0000-0000-0000000005e1', '00000000-0000-0000-0000-00000000aaa1',
   (select id from public.service_categories where slug = 'nails'), 'Builder Gel Manicure', 4000, 75, 15),
  ('00000000-0000-0000-0000-0000000005e2', '00000000-0000-0000-0000-00000000aaa2',
   (select id from public.service_categories where slug = 'lashes'), 'Classic Lash Set', 6000, 90, 0);

insert into public.service_locations (id, technician_id, kind, public_label, public_lat, public_lng) values
  ('00000000-0000-0000-0000-00000000010c', '00000000-0000-0000-0000-00000000aaa1', 'home_studio', 'Near campus', 35.29871, -120.66213);
insert into public.private_addresses (location_id, line1, city, postal_code) values
  ('00000000-0000-0000-0000-00000000010c', '123 Secret St', 'San Luis Obispo', '93405');

select test.ok((select public_lat = 35.30 and public_lng = -120.66 from public.service_locations where id = '00000000-0000-0000-0000-00000000010c'),
               'public coordinates are rounded to ~0.7 mile');

-- ---------------------------------------------------------------------------
-- Test H · trial starts at approval, once per person
-- ---------------------------------------------------------------------------
select test.ok((select status = 'trialing' and trial_ends_at::date = (trial_started_at + interval '1 month')::date
                  from public.subscriptions where technician_id = '00000000-0000-0000-0000-00000000aaa1'),
               'H: approval starts a one-month trial');

update public.technician_profiles set approval_status = 'suspended' where id = '00000000-0000-0000-0000-00000000aaa2';
update public.technician_profiles set approval_status = 'approved'  where id = '00000000-0000-0000-0000-00000000aaa2';
select test.ok((select count(*) = 1 from public.subscriptions where user_id = '00000000-0000-0000-0000-0000000000d1'),
               'H: re-approval does not create a second trial');

-- Recreating a technician profile never earns a new trial.
delete from public.technician_profiles where id = '00000000-0000-0000-0000-00000000aaa2';
insert into public.technician_profiles (id, user_id, display_name, slug, approval_status) values
  ('00000000-0000-0000-0000-00000000aaa2', '00000000-0000-0000-0000-0000000000d1', 'Dee Lashes', 'dee-lashes', 'approved');
select test.ok((select count(*) = 0 from public.subscriptions where user_id = '00000000-0000-0000-0000-0000000000d1'),
               'H: a recreated profile gets no new trial');
insert into public.services (id, technician_id, category_id, title, price_cents, duration_min) values
  ('00000000-0000-0000-0000-0000000005e2', '00000000-0000-0000-0000-00000000aaa2',
   (select id from public.service_categories where slug = 'lashes'), 'Classic Lash Set', 6000, 90);

-- ---------------------------------------------------------------------------
-- Bookability
-- ---------------------------------------------------------------------------
select test.ok(public.is_technician_bookable('00000000-0000-0000-0000-00000000aaa1'), 'approved technician is bookable (no license needed)');
update public.platform_settings set value = 'true' where key = 'subscription_enforced';
select test.ok(not public.is_technician_bookable('00000000-0000-0000-0000-00000000aaa2'),
               'with enforcement on, a technician without an active subscription is not bookable');
select test.ok(public.is_technician_bookable('00000000-0000-0000-0000-00000000aaa1'), 'with enforcement on, a trialing technician is bookable');
update public.platform_settings set value = 'false' where key = 'subscription_enforced';

-- ---------------------------------------------------------------------------
-- Test E · no overlapping slot-holding bookings
-- ---------------------------------------------------------------------------
insert into public.bookings (id, customer_id, technician_id, service_id, location_id, starts_at, ends_at, blocked_until,
                             service_snapshot, policy_snapshot, subtotal_cents, total_cents)
values ('00000000-0000-0000-0000-0000000b0001', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000aaa1',
        '00000000-0000-0000-0000-0000000005e1', '00000000-0000-0000-0000-00000000010c',
        '2026-12-01 18:00-08', '2026-12-01 19:15-08', '2026-12-01 19:30-08', '{"title":"Builder Gel Manicure"}', '{"free_until_hours":24}', 4000, 4000);

select test.throws($$
  insert into public.bookings (customer_id, technician_id, service_id, starts_at, ends_at, blocked_until,
                               service_snapshot, policy_snapshot, subtotal_cents, total_cents)
  values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000aaa1', '00000000-0000-0000-0000-0000000005e1',
          '2026-12-01 19:15-08', '2026-12-01 20:30-08', '2026-12-01 20:45-08', '{}', '{}', 4000, 4000)
$$, 'E: a request inside the previous booking''s buffer is rejected', '23P01');

-- Back-to-back after the buffer is fine.
insert into public.bookings (id, customer_id, technician_id, service_id, starts_at, ends_at, blocked_until,
                             service_snapshot, policy_snapshot, subtotal_cents, total_cents)
values ('00000000-0000-0000-0000-0000000b0002', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000aaa1',
        '00000000-0000-0000-0000-0000000005e1', '2026-12-01 19:30-08', '2026-12-01 20:45-08', '2026-12-01 21:00-08', '{}', '{}', 4000, 4000);
select test.ok(true, 'E: a booking starting exactly when the buffer ends is accepted');

-- Declining frees the slot.
select set_config('pp.actor', 'technician', false);
update public.bookings set status = 'declined' where id = '00000000-0000-0000-0000-0000000b0002';
insert into public.bookings (id, customer_id, technician_id, service_id, starts_at, ends_at, blocked_until,
                             service_snapshot, policy_snapshot, subtotal_cents, total_cents)
values ('00000000-0000-0000-0000-0000000b0003', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000aaa1',
        '00000000-0000-0000-0000-0000000005e1', '2026-12-01 19:30-08', '2026-12-01 20:45-08', '2026-12-01 21:00-08', '{}', '{}', 4000, 4000);
select test.ok(true, 'E: a declined booking releases its slot');

-- ---------------------------------------------------------------------------
-- State machine
-- ---------------------------------------------------------------------------
select set_config('pp.actor', '', false);
select test.throws($$ update public.bookings set status = 'confirmed' where id = '00000000-0000-0000-0000-0000000b0001' $$,
                   'status changes without a named actor are rejected', '42501');
select set_config('pp.actor', 'customer', false);
select test.throws($$ update public.bookings set status = 'confirmed' where id = '00000000-0000-0000-0000-0000000b0001' $$,
                   'a customer cannot confirm their own request', '23514');
select set_config('pp.actor', 'technician', false);
update public.bookings set status = 'confirmed' where id = '00000000-0000-0000-0000-0000000b0001';
select test.throws($$ update public.bookings set status = 'pending' where id = '00000000-0000-0000-0000-0000000b0001' $$,
                   'confirmed cannot go back to pending', '23514');
select test.throws($$ update public.bookings set total_cents = 1, subtotal_cents = 1 where id = '00000000-0000-0000-0000-0000000b0001' $$,
                   'agreed price is frozen once booked', '42501');
select test.ok((select count(*) = 2 from public.booking_events where booking_id = '00000000-0000-0000-0000-0000000b0001'),
               'every status change is logged in booking_events');
select set_config('pp.actor', '', false);

-- ---------------------------------------------------------------------------
-- Private address reveal
-- ---------------------------------------------------------------------------
begin;
select test.login('00000000-0000-0000-0000-0000000000a1');
select test.ok((select count(*) = 1 from public.private_addresses), 'customer with a confirmed booking can see the exact address');
commit;
begin;
select test.login('00000000-0000-0000-0000-0000000000c1');
select test.ok((select count(*) = 0 from public.private_addresses), 'unrelated user cannot see the exact address');
select test.throws($$ select email from public.users $$, 'email addresses are not readable through the API', '42501');
commit;

-- ---------------------------------------------------------------------------
-- Test F · verified reviews
-- ---------------------------------------------------------------------------
begin;
select test.login('00000000-0000-0000-0000-0000000000a1');
select test.throws($$
  insert into public.reviews (booking_id, technician_id, customer_id, rating, confirmed_actual)
  values ('00000000-0000-0000-0000-0000000b0001', '00000000-0000-0000-0000-00000000aaa1', '00000000-0000-0000-0000-0000000000a1', 5, true)
$$, 'F: no review before the appointment is completed', '42501');
commit;

select set_config('pp.actor', 'technician', false);
update public.bookings set status = 'completed' where id = '00000000-0000-0000-0000-0000000b0001';
select set_config('pp.actor', '', false);

begin;
select test.login('00000000-0000-0000-0000-0000000000c1');
select test.throws($$
  insert into public.reviews (booking_id, technician_id, customer_id, rating, confirmed_actual)
  values ('00000000-0000-0000-0000-0000000b0001', '00000000-0000-0000-0000-00000000aaa1', '00000000-0000-0000-0000-0000000000c1', 1, true)
$$, 'F: someone else cannot review your booking');
commit;

begin;
select test.login('00000000-0000-0000-0000-0000000000a1');
insert into public.reviews (booking_id, technician_id, customer_id, rating, body, display_mode, confirmed_actual)
values ('00000000-0000-0000-0000-0000000b0001', '00000000-0000-0000-0000-00000000aaa1',
        '00000000-0000-0000-0000-0000000000a1', 5, 'Loved my set!', 'anonymous', true);
select test.ok(true, 'F: the customer reviews a completed booking');
select test.throws($$
  insert into public.reviews (booking_id, technician_id, customer_id, rating, confirmed_actual)
  values ('00000000-0000-0000-0000-0000000b0001', '00000000-0000-0000-0000-00000000aaa1', '00000000-0000-0000-0000-0000000000a1', 4, true)
$$, 'F: only one review per booking', '23505');
select test.throws($$ update public.reviews set status = 'hidden' $$, 'F: reviewers cannot change moderation status', '42501');
commit;

begin;
select test.login('00000000-0000-0000-0000-0000000000b1');
select test.ok((select count(*) = 0 from public.reviews), 'technician cannot read the private review row');
select test.ok((select author_display = 'Anonymous Verified Customer' and verified_booking
                  from public.public_reviews where technician_id = '00000000-0000-0000-0000-00000000aaa1'),
               'anonymous review shows publicly without its author');
select test.ok((select review_count = 1 and avg_rating = 5 from public.technician_stats
                 where technician_id = '00000000-0000-0000-0000-00000000aaa1'),
               'rating and review count come from real reviews');
delete from public.reviews;  -- RLS: no delete policy, so this removes nothing
commit;
select test.ok((select count(*) = 1 from public.reviews), 'technicians cannot delete reviews');

-- ---------------------------------------------------------------------------
-- Test G · messaging privacy
-- ---------------------------------------------------------------------------
begin;
select test.login('00000000-0000-0000-0000-0000000000a1');
insert into public.conversations (id, customer_id, technician_id)
values ('00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000aaa1');
insert into public.messages (conversation_id, sender_id, body)
values ('00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-0000000000a1', 'Hi! Do you have Friday openings?');
commit;

begin;
select test.login('00000000-0000-0000-0000-0000000000b1');
select test.ok((select count(*) = 1 from public.messages), 'G: the technician sees the message');
insert into public.messages (conversation_id, sender_id, body)
values ('00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-0000000000b1', 'Yes, 3pm works!');
commit;

begin;
select test.login('00000000-0000-0000-0000-0000000000c1');
select test.ok((select count(*) = 0 from public.conversations), 'G: outsider sees no conversations');
select test.ok((select count(*) = 0 from public.messages), 'G: outsider sees no messages');
select test.throws($$
  insert into public.messages (conversation_id, sender_id, body)
  values ('00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-0000000000c1', 'butting in')
$$, 'G: outsider cannot post into the conversation', '42501');
commit;

begin;
select test.login('00000000-0000-0000-0000-0000000000e1');
select test.throws($$
  insert into public.conversations (customer_id, technician_id)
  values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000aaa1')
$$, 'unverified email cannot start a conversation', '42501');
commit;

-- ---------------------------------------------------------------------------
-- Test I · technicians manage only their own listings
-- ---------------------------------------------------------------------------
begin;
select test.login('00000000-0000-0000-0000-0000000000d1');
update public.services set price_cents = 1 where id = '00000000-0000-0000-0000-0000000005e1';
delete from public.services where id = '00000000-0000-0000-0000-0000000005e1';
select test.throws($$
  insert into public.services (technician_id, category_id, title, price_cents, duration_min)
  values ('00000000-0000-0000-0000-00000000aaa1', (select id from public.service_categories limit 1), 'Fake', 1, 30)
$$, 'I: cannot add a service to another technician', '42501');
update public.services set price_cents = 6500 where id = '00000000-0000-0000-0000-0000000005e2';
commit;
select test.ok((select price_cents = 4000 from public.services where id = '00000000-0000-0000-0000-0000000005e1'),
               'I: another technician''s price is unchanged');
select test.ok((select price_cents = 6500 from public.services where id = '00000000-0000-0000-0000-0000000005e2'),
               'I: a technician can edit their own price');

-- ---------------------------------------------------------------------------
-- Test L · approval and role safety
-- ---------------------------------------------------------------------------
begin;
select test.login('00000000-0000-0000-0000-0000000000a1');
insert into public.technician_profiles (id, user_id, display_name, slug)
values ('00000000-0000-0000-0000-00000000aaa3', '00000000-0000-0000-0000-0000000000a1', 'Ana Brows', 'ana-brows');
select test.throws($$ update public.technician_profiles set approval_status = 'approved' where id = '00000000-0000-0000-0000-00000000aaa3' $$,
                   'L: a technician cannot approve themselves', '42501');
update public.technician_profiles set approval_status = 'submitted' where id = '00000000-0000-0000-0000-00000000aaa3';
select test.ok((select submitted_at is not null from public.technician_profiles where id = '00000000-0000-0000-0000-00000000aaa3'),
               'L: a technician can submit their application');
select test.throws($$ insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000a1', 'admin') $$,
                   'users cannot grant themselves admin', '42501');
select test.throws($$ select public.admin_set_technician_status('00000000-0000-0000-0000-00000000aaa3', 'approved') $$,
                   'L: non-admins cannot call the approval function', '42501');
commit;

begin;
select test.login('00000000-0000-0000-0000-0000000000c1');
select test.ok((select count(*) = 0 from public.technician_profiles where id = '00000000-0000-0000-0000-00000000aaa3'),
               'L: an unapproved profile is not publicly visible');
select test.ok(not public.is_technician_bookable('00000000-0000-0000-0000-00000000aaa3'), 'L: an unapproved profile is not bookable');
commit;

insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000c1', 'admin');
begin;
select test.login('00000000-0000-0000-0000-0000000000c1');
select public.admin_set_technician_status('00000000-0000-0000-0000-00000000aaa3', 'approved', 'Portfolio looks good');
commit;
select test.ok((select approval_status = 'approved' from public.technician_profiles where id = '00000000-0000-0000-0000-00000000aaa3'),
               'L: an admin approves the technician');
select test.ok((select count(*) = 1 from public.admin_audit_logs where action = 'technician.set_status'
                   and target_id = '00000000-0000-0000-0000-00000000aaa3'), 'L: the approval is audit-logged');

-- ---------------------------------------------------------------------------
-- Optional, self-reported licenses
-- ---------------------------------------------------------------------------
begin;
select test.login('00000000-0000-0000-0000-0000000000b1');
insert into public.credentials (id, technician_id, kind, title, license_number, status)
values ('00000000-0000-0000-0000-0000000cced1', '00000000-0000-0000-0000-00000000aaa1', 'gov_license', 'Manicurist License', 'M123', 'verified');
select test.ok((select status = 'self_reported' from public.credentials where id = '00000000-0000-0000-0000-0000000cced1'),
               'a technician-added license is self-reported even if they claim verified');
select test.throws($$ update public.credentials set status = 'verified' $$, 'technicians cannot verify their own license', '42501');
commit;

update public.credentials set status = 'verified' where id = '00000000-0000-0000-0000-0000000cced1';
begin;
select test.login('00000000-0000-0000-0000-0000000000b1');
update public.credentials set license_number = 'M999' where id = '00000000-0000-0000-0000-0000000cced1';
select test.ok((select status = 'self_reported' from public.credentials where id = '00000000-0000-0000-0000-0000000cced1'),
               'editing a verified license drops it back to self-reported');
commit;

-- ---------------------------------------------------------------------------
-- Test C · dual role keeps data separate
-- ---------------------------------------------------------------------------
begin;
select test.login('00000000-0000-0000-0000-0000000000a1');
update public.users set active_role = 'technician' where id = '00000000-0000-0000-0000-0000000000a1';
select test.ok((select count(*) = 1 from public.bookings where customer_id = '00000000-0000-0000-0000-0000000000a1'),
               'C: switching to technician view keeps customer bookings');
select test.throws($$ update public.users set email = 'x@y.com' where id = '00000000-0000-0000-0000-0000000000a1' $$,
                   'C: email can only change through auth', '42501');
commit;

-- ---------------------------------------------------------------------------
-- Analytics
-- ---------------------------------------------------------------------------
begin;
set local role anon;
insert into public.analytics_events (anon_id, name) values ('visitor-1', 'landing_page_viewed');
select test.throws($$ insert into public.analytics_events (anon_id, name, is_synthetic) values ('v', 'search_performed', true) $$,
                   'clients cannot write synthetic analytics rows', '42501');
commit;
select test.ok((select count(*) = 1 from public.analytics_events), 'anonymous visitors can record events');

\echo ''
\echo 'All business-rule tests passed.'
