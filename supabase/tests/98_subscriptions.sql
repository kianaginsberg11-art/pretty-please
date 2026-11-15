-- Technician subscriptions (acceptance test H): the trial, Stripe states, grace, expiry rules,
-- enforcement, admin trial extensions and reminders.
\set ON_ERROR_STOP on
\set QUIET on

insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000098a1', 'sam98@example.com', '{"first_name":"Sam","last_name":"Sub","roles":["technician"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000098c1', 'cora98@example.com', '{"first_name":"Cora","last_name":"Client","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000098ad', 'adm98@example.com', '{"first_name":"Ada","last_name":"Admin","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now());
insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000098ad', 'admin');

do $$
begin
  perform test.login('00000000-0000-0000-0000-0000000098a1');
  perform public.start_technician_draft('Sam Sub');
  perform test.logout();
end $$;
create temp table k as select id as tid from public.technician_profiles where user_id = '00000000-0000-0000-0000-0000000098a1';
grant select on k to authenticated;
create or replace function pg_temp.n(p_type text) returns bigint language sql as $$
  select count(*) from public.notifications where user_id = '00000000-0000-0000-0000-0000000098a1' and type = p_type $$;
create or replace function pg_temp.status() returns text language sql as $$
  select status::text from public.subscriptions where technician_id = (select tid from k) $$;

begin;
select test.login('00000000-0000-0000-0000-0000000098a1');
select test.throws($$ select public.prepare_subscription_checkout() $$, 'no subscription before approval', '55000');
rollback;

-- Acceptance test H: the trial starts at approval and lasts one calendar month.
update public.technician_profiles set approval_status = 'approved' where id = (select tid from k);
select test.ok((select status = 'trialing' and trial_started_at > now() - interval '1 minute'
                       and trial_ends_at = trial_started_at + interval '1 month' and price_cents = 500
                  from public.subscriptions where technician_id = (select tid from k)),
               'approval starts a one-month trial at the configured price');

begin;
select test.login('00000000-0000-0000-0000-0000000098a1');
select test.ok((select count(*) = 1 from public.subscriptions where technician_id = (select tid from k)), 'technicians see their own trial and its exact end');
create temp table prep on commit drop as select public.prepare_subscription_checkout() as j;
select test.ok((select (j ->> 'trial_end')::timestamptz = (select trial_ends_at from public.subscriptions where technician_id = (select tid from k))
                       and (j ->> 'price_cents')::int = 500 and j ->> 'email' = 'sam98@example.com' from prep),
               'subscribing keeps the rest of the trial: the first charge is the trial end');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000098c1');
select test.ok((select count(*) = 0 from public.subscriptions), 'others can''t see someone''s subscription');
select test.throws($$ select public.sync_subscription(null, 'cus_x', 'sub_x', 'active', false, now(), null, 500) $$, 'members can''t write subscription state', '42501');
rollback;

-- Near the end of the trial, Stripe can't take a trial end: charge at signup instead.
begin;
update public.subscriptions set trial_ends_at = now() + interval '20 hours' where technician_id = (select tid from k);
select test.login('00000000-0000-0000-0000-0000000098a1');
select test.ok((public.prepare_subscription_checkout() ->> 'trial_end') is null, 'with under 48 hours left, the first charge is at signup');
rollback;

-- Card added during the trial.
select public.set_stripe_customer((select tid from k), 'cus_98');
select test.ok(public.sync_subscription((select tid from k), 'cus_98', 'sub_98', 'trialing', false, now() + interval '1 month', now() + interval '1 month', 500, 'visa', '4242') = 'trialing',
               'a subscription in its trial keeps the trial status');
select test.ok(pg_temp.n('subscription.started') = 1, 'the technician is told when the first charge comes');
select test.ok((select card_last4 = '4242' and stripe_subscription_id = 'sub_98' from public.subscriptions where technician_id = (select tid from k)), 'the card and subscription are remembered');
begin;
select test.login('00000000-0000-0000-0000-0000000098a1');
select test.throws($$ select public.prepare_subscription_checkout() $$, 'a second subscription can''t be started', '55000');
rollback;

-- Enforcement on: who stays bookable.
update public.platform_settings set value = 'true' where key = 'subscription_enforced';
select test.ok(public.is_technician_bookable((select tid from k)), 'trialing: bookable');

select public.sync_subscription((select tid from k), 'cus_98', 'sub_98', 'trialing', true, now() + interval '1 month', now() + interval '1 month', 500);
select test.ok(pg_temp.status() = 'cancelled' and public.is_technician_bookable((select tid from k)), 'renewal off: still bookable until the trial ends');
select test.ok(pg_temp.n('subscription.cancelled') = 1, 'the technician is told when the plan ends');
select public.sync_subscription((select tid from k), 'cus_98', 'sub_98', 'trialing', false, now() + interval '1 month', now() + interval '1 month', 500);
select test.ok(pg_temp.status() = 'trialing', 'renewal back on');

select public.sync_subscription((select tid from k), 'cus_98', 'sub_98', 'active', false, now() + interval '1 month', null, 500);
select test.ok(pg_temp.status() = 'active' and public.is_technician_bookable((select tid from k)), 'paid: active and bookable');

-- A failed payment: grace, then past due.
select public.record_subscription_invoice('in_98fail', 'cus_98', 'sub_98', 'PP-0002', 500, 0, 'open', 'https://invoice.example/2', null, now(), now() + interval '1 month', now(), true);
select public.sync_subscription(null, 'cus_98', 'sub_98', 'past_due', false, now() + interval '1 month', null, 500);
select test.ok(pg_temp.status() = 'grace' and public.is_technician_bookable((select tid from k)), 'a failed payment starts a grace period, still bookable');
select test.ok(pg_temp.n('subscription.payment_failed') = 1, 'the technician is told to update their card');
update public.subscriptions set grace_ends_at = now() - interval '1 minute' where technician_id = (select tid from k);
select test.ok((public.run_subscription_jobs() ->> 'grace_ended')::int = 1, 'the job notices the grace period ended');
select test.ok(pg_temp.status() = 'past_due' and not public.is_technician_bookable((select tid from k)), 'past due: no new bookings');

-- Existing appointments are untouched.
insert into public.services (id, technician_id, category_id, title, price_cents, duration_min)
values ('00000000-0000-0000-0000-00000000980a', (select tid from k), (select id from public.service_categories where slug = 'nails'), 'Gel polish', 4000, 60);
insert into public.bookings (customer_id, technician_id, service_id, status, starts_at, ends_at, blocked_until, service_snapshot, policy_snapshot, subtotal_cents, total_cents)
values ('00000000-0000-0000-0000-0000000098c1', (select tid from k), '00000000-0000-0000-0000-00000000980a', 'pending', now() + interval '3 days', now() + interval '3 days 1 hour',
        now() + interval '3 days 1 hour', '{"title":"Gel polish"}', '{"free_until_hours":24}', 4000, 4000);
select set_config('pp.actor', 'technician', false);
update public.bookings set status = 'confirmed' where technician_id = (select tid from k);
select set_config('pp.actor', '', false);
begin;
select test.login('00000000-0000-0000-0000-0000000098c1');
select test.throws($$ select public.request_booking('00000000-0000-0000-0000-00000000980a', '{}', date_trunc('hour', now()) + interval '5 days') $$,
                   'a past-due technician can''t take new bookings', 'P0002');
select test.ok((select count(*) = 1 from public.bookings where technician_id = (select tid from k) and status = 'confirmed'), 'their confirmed appointment stays');
rollback;

-- Paying again restores everything.
select public.record_subscription_invoice('in_98fail', 'cus_98', 'sub_98', 'PP-0002', 500, 500, 'paid', 'https://invoice.example/2', null, now(), now() + interval '1 month', now(), false);
select public.sync_subscription(null, 'cus_98', 'sub_98', 'active', false, now() + interval '1 month', null, 500);
select test.ok(pg_temp.status() = 'active' and (select payment_failed_at is null from public.subscriptions where technician_id = (select tid from k)), 'paying clears the failure');
select test.ok(pg_temp.n('subscription.restored') = 1, 'the technician is told they''re all set');

-- Ended in Stripe: expired, profile and history kept.
select public.sync_subscription(null, 'cus_98', 'sub_98', 'canceled', false, now(), null, 500);
select test.ok(pg_temp.status() = 'expired' and not public.is_technician_bookable((select tid from k)), 'an ended subscription stops new bookings');
select test.ok((select approval_status = 'approved' from public.technician_profiles where id = (select tid from k))
               and (select count(*) = 1 from public.bookings where technician_id = (select tid from k)), 'the profile and bookings are kept');
select test.ok(pg_temp.n('subscription.ended') = 1, 'the technician is told it ended');

-- Renewing later: a new subscription replaces the old one; stale events about the old one are ignored.
begin;
select test.login('00000000-0000-0000-0000-0000000098a1');
select test.ok((public.prepare_subscription_checkout() ->> 'trial_end') is null, 'renewing after the trial charges right away');
rollback;
select public.sync_subscription(null, 'cus_98', 'sub_98b', 'active', false, now() + interval '1 month', null, 500);
select test.ok(pg_temp.status() = 'active' and public.is_technician_bookable((select tid from k)), 'renewing restores bookings without losing anything');
select public.sync_subscription(null, 'cus_98', 'sub_98', 'past_due', false, now(), null, 500);
select test.ok(pg_temp.status() = 'active', 'late events about the old subscription change nothing');

-- Admin: trial extensions are controlled and audited.
begin;
update public.subscriptions set status = 'trialing', stripe_subscription_id = null, stripe_status = null, trial_ends_at = now() + interval '2 days'
 where technician_id = (select tid from k);
select test.login('00000000-0000-0000-0000-0000000098a1');
select test.throws($$ select public.admin_extend_trial((select tid from k), 7, 'Please') $$, 'technicians can''t extend their own trial', '42501');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000098ad');
select test.throws($$ select public.admin_extend_trial((select tid from k), 61, 'Slow start') $$, 'at most 60 days at a time', '22023');
select test.throws($$ select public.admin_extend_trial((select tid from k), 7, '') $$, 'a reason is required', '22023');
select public.admin_extend_trial((select tid from k), 30, 'Started during finals');
select public.admin_extend_trial((select tid from k), 30, 'Still finals');
select test.throws($$ select public.admin_extend_trial((select tid from k), 1, 'One more') $$, 'no more than 60 extra days in total', '22023');
select test.ok((select count(*) = 1 from public.admin_subscriptions('trialing') where technician_id = (select tid from k) and trial_extended_days = 60),
               'admins see trial statuses and extensions');
select test.logout();
select test.ok((select trial_ends_at > now() + interval '61 days' and trial_extended_days = 60 from public.subscriptions where technician_id = (select tid from k)), 'the trial moved out by 60 days');
select test.ok((select count(*) = 2 from public.admin_audit_logs where action = 'subscription.extend_trial' and target_id = (select tid from k)), 'every extension is audited');
select test.ok(pg_temp.n('trial.extended') = 2, 'the technician is told each time');
rollback;

begin;
select test.login('00000000-0000-0000-0000-0000000098ad');
select test.throws($$ select public.admin_extend_trial((select tid from k), 7, 'Not a trial') $$, 'paid plans can''t get trial days', '55000');
rollback;

-- A trial that ends without a card.
begin;
update public.subscriptions set status = 'trialing', stripe_subscription_id = null, stripe_status = null, trial_ends_at = now() - interval '1 minute'
 where technician_id = (select tid from k);
select test.ok(not public.is_technician_bookable((select tid from k)), 'with enforcement on, an over trial isn''t bookable even before the job runs');
select test.ok((public.run_subscription_jobs() ->> 'trials_ended')::int = 1 and pg_temp.status() = 'expired', 'the job ends trials without a card');
update public.platform_settings set value = 'false' where key = 'subscription_enforced';
select test.ok(public.is_technician_bookable((select tid from k)), 'with enforcement off, nobody loses bookings');
rollback;

-- Trial reminders say whether a card is on file.
begin;
update public.subscriptions set status = 'trialing', trial_ends_at = now() + interval '2 days 12 hours' where technician_id = (select tid from k);
select public.queue_reminders();
select test.ok((select payload ->> 'has_card' = 'true' and payload ->> 'days' = '3' from public.notifications
                 where user_id = '00000000-0000-0000-0000-0000000098a1' and type = 'trial.ending'),
               'the 3-day reminder knows a card is on file');
rollback;

-- Invoices: owners and admins only.
begin;
select test.login('00000000-0000-0000-0000-0000000098a1');
select test.ok((select count(*) = 1 from public.subscription_invoices), 'technicians see their payment history');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000098c1');
select test.ok((select count(*) = 0 from public.subscription_invoices), 'nobody else does');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000098ad');
select test.ok((select (j ->> 'mrr_cents')::int >= 500 and (j ->> 'subscription_revenue_cents')::int >= 500
                  from (select public.admin_finance(now() - interval '1 day', now() + interval '1 day') as j) x),
               'the finance report shows recurring revenue');
select test.ok((select (public.admin_kpis(now() - interval '1 day', now() + interval '1 day') ->> 'paid_subscriptions')::int >= 1), 'analytics count paying technicians');
rollback;

update public.platform_settings set value = 'false' where key = 'subscription_enforced';

-- The trial length follows the admin setting.
begin;
update public.platform_settings set value = '2' where key = 'trial_length_months';
insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000098a2', 'tia98@example.com', '{"first_name":"Tia","last_name":"Two","roles":["technician"],"adult_confirmed":true,"terms_accepted":true}', now());
select test.login('00000000-0000-0000-0000-0000000098a2');
select public.start_technician_draft('Tia Two');
select test.logout();
update public.technician_profiles set approval_status = 'approved' where user_id = '00000000-0000-0000-0000-0000000098a2';
select test.ok((select trial_ends_at = trial_started_at + interval '2 months' from public.subscriptions where user_id = '00000000-0000-0000-0000-0000000098a2'),
               'trial length follows the setting');
rollback;

\echo 'All subscription tests passed.'
