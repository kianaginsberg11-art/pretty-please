-- Card payments: Connect readiness, checkout, confirmation by webhook, balances, refunds by policy,
-- paying after a slot was released, admin refunds and disputes, earnings, instant booking.
\set ON_ERROR_STOP on
\set QUIET on

insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000097a1', 'pia97@example.com', '{"first_name":"Pia","last_name":"Paid","roles":["technician"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000097a2', 'dee97@example.com', '{"first_name":"Dee","last_name":"Direct","roles":["technician"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000097c1', 'cara97@example.com', '{"first_name":"Cara","last_name":"Card","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000097c2', 'nell97@example.com', '{"first_name":"Nell","last_name":"Nosy","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000097ad', 'adm97@example.com', '{"first_name":"Ada","last_name":"Admin","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now());
insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000097ad', 'admin');

do $$
begin
  perform test.login('00000000-0000-0000-0000-0000000097a1');
  perform public.start_technician_draft('Pia Paid');
  perform test.logout();
  perform test.login('00000000-0000-0000-0000-0000000097a2');
  perform public.start_technician_draft('Dee Direct');
  perform test.logout();
end $$;

create temp table k as
select (select id from public.technician_profiles where user_id = '00000000-0000-0000-0000-0000000097a1') as tid,
       (select id from public.technician_profiles where user_id = '00000000-0000-0000-0000-0000000097a2') as did,
       (date_trunc('week', now() at time zone 'America/Los_Angeles') + interval '2 weeks')::date as mon;
grant select on k to anon, authenticated;
create or replace function pg_temp.at(p_day integer, p_time time) returns timestamptz language sql as $$
  select ((select mon from k) + p_day + p_time) at time zone 'America/Los_Angeles';
$$;

update public.technician_profiles set approval_status = 'approved', buffer_minutes = 0 where id in ((select tid from k), (select did from k));
insert into public.services (id, technician_id, category_id, title, price_cents, duration_min, deposit_cents) values
  ('00000000-0000-0000-0000-00000000970a', (select tid from k), (select id from public.service_categories where slug = 'nails'), 'Gel-X full set', 6500, 60, 2000),
  ('00000000-0000-0000-0000-00000000970b', (select tid from k), (select id from public.service_categories where slug = 'nails'), 'Gel polish', 5500, 60, 0),
  ('00000000-0000-0000-0000-00000000970d', (select did from k), (select id from public.service_categories where slug = 'nails'), 'Nail art', 4000, 60, 0);
insert into public.service_locations (technician_id, kind, public_label) values ((select tid from k), 'home_studio', 'Downtown'), ((select did from k), 'home_studio', 'Foothill');
insert into public.availability_rules (technician_id, weekday, start_time, end_time)
select t, d, '08:00', '20:00' from generate_series(0, 6) d, (values ((select tid from k)), ((select did from k))) v(t);
update public.platform_settings set value = 'true' where key = 'card_payments_enabled';

create or replace function pg_temp.n(p_user uuid, p_type text) returns bigint language sql as $$
  select count(*) from public.notifications where user_id = p_user and type = p_type $$;

-- ---------------------------------------------------------------------------
-- Connect readiness
-- ---------------------------------------------------------------------------
select test.ok(not public.technician_takes_cards((select tid from k)), 'no Stripe account: no card payments');
begin;
select test.login('00000000-0000-0000-0000-0000000097a1');
select test.throws($$ select public.set_card_payments(true) $$, 'cards can''t be switched on before Stripe setup', '55000');
select test.throws($$ update public.technician_profiles set card_payments = true where user_id = auth.uid() $$, 'technicians can''t flip the card switch directly', '42501');
rollback;

select public.stripe_link_account((select tid from k), 'acct_test97');
select public.stripe_sync_account('acct_test97', false, false, true, '{external_account}', 'requirements.past_due');
select test.ok(not public.technician_takes_cards((select tid from k)), 'details sent but charges not enabled: still no cards');
select public.stripe_sync_account('acct_test97', true, true, true, '{}', null);
select test.ok(public.technician_takes_cards((select tid from k)), 'once Stripe enables charges, cards are on');
select test.ok(pg_temp.n('00000000-0000-0000-0000-0000000097a1', 'payouts.ready') = 1, 'the technician is told payouts are ready');
select test.ok((select stripe_sync_account('acct_unknown', true, true, true, '{}', null)) is null, 'unknown accounts are ignored');

begin;
select test.login('00000000-0000-0000-0000-0000000097c1');
select test.ok((select count(*) = 0 from public.stripe_accounts), 'clients can''t see technicians'' Stripe accounts');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000097a1');
select test.ok((select count(*) = 1 from public.stripe_accounts), 'technicians see their own payout status');
rollback;

begin;
update public.platform_settings set value = 'false' where key = 'card_payments_enabled';
select test.ok(not public.technician_takes_cards((select tid from k)), 'the platform switch turns card payments off for everyone');
rollback;

-- ---------------------------------------------------------------------------
-- Request → accept → pay (deposit) → confirmed
-- ---------------------------------------------------------------------------
begin;
select test.login('00000000-0000-0000-0000-0000000097c1');
create temp table b1 on commit preserve rows as select public.request_booking('00000000-0000-0000-0000-00000000970a', '{}', pg_temp.at(0, '10:00')) as id;
commit;
grant select on b1 to authenticated;

select test.ok((select payment_mode = 'stripe' and amount_due_cents = 2000 and paid_cents = 0
                       and fee_snapshot = '{"platform_bps": 0, "processing_bps": 290, "processing_fixed_cents": 30}'::jsonb
                  from public.bookings where id = (select id from b1)),
               'a card booking asks for the deposit up front and freezes the fee rates');

begin;
select test.login('00000000-0000-0000-0000-0000000097c1');
select test.throws($$ select public.prepare_booking_payment((select id from b1)) $$, 'nothing to pay before the technician accepts', '55000');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000097a1');
select test.ok(public.respond_to_booking((select id from b1), true) = 'accepted_awaiting_payment', 'accepting a card booking waits for payment');
commit;

select test.ok((select expires_at > now() and expires_at <= now() + interval '12 hours 1 minute' and expires_at <= starts_at from public.bookings where id = (select id from b1)),
               'the slot is held for the payment window, never past the start');
select test.ok(pg_temp.n('00000000-0000-0000-0000-0000000097c1', 'booking.payment_due') = 1, 'the client is asked to pay');

-- Fee changes after the request don't touch this booking.
update public.platform_settings set value = '500' where key = 'platform_fee_bps';

begin;
select test.login('00000000-0000-0000-0000-0000000097c2');
select test.throws($$ select public.prepare_booking_payment((select id from b1)) $$, 'other clients can''t pay for (or see) the booking', 'P0002');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000097a1');
select test.throws($$ select public.prepare_booking_payment((select id from b1)) $$, 'technicians can''t start checkout', '42501');
select test.throws($$ select public.record_checkout_paid(null, 'cs_x', 'pi_x', 'ch_x', 2000, 0) $$, 'members can''t record payments', '42501');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000097c1');
create temp table p1 on commit preserve rows as select public.prepare_booking_payment((select id from b1)) as j;
commit;
grant select on p1 to authenticated;

select test.ok((select (j ->> 'kind') = 'deposit' and (j ->> 'amount_cents')::int = 2000 and (j ->> 'fee_cents')::int = 88
                       and j ->> 'destination' = 'acct_test97' and j ->> 'customer_email' = 'cara97@example.com' from p1),
               'checkout charges the deposit, with the frozen fee (2.9% + 30¢), to the technician''s account');
update public.platform_settings set value = '0' where key = 'platform_fee_bps';

select public.attach_checkout_session(((select j from p1) ->> 'payment_id')::uuid, 'cs_test_97one', 'https://checkout.example/cs_test_97one', now() + interval '1 hour');
begin;
select test.login('00000000-0000-0000-0000-0000000097c1');
select test.ok((public.prepare_booking_payment((select id from b1)) ->> 'checkout_url') = 'https://checkout.example/cs_test_97one', 'an open checkout is reused, not duplicated');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000097a1');
select test.throws($$ select checkout_url from public.payments $$, 'nobody reads checkout links from the table', '42501');
select test.ok((select count(*) = 1 from public.payments where booking_id = (select id from b1)), 'the technician sees the pending payment row');
rollback;

select test.ok((public.record_checkout_paid(null, 'cs_test_97one', 'pi_97one', 'ch_97one', 2000, 88) ->> 'result') = 'confirmed', 'Stripe''s word confirms the booking');
select test.ok((public.record_checkout_paid(null, 'cs_test_97one', 'pi_97one', 'ch_97one', 2000, 88) ->> 'result') = 'duplicate', 'a repeated webhook changes nothing');
select test.ok((select status = 'confirmed' and paid_cents = 2000 and expires_at is null from public.bookings where id = (select id from b1)), 'paid and confirmed');
select test.ok((select count(*) = 1 from public.booking_events where booking_id = (select id from b1) and to_status = 'confirmed' and actor = 'system' and reason = 'Paid $20.00 by card'),
               'the timeline says the system confirmed it on payment');
select test.ok(pg_temp.n('00000000-0000-0000-0000-0000000097c1', 'booking.paid') = 1 and pg_temp.n('00000000-0000-0000-0000-0000000097a1', 'booking.payment_received') = 1,
               'both people hear about the payment');

-- The rest: by card, or marked paid in person.
begin;
select test.login('00000000-0000-0000-0000-0000000097c1');
select test.ok((select (j ->> 'kind') = 'balance' and (j ->> 'amount_cents')::int = 4500 from (select public.prepare_booking_payment((select id from b1)) as j) x),
               'the client can pay the remaining balance by card');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000097a1');
select public.mark_balance_paid((select id from b1));
select test.throws($$ select public.mark_balance_paid((select id from b1)) $$, 'a settled balance can''t be settled twice', '55000');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000097c1');
select test.throws($$ select public.prepare_booking_payment((select id from b1)) $$, 'nothing left to pay once it''s settled in person', '55000');
rollback;

-- ---------------------------------------------------------------------------
-- Refunds by the frozen policy
-- ---------------------------------------------------------------------------
-- On time: everything back.
begin;
select test.login('00000000-0000-0000-0000-0000000097c1');
select test.ok(public.cancel_booking((select id from b1), 'Exam moved') = 'cancelled', 'the client cancels in time');
select test.logout();
select test.ok((select refund_due_cents = 2000 and status = 'cancelled' from public.bookings where id = (select id from b1)), 'an on-time cancellation refunds the deposit');
select test.ok((select count(*) = 1 from public.payments where booking_id = (select id from b1) and kind = 'refund' and status = 'pending' and amount_cents = 2000 and application_fee_cents = 88),
               'a pending refund (with its share of the fee) waits for Stripe');
create temp table r1 on commit preserve rows as select * from public.claim_refunds((select id from b1));
select test.ok((select count(*) = 1 and bool_and(payment_intent = 'pi_97one' and amount_cents = 2000) from r1), 'the refund is handed to the app with the payment to refund');
select test.ok((select count(*) = 0 from public.claim_refunds((select id from b1))), 'a claimed refund isn''t handed out twice');
select public.record_refund_result((select refund_id from r1), 're_97one', 'succeeded');
select public.record_refund_result((select refund_id from r1), 're_97one', 'succeeded');
select test.ok((select refunded_cents = 2000 from public.bookings where id = (select id from b1)), 'the refund is counted once');
select test.ok((select status = 'refunded' and refunded_cents = 2000 from public.payments where stripe_payment_intent_id = 'pi_97one'), 'the charge shows as refunded');
select test.ok(pg_temp.n('00000000-0000-0000-0000-0000000097c1', 'payment.refunded') = 1, 'the client hears the refund went out');
rollback;

-- Late: the deposit is kept.
begin;
update public.bookings set starts_at = now() + interval '3 hours', ends_at = now() + interval '4 hours', blocked_until = now() + interval '4 hours' where id = (select id from b1);
select test.login('00000000-0000-0000-0000-0000000097c1');
select public.cancel_booking((select id from b1));
select test.logout();
select test.ok((select refund_due_cents = 0 and cancel_late from public.bookings where id = (select id from b1)), 'a late cancellation keeps the deposit');
select test.ok((select count(*) = 0 from public.payments where booking_id = (select id from b1) and kind = 'refund'), 'so no refund is queued');
rollback;

-- Late, paid in full: everything but the deposit comes back.
begin;
insert into public.payments (booking_id, technician_id, customer_id, kind, amount_cents, status, stripe_payment_intent_id, succeeded_at, application_fee_cents)
values ((select id from b1), (select tid from k), '00000000-0000-0000-0000-0000000097c1', 'balance', 4500, 'succeeded', 'pi_97bal', now(), 161);
select private.recalc_booking_money((select id from b1));
update public.bookings set starts_at = now() + interval '3 hours', ends_at = now() + interval '4 hours', blocked_until = now() + interval '4 hours' where id = (select id from b1);
select test.login('00000000-0000-0000-0000-0000000097c1');
select public.cancel_booking((select id from b1));
select test.logout();
select test.ok((select refund_due_cents = 4500 from public.bookings where id = (select id from b1)), 'late, paid in full: all but the deposit comes back');
rollback;

-- Technician cancels: everything back, late or not.
begin;
update public.bookings set starts_at = now() + interval '3 hours', ends_at = now() + interval '4 hours', blocked_until = now() + interval '4 hours' where id = (select id from b1);
select test.login('00000000-0000-0000-0000-0000000097a1');
select public.cancel_booking((select id from b1), 'I''m sick, so sorry');
select test.logout();
select test.ok((select refund_due_cents = 2000 from public.bookings where id = (select id from b1)), 'when the technician cancels, the client gets everything back');
rollback;

-- ---------------------------------------------------------------------------
-- Paying after the slot was released → automatic refund
-- ---------------------------------------------------------------------------
begin;
select test.login('00000000-0000-0000-0000-0000000097c1');
create temp table b2 on commit preserve rows as select public.request_booking('00000000-0000-0000-0000-00000000970b', '{}', pg_temp.at(0, '13:00')) as id;
select test.logout();
select test.login('00000000-0000-0000-0000-0000000097a1');
select public.respond_to_booking((select id from b2), true);
select test.logout();
select test.login('00000000-0000-0000-0000-0000000097c1');
create temp table p2 on commit preserve rows as select public.prepare_booking_payment((select id from b2)) as j;
commit;
grant select on b2, p2 to authenticated;
select test.ok(((select j from p2) ->> 'kind') = 'full' and ((select j from p2) ->> 'amount_cents')::int = 5500, 'without a deposit, the full price is paid up front');
select public.attach_checkout_session(((select j from p2) ->> 'payment_id')::uuid, 'cs_test_97two', 'https://checkout.example/two', now() + interval '1 hour');

update public.bookings set expires_at = now() - interval '1 minute' where id = (select id from b2);
select private.expire_stale_bookings((select tid from k));
select test.ok((select status = 'expired' from public.bookings where id = (select id from b2)), 'an unpaid hold expires and frees the slot');
select test.ok(pg_temp.n('00000000-0000-0000-0000-0000000097a1', 'booking.payment_expired') = 1, 'the technician hears it wasn''t paid');
select test.ok((select count(*) = 1 from public.claim_stale_checkouts() where session_id = 'cs_test_97two'), 'its open checkout is flagged for closing');
select test.ok((public.record_checkout_paid(null, 'cs_test_97two', 'pi_97two', 'ch_97two', 5500, 190) ->> 'result') = 'refund_needed', 'a payment that lands afterwards is sent back');
select test.ok((select count(*) = 1 from public.payments where booking_id = (select id from b2) and kind = 'refund' and status = 'pending' and amount_cents = 5500),
               'a full refund is queued');
select test.ok((select status = 'expired' from public.bookings where id = (select id from b2)), 'and the booking stays released');

-- A refund made in the Stripe dashboard is still recorded.
begin;
select public.record_stripe_refund('re_dash97', 'pi_97one', 500, 'succeeded');
select test.ok((select count(*) = 1 from public.payments where stripe_refund_id = 're_dash97' and reason = 'Refunded in Stripe' and status = 'succeeded'), 'dashboard refunds are recorded too');
select test.ok((select refunded_cents = 500 from public.bookings where id = (select id from b1)), 'and counted on the booking');
rollback;

-- ---------------------------------------------------------------------------
-- Admin refunds and disputes
-- ---------------------------------------------------------------------------
begin;
select test.login('00000000-0000-0000-0000-0000000097c1');
create temp table b3 on commit preserve rows as select public.request_booking('00000000-0000-0000-0000-00000000970b', '{}', pg_temp.at(1, '10:00')) as id;
select test.logout();
select test.login('00000000-0000-0000-0000-0000000097a1');
select public.respond_to_booking((select id from b3), true);
select test.logout();
select test.login('00000000-0000-0000-0000-0000000097c1');
create temp table p3 on commit preserve rows as select public.prepare_booking_payment((select id from b3)) as j;
commit;
grant select on b3 to authenticated;
select public.attach_checkout_session(((select j from p3) ->> 'payment_id')::uuid, 'cs_test_97three', 'https://checkout.example/three', now() + interval '1 hour');
select public.record_checkout_paid(((select j from p3) ->> 'payment_id')::uuid, null, 'pi_97three', 'ch_97three', 5500, 190);
update public.bookings set starts_at = now() - interval '3 hours', ends_at = now() - interval '2 hours', blocked_until = now() - interval '2 hours' where id = (select id from b3);

begin;
select test.login('00000000-0000-0000-0000-0000000097a1');
select public.mark_booking_outcome((select id from b3), 'completed');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000097c1');
select public.report_booking_issue((select id from b3), 'unsatisfactory_service', 'Two nails lifted the next day.');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000097c1');
select test.throws($$ select public.admin_refund_booking((select id from b3), 500, 'I want money back') $$, 'members can''t refund themselves', '42501');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000097ad');
select test.throws($$ select public.admin_resolve_dispute((select id from b3), 'completed', 'Partial refund agreed', 9000) $$, 'refunds can''t exceed what was paid', '22023');
select public.admin_resolve_dispute((select id from b3), 'completed', 'Partial refund for the lifted nails', 1500);
select test.throws($$ select public.admin_refund_booking((select id from b3), 5000, 'More back') $$, 'admin refunds can''t exceed what''s left', '22023');
select public.admin_refund_booking((select id from b3), 500, 'Goodwill for the wait');
select test.logout();
select test.ok((select count(*) = 2 and sum(amount_cents) = 2000 from public.payments where booking_id = (select id from b3) and kind = 'refund'), 'dispute and goodwill refunds are queued');
select test.ok((select count(*) = 2 from public.admin_audit_logs where target_id = (select id from b3) and action in ('booking.resolve_dispute', 'booking.refund')),
               'both are in the audit log');
select test.ok((select (after ->> 'refund_cents')::int = 1500 from public.admin_audit_logs where target_id = (select id from b3) and action = 'booking.resolve_dispute'),
               'the audit entry records the refund amount');
-- A refund Stripe rejects can be retried by an admin.
select public.record_refund_result((select id from public.payments where booking_id = (select id from b3) and kind = 'refund' and amount_cents = 500), null, 'failed', 'charge_disputed');
select test.login('00000000-0000-0000-0000-0000000097ad');
select test.ok((select count(*) = 1 from public.admin_payment_problems() where booking_id = (select id from b3) and status = 'failed'), 'admins see refunds that failed');
select public.admin_retry_refund((select id from public.payments where booking_id = (select id from b3) and kind = 'refund' and amount_cents = 500));
select test.logout();
select test.ok((select status = 'pending' and submitted_at is null from public.payments where booking_id = (select id from b3) and kind = 'refund' and amount_cents = 500), 'a retried refund goes back in the queue');
rollback;

-- ---------------------------------------------------------------------------
-- Earnings and the finance report
-- ---------------------------------------------------------------------------
begin;
select public.record_refund_result(r.refund_id, 're_97two_auto', 'succeeded') from public.claim_refunds((select id from b2)) r;
select test.login('00000000-0000-0000-0000-0000000097a1');
create temp table e on commit drop as select public.my_earnings(now() - interval '1 day', now() + interval '1 day') as j;
select test.ok((select (j ->> 'gross_cents')::int = 13000 and (j ->> 'refunds_cents')::int = 5500 and (j ->> 'payments')::int = 3 from e),
               'earnings add up card payments and refunds from payment records');
select test.ok((select (j ->> 'fees_cents')::int = 88 + 190 + 190 - 190 and (j ->> 'net_cents')::int = 1912 + 5310 + 5310 - 5310 from e),
               'fees and net earnings account for fees returned with refunds');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000097c1');
select test.throws($$ select public.my_earnings(now() - interval '1 day', now()) $$, 'clients have no earnings page', '42501');
select test.throws($$ select public.admin_finance(now() - interval '1 day', now()) $$, 'members can''t read the finance report', '42501');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000097ad');
select test.ok((select (j ->> 'gross_cents')::int >= 13000 and (j ->> 'card_bookings')::int >= 3 from (select public.admin_finance(now() - interval '1 day', now() + interval '1 day') as j) x),
               'the finance report adds up card payments');
select test.ok((select count(*) >= 4 from public.admin_payments_export(now() - interval '1 day', now() + interval '1 day')), 'the CSV export lists payments and refunds');
select test.logout();
commit;

-- ---------------------------------------------------------------------------
-- Instant booking
-- ---------------------------------------------------------------------------
update public.technician_profiles set booking_mode = 'instant' where id in ((select tid from k), (select did from k));
begin;
select test.login('00000000-0000-0000-0000-0000000097c2');
create temp table b4 on commit preserve rows as select public.request_booking('00000000-0000-0000-0000-00000000970b', '{}', pg_temp.at(2, '10:00')) as id;
create temp table b5 on commit preserve rows as select public.request_booking('00000000-0000-0000-0000-00000000970d', '{}', pg_temp.at(2, '10:00')) as id;
commit;
select test.ok((select status = 'accepted_awaiting_payment' and expires_at is not null from public.bookings where id = (select id from b4)),
               'instant booking with cards goes straight to payment');
select test.ok((select status = 'confirmed' and payment_mode = 'off_platform' from public.bookings where id = (select id from b5)),
               'instant booking without cards is confirmed at once');
select test.ok((select count(*) = 1 from public.booking_events where booking_id = (select id from b5) and to_status = 'confirmed' and actor = 'system' and reason = 'Instant booking'),
               'the system confirms instant bookings');
select test.ok((select count(*) from public.notifications where type = 'booking.requested' and payload ->> 'booking_id' in ((select id::text from b4), (select id::text from b5))) = 0
               and (select count(*) from public.notifications where type = 'booking.instant' and payload ->> 'booking_id' in ((select id::text from b4), (select id::text from b5))) = 2,
               'technicians hear about an instant booking once, not as a request');

-- ---------------------------------------------------------------------------
-- Webhook bookkeeping
-- ---------------------------------------------------------------------------
select test.ok(public.stripe_begin_event('evt_97', 'checkout.session.completed', null), 'a new event is handled');
select public.stripe_finish_event('evt_97');
select test.ok(not public.stripe_begin_event('evt_97', 'checkout.session.completed', null), 'a repeated event is skipped');
select test.ok(public.stripe_begin_event('evt_98', 'account.updated', 'acct_x'), 'events are tracked one by one');
select public.stripe_finish_event('evt_98', 'boom');
select test.ok(public.stripe_begin_event('evt_98', 'account.updated', 'acct_x'), 'a failed event is handled again on retry');

\echo 'All payment tests passed.'
