-- Messaging: who can start and read conversations (acceptance test G), unread counts, blocks, moderation.
\set ON_ERROR_STOP on
\set QUIET on

insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000008a1', 'mia8@example.com', '{"first_name":"Mia","last_name":"Makeup","roles":["technician"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000008c1', 'cass8@example.com', '{"first_name":"Cass","last_name":"Client","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000008c2', 'nosy8@example.com', '{"first_name":"Nosy","last_name":"Neighbor","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000008c3', 'unv8@example.com', '{"first_name":"Una","last_name":"Verified","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', null),
  ('00000000-0000-0000-0000-0000000008ad', 'mod8@example.com', '{"first_name":"Mo","last_name":"Derator","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now());
insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000008ad', 'moderator');

begin;
select test.login('00000000-0000-0000-0000-0000000008a1');
select public.start_technician_draft('Mia Makeup');
commit;
update public.technician_profiles set approval_status = 'approved' where user_id = '00000000-0000-0000-0000-0000000008a1';
create temp table m as select id as tid from public.technician_profiles where user_id = '00000000-0000-0000-0000-0000000008a1';
grant select on m to authenticated;

begin;
select test.login('00000000-0000-0000-0000-0000000008c1');
create temp table c on commit preserve rows as select public.start_conversation((select tid from m)) as id;
insert into public.messages (conversation_id, sender_id, body) values ((select id from c), auth.uid(), 'Hi! Do you do bridal trials?');
commit;
grant select on c to authenticated;

begin;
select test.login('00000000-0000-0000-0000-0000000008c1');
select test.ok(public.start_conversation((select tid from m)) = (select id from c), 'starting again reuses the same conversation');
select test.ok((select count(*) = 1 from public.my_conversations('customer') where id = (select id from c) and last_from_me), 'the client sees it in their inbox');
rollback;

begin;
select test.login('00000000-0000-0000-0000-0000000008a1');
select test.ok((select unread = 1 and other_name = 'Cass C.' from public.my_conversations('technician') where id = (select id from c)),
               'the technician sees one unread message and the client''s first name and initial');
select test.ok(public.my_unread_messages('technician') = 1, 'unread total for the Pro inbox');
select public.mark_conversation_read((select id from c));
select test.ok(public.my_unread_messages('technician') = 0, 'reading clears the count');
insert into public.messages (conversation_id, sender_id, body) values ((select id from c), auth.uid(), 'Yes! Weekends work best.');
select test.throws($$ select public.start_conversation(p_customer_id => '00000000-0000-0000-0000-0000000008c2') $$,
                   'technicians cannot cold-message people who never booked them', '42501');
rollback;

-- Acceptance test G
begin;
select test.login('00000000-0000-0000-0000-0000000008c2');
select test.ok((select count(*) = 0 from public.conversations where id = (select id from c)), 'outsiders cannot see the conversation');
select test.ok((select count(*) = 0 from public.messages where conversation_id = (select id from c)), 'outsiders cannot read its messages');
select test.throws($$ insert into public.messages (conversation_id, sender_id, body) values ((select id from c), auth.uid(), 'butting in') $$,
                   'outsiders cannot post into it', '42501');
select test.throws($$ insert into public.messages (conversation_id, sender_id, body) values ((select id from c), '00000000-0000-0000-0000-0000000008c1', 'pretending') $$,
                   'nobody can send as someone else', '42501');
rollback;

begin;
select test.login('00000000-0000-0000-0000-0000000008c3');
select test.throws($$ select public.start_conversation((select tid from m)) $$, 'unverified accounts cannot start conversations', '42501');
rollback;

-- Blocking
begin;
select test.login('00000000-0000-0000-0000-0000000008a1');
insert into public.user_blocks (blocker_id, blocked_id) values (auth.uid(), '00000000-0000-0000-0000-0000000008c1');
select test.ok((select blocked_by_me from public.my_conversations('technician') where id = (select id from c)), 'the inbox knows who you blocked');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000008c1');
select test.ok((select blocked_me from public.my_conversations('customer') where id = (select id from c)), 'the blocked person sees messaging is off');
select test.throws($$ insert into public.messages (conversation_id, sender_id, body) values ((select id from c), auth.uid(), 'hello?') $$,
                   'blocked people cannot send messages', '42501');
rollback;

-- Moderation
begin;
select test.login('00000000-0000-0000-0000-0000000008c1');
select test.throws($$ select * from public.admin_conversation((select id from c)) $$, 'members cannot open conversations as staff', '42501');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000008ad');
select test.ok((select count(*) = 1 from public.admin_conversation((select id from c))), 'moderators can read a reported conversation');
select public.admin_set_message_hidden((select id from public.admin_conversation((select id from c)) limit 1), true);
select test.logout();
select test.login('00000000-0000-0000-0000-0000000008a1');
select test.ok((select count(*) = 0 from public.messages where conversation_id = (select id from c)), 'hidden messages disappear for the other person');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000008c1');
select test.ok((select count(*) = 1 from public.messages where conversation_id = (select id from c)), 'the sender still sees what they sent');
rollback;

-- Rate limit: 20 a minute
begin;
select test.login('00000000-0000-0000-0000-0000000008c1');
insert into public.messages (conversation_id, sender_id, body) select (select id from c), auth.uid(), 'msg ' || g from generate_series(1, 19) g;
select test.throws($$ insert into public.messages (conversation_id, sender_id, body) values ((select id from c), auth.uid(), 'one too many') $$,
                   'sending more than 20 messages a minute is refused', '42501');
rollback;

\echo 'All messaging tests passed.'
