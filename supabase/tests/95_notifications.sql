-- Notifications: each status change notifies the right person once (acceptance test D),
-- message notices fold together, reminders, and the email outbox.
\set ON_ERROR_STOP on
\set QUIET on

insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
  ('00000000-0000-0000-0000-00000000f0a1', 'nia@example.com', '{"first_name":"Nia","last_name":"Nails","roles":["technician"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-00000000f0c1', 'ola@example.com', '{"first_name":"Ola","last_name":"Client","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-00000000f0ad', 'adf@example.com', '{"first_name":"Ad","last_name":"Min","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now());
insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-00000000f0ad', 'admin');

begin;
select test.login('00000000-0000-0000-0000-00000000f0a1');
select public.start_technician_draft('Nia Nails');
commit;
begin;
select test.login('00000000-0000-0000-0000-00000000f0ad');
select public.admin_set_technician_status((select id from public.technician_profiles where user_id = '00000000-0000-0000-0000-00000000f0a1'), 'approved', 'Welcome aboard!');
commit;

create temp table n as
select tp.id as tid, (date_trunc('week', now() at time zone 'America/Los_Angeles') + interval '2 weeks')::date as mon
  from public.technician_profiles tp where tp.user_id = '00000000-0000-0000-0000-00000000f0a1';
grant select on n to authenticated;
insert into public.services (id, technician_id, category_id, title, price_cents, duration_min)
values ('00000000-0000-0000-0000-00000000f00a', (select tid from n), (select id from public.service_categories where slug = 'nails'), 'Gel-X', 6000, 60);
insert into public.availability_rules (technician_id, weekday, start_time, end_time)
select (select tid from n), d, '08:00', '20:00' from generate_series(0, 6) d;

create or replace function pg_temp.count_for(p_user uuid, p_type text) returns bigint language sql as $$
  select count(*) from public.notifications where user_id = p_user and type = p_type $$;

select test.ok(pg_temp.count_for('00000000-0000-0000-0000-00000000f0a1', 'application.approved') = 1
               and (select payload ->> 'reason' = 'Welcome aboard!' from public.notifications where type = 'application.approved'
                     and user_id = '00000000-0000-0000-0000-00000000f0a1'),
               'approval notifies the technician once, with the admin''s note');

begin;
select test.login('00000000-0000-0000-0000-00000000f0c1');
create temp table nb on commit preserve rows as
select public.request_booking('00000000-0000-0000-0000-00000000f00a', '{}', ((select mon from n) + time '10:00') at time zone 'America/Los_Angeles') as id;
commit;
grant select on nb to authenticated;
select test.ok(pg_temp.count_for('00000000-0000-0000-0000-00000000f0a1', 'booking.requested') = 1, 'a request notifies the technician');
select test.ok(pg_temp.count_for('00000000-0000-0000-0000-00000000f0c1', 'booking.requested') = 0, 'not the client who sent it');

begin;
select test.login('00000000-0000-0000-0000-00000000f0a1');
select public.respond_to_booking((select id from nb), true);
commit;
select test.ok(pg_temp.count_for('00000000-0000-0000-0000-00000000f0c1', 'booking.confirmed') = 1, 'accepting notifies the client once');

begin;
select test.login('00000000-0000-0000-0000-00000000f0c1');
select public.propose_reschedule((select id from nb), ((select mon from n) + time '13:00') at time zone 'America/Los_Angeles');
select test.logout();
select test.login('00000000-0000-0000-0000-00000000f0a1');
select public.respond_reschedule((select id from nb), true);
commit;
select test.ok(pg_temp.count_for('00000000-0000-0000-0000-00000000f0a1', 'booking.reschedule_proposed') = 1, 'a proposed time notifies the other side');
select test.ok(pg_temp.count_for('00000000-0000-0000-0000-00000000f0c1', 'booking.rescheduled') = 1, 'the move notifies whoever proposed it');

begin;
select test.login('00000000-0000-0000-0000-00000000f0c1');
select public.cancel_booking((select id from nb), 'Sick');
commit;
select test.ok(pg_temp.count_for('00000000-0000-0000-0000-00000000f0a1', 'booking.cancelled') = 1
               and pg_temp.count_for('00000000-0000-0000-0000-00000000f0c1', 'booking.cancelled') = 0,
               'a client''s cancellation notifies only the technician, once (two status steps, one notice)');

-- Messages fold into one unread notice per conversation
begin;
select test.login('00000000-0000-0000-0000-00000000f0c1');
create temp table nc on commit preserve rows as select public.start_conversation((select tid from n)) as id;
insert into public.messages (conversation_id, sender_id, body) values ((select id from nc), auth.uid(), 'Hi!'), ((select id from nc), auth.uid(), 'Are you free Friday?');
commit;
grant select on nc to authenticated;
select test.ok((select count(*) = 1 and max((payload ->> 'count')::int) = 2 and max(payload ->> 'preview') = 'Are you free Friday?'
                  from public.notifications where user_id = '00000000-0000-0000-0000-00000000f0a1' and type = 'message.new'),
               'two messages make one notice with the latest preview');
begin;
select test.login('00000000-0000-0000-0000-00000000f0a1');
select public.mark_conversation_read((select id from nc));
commit;
select test.ok((select bool_and(read_at is not null) from public.notifications where user_id = '00000000-0000-0000-0000-00000000f0a1' and type = 'message.new'),
               'reading the conversation clears its notice');

-- People only see and change their own
begin;
select test.login('00000000-0000-0000-0000-00000000f0c1');
select test.ok((select count(*) > 0 from public.notifications) and (select bool_and(user_id = auth.uid()) from public.notifications), 'notifications are private');
select test.ok(public.mark_notifications_read() >= 1, 'mark all read');
select test.ok((select count(*) = 0 from public.notifications where read_at is null), 'nothing unread after');
select test.throws($$ select public.queue_reminders() $$, 'members cannot run reminder jobs', '42501');
select test.throws($$ select * from public.claim_notification_emails() $$, 'members cannot read the email queue', '42501');
rollback;

-- Reminders
begin;
select test.login('00000000-0000-0000-0000-00000000f0c1');
create temp table nr on commit drop as select public.request_booking('00000000-0000-0000-0000-00000000f00a', '{}', ((select mon from n) + time '15:00') at time zone 'America/Los_Angeles') as id;
select test.logout();
update public.bookings set expires_at = now() + interval '2 hours' where id = (select id from nr);
select public.queue_reminders();
select public.queue_reminders();
select test.ok(pg_temp.count_for('00000000-0000-0000-0000-00000000f0a1', 'booking.respond_soon') = 1, 'a request about to expire nudges the technician once');
set local pp.actor = 'technician';
update public.bookings set status = 'confirmed', expires_at = null, starts_at = now() + interval '20 hours', ends_at = now() + interval '21 hours', blocked_until = now() + interval '21 hours' where id = (select id from nr);
select public.queue_reminders();
select public.queue_reminders();
select test.ok(pg_temp.count_for('00000000-0000-0000-0000-00000000f0c1', 'booking.reminder') = 1
               and pg_temp.count_for('00000000-0000-0000-0000-00000000f0a1', 'booking.reminder') = 1,
               'both people get one reminder the day before');
update public.subscriptions set trial_ends_at = now() + interval '2 days 12 hours' where technician_id = (select tid from n);
select public.queue_reminders();
select public.queue_reminders();
select test.ok((select count(*) = 1 and max(payload ->> 'days') = '3' from public.notifications where type = 'trial.ending' and user_id = '00000000-0000-0000-0000-00000000f0a1'),
               'the 3-day trial reminder goes out once');
rollback;

-- Email outbox respects preferences
begin;
insert into public.notification_preferences (user_id, email_messages) values ('00000000-0000-0000-0000-00000000f0a1', false);
update public.notifications set created_at = now() - interval '20 minutes', read_at = null where type = 'message.new';
create temp table claimed on commit drop as select * from public.claim_notification_emails(200);
select test.ok((select count(*) = 0 from claimed where type = 'message.new' and user_id = '00000000-0000-0000-0000-00000000f0a1'), 'message emails are skipped when turned off');
select test.ok((select count(*) >= 1 from claimed where type = 'booking.confirmed' and email = 'ola@example.com'), 'booking emails go to the account email');
select test.ok((select count(*) = 0 from public.claim_notification_emails(200)), 'claimed emails are not handed out twice');
rollback;

\echo 'All notification tests passed.'
