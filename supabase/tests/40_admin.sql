-- Admin tools: suspension, user search, reports queue, settings, catalog audit.
\set ON_ERROR_STOP on
\set QUIET on

insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000004a1', 'boss@example.com',   '{"first_name":"Bea","last_name":"Boss","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000004a2', 'second@example.com', '{"first_name":"Sam","last_name":"Second","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000004b1', 'nina@example.com',   '{"first_name":"Nina","last_name":"Park","roles":["technician"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000004c1', 'cora@example.com',   '{"first_name":"Cora","last_name":"Lane","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000004c2', 'dev_x@example.com',  '{"first_name":"Dev","last_name":"Under","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now());
insert into public.user_roles (user_id, role) values
  ('00000000-0000-0000-0000-0000000004a1', 'admin'),
  ('00000000-0000-0000-0000-0000000004a2', 'admin');

begin;
select test.login('00000000-0000-0000-0000-0000000004b1');
select public.start_technician_draft('Nina Nails');
commit;
-- Approval itself is covered in 30_application.sql; set it directly here.
update public.technician_profiles set approval_status = 'approved' where user_id = '00000000-0000-0000-0000-0000000004b1';

create temp table ids as
select (select id from public.technician_profiles where user_id = '00000000-0000-0000-0000-0000000004b1') as nina_tp;
grant select on ids to authenticated, anon;

-- ---------------------------------------------------------------------------
-- Only admins reach the admin functions
-- ---------------------------------------------------------------------------
begin;
select test.login('00000000-0000-0000-0000-0000000004c1');
select test.throws($$ select * from public.admin_search_users('') $$, 'members cannot search accounts', '42501');
select test.throws($$ select public.admin_user_detail('00000000-0000-0000-0000-0000000004b1') $$, 'members cannot open account details', '42501');
select test.throws($$ select public.admin_set_account_suspended('00000000-0000-0000-0000-0000000004b1', true, 'Trying to suspend someone') $$,
                   'members cannot suspend accounts', '42501');
select test.throws($$ select public.admin_overview() $$, 'members cannot see overview counts', '42501');
select test.throws($$ select * from public.admin_reports('open') $$, 'members cannot read the reports queue', '42501');
select test.throws($$ select public.admin_set_setting('subscription_enforced', 'true') $$, 'members cannot change settings', '42501');
rollback;

-- ---------------------------------------------------------------------------
-- Search
-- ---------------------------------------------------------------------------
begin;
select test.login('00000000-0000-0000-0000-0000000004a1');
select test.ok((select count(*) = 1 from public.admin_search_users('cora@')), 'admins find an account by part of its email');
select test.ok((select count(*) = 1 from public.admin_search_users('nina nails')), 'admins find a technician by display name');
select test.ok((select count(*) = 1 from public.admin_search_users('dev_')), 'an underscore is matched literally');
select test.ok((select count(*) = 0 from public.admin_search_users('%')), 'a percent sign is matched literally, not as a wildcard');
select test.ok((select bool_and('technician' = any(roles)) and count(*) >= 1 from public.admin_search_users('', 'technicians')),
               'the technicians filter returns technicians only');
select test.ok((select count(*) = 2 from public.admin_search_users('', 'staff') where email like '%@example.com'
                 and id in ('00000000-0000-0000-0000-0000000004a1', '00000000-0000-0000-0000-0000000004a2')),
               'the staff filter lists admins');
select test.ok((select total >= 5 from public.admin_search_users('', 'all', 1) limit 1), 'each row carries the total for paging');
select test.throws($$ select * from public.admin_search_users('', 'everyone') $$, 'an unknown filter is refused', '22023');
rollback;

-- ---------------------------------------------------------------------------
-- Reports
-- ---------------------------------------------------------------------------
begin;
select test.login('00000000-0000-0000-0000-0000000004c1');
insert into public.reports (reporter_id, subject_type, subject_id, category, details)
select '00000000-0000-0000-0000-0000000004c1', 'technician', nina_tp, 'wrong_service_or_price', 'Quoted $40, charged $70.' from ids;
select test.throws($$ insert into public.reports (reporter_id, subject_type, subject_id, category)
                      select '00000000-0000-0000-0000-0000000004c1', 'technician', nina_tp, 'spam' from ids $$,
                   'a second open report on the same profile by the same person is refused', '23505');
select test.throws($$ insert into public.reports (reporter_id, subject_type, subject_id, category)
                      values ('00000000-0000-0000-0000-0000000004c1', 'technician', gen_random_uuid(), 'spam') $$,
                   'a report on something that doesn''t exist is refused', 'P0002');
select test.throws($$ insert into public.reports (reporter_id, subject_type, subject_id, category)
                      values ('00000000-0000-0000-0000-0000000004c1', 'user', '00000000-0000-0000-0000-0000000004c1', 'spam') $$,
                   'people cannot report themselves', '22023');
select test.throws($$ insert into public.reports (reporter_id, subject_type, subject_id, category)
                      values ('00000000-0000-0000-0000-0000000004c2', 'user', '00000000-0000-0000-0000-0000000004b1', 'spam') $$,
                   'people cannot file a report in someone else''s name', '42501');
update public.reports set status = 'dismissed' where reporter_id = '00000000-0000-0000-0000-0000000004c1';
select test.ok((select status = 'open' from public.reports where reporter_id = '00000000-0000-0000-0000-0000000004c1'),
               'reporters cannot close their own report');
select test.throws($$ select public.admin_update_report((select id from public.reports limit 1), 'dismissed', 'nope nope') $$,
                   'reporters cannot use the staff report action', '42501');
commit;

begin;
select test.login('00000000-0000-0000-0000-0000000004b1');
insert into public.reports (reporter_id, subject_type, subject_id, category, details)
values ('00000000-0000-0000-0000-0000000004b1', 'user', '00000000-0000-0000-0000-0000000004c1', 'customer_no_show', 'Did not come.');
select test.ok((select count(*) = 1 from public.reports), 'reporters see only their own reports');
commit;

begin;
select test.login('00000000-0000-0000-0000-0000000004a1');
select test.ok((select count(*) = 2 from public.admin_reports('open')), 'the open queue lists both reports');
select test.ok((select subject_label = 'Nina Nails' and subject_user_id = '00000000-0000-0000-0000-0000000004b1'
                  and reporter_name = 'Cora Lane' and reports_on_subject = 1
                  from public.admin_reports('open') where subject_type = 'technician'),
               'queue rows name the reported profile, its account and the reporter');
select test.ok((select subject_label = 'Cora Lane' from public.admin_reports('open') where subject_type = 'user'),
               'reported accounts are named');
select test.ok((select (array_agg(subject_type order by created_at))[1] = 'technician' from public.admin_reports('open')),
               'the open queue is oldest first');
select test.throws($$ select public.admin_update_report((select id from public.reports where subject_type = 'technician'), 'resolved', '') $$,
                   'closing a report needs a note on what was done', '22023');
select public.admin_update_report((select id from public.reports where subject_type = 'technician'), 'investigating', null);
select public.admin_update_report((select id from public.reports where subject_type = 'technician'), 'resolved', 'Spoke with Nina; refunded $30.');
select test.ok((select status = 'resolved' and resolved_by = '00000000-0000-0000-0000-0000000004a1' and resolved_at is not null
                  and resolution like 'Spoke with Nina%' from public.reports where subject_type = 'technician'),
               'resolving records who closed it, when, and the note');
select test.ok((select count(*) = 1 from public.admin_reports('closed')), 'resolved reports move to the closed list');
select test.ok((select count(*) = 2 from public.admin_audit_logs where action = 'report.set_status'), 'each report change is audited');
commit;

begin;
select test.login('00000000-0000-0000-0000-0000000004c1');
insert into public.reports (reporter_id, subject_type, subject_id, category, details)
select '00000000-0000-0000-0000-0000000004c1', 'technician', nina_tp, 'inappropriate', 'Again.' from ids;
select test.ok(true, 'once a report is closed the same person can report again');
rollback;

-- ---------------------------------------------------------------------------
-- Suspension
-- ---------------------------------------------------------------------------
begin;
select test.login('00000000-0000-0000-0000-0000000004a1');
select test.throws($$ select public.admin_set_account_suspended('00000000-0000-0000-0000-0000000004a1', true, 'Testing myself here') $$,
                   'admins cannot suspend themselves', '42501');
select test.throws($$ select public.admin_set_account_suspended('00000000-0000-0000-0000-0000000004a2', true, 'Testing another admin') $$,
                   'staff accounts cannot be suspended until staff access is removed', '42501');
select test.throws($$ select public.admin_set_account_suspended('00000000-0000-0000-0000-0000000004b1', true, 'short') $$,
                   'suspending needs a real reason', '22023');
select public.admin_set_account_suspended('00000000-0000-0000-0000-0000000004b1', true, 'Repeated no-shows reported by clients.');
select public.admin_set_account_suspended('00000000-0000-0000-0000-0000000004b1', true, 'Repeated no-shows reported by clients.');
select test.ok((select count(*) = 1 from public.admin_audit_logs where action = 'account.suspend'), 'suspending twice logs once');
select test.ok((select (public.admin_user_detail('00000000-0000-0000-0000-0000000004b1') ->> 'email') = 'nina@example.com'),
               'account detail shows admins the email address');
select test.ok((select jsonb_array_length(public.admin_user_detail('00000000-0000-0000-0000-0000000004b1') -> 'history') = 1),
               'account detail includes its admin history');
select test.ok((select (public.admin_overview() ->> 'suspended_accounts')::int = 1), 'overview counts suspended accounts');
commit;

begin;
select test.logout();
set local role anon;
select test.ok((select count(*) = 0 from public.technician_profiles tp join ids on tp.id = ids.nina_tp),
               'a suspended technician''s profile is hidden from visitors');
select test.ok((select count(*) = 0 from public.technician_stats ts join ids on ts.technician_id = ids.nina_tp),
               'and from the public stats');
select test.ok((select not public.is_technician_bookable(nina_tp) from ids), 'and cannot be booked');
rollback;

begin;
select test.login('00000000-0000-0000-0000-0000000004b1');
select test.ok((select approval_status = 'approved' from public.technician_profiles where user_id = auth.uid()),
               'the technician still sees their own profile, still approved');
select test.ok((select suspended_reason like 'Repeated%' from public.users where id = auth.uid()),
               'suspended people can read why');
select test.throws($$ update public.users set suspended_at = null, suspended_reason = null where id = auth.uid() $$,
                   'suspended people cannot lift their own suspension', '42501');
select test.throws($$ insert into public.reports (reporter_id, subject_type, subject_id, category)
                      values ('00000000-0000-0000-0000-0000000004b1', 'user', '00000000-0000-0000-0000-0000000004c2', 'spam') $$,
                   'suspended accounts cannot file reports', '42501');
rollback;

begin;
select test.login('00000000-0000-0000-0000-0000000004a1');
select public.admin_set_account_suspended('00000000-0000-0000-0000-0000000004b1', false, 'Talked it through.');
select test.ok((select suspended_at is null and suspended_reason is null from public.users where id = '00000000-0000-0000-0000-0000000004b1'),
               'restoring clears the suspension');
select test.ok((select count(*) = 1 from public.admin_audit_logs where action = 'account.restore'), 'restoring is audited');
commit;

begin;
set local role anon;
select test.ok((select count(*) = 1 from public.technician_profiles tp join ids on tp.id = ids.nina_tp),
               'a restored technician is public again without re-approval');
rollback;

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------
begin;
select test.login('00000000-0000-0000-0000-0000000004a1');
select test.throws($$ select public.admin_set_setting('subscription_enforced', '"yes"') $$, 'a switch stays true/false', '22023');
select test.throws($$ select public.admin_set_setting('subscription_price_cents', '4.5') $$, 'prices are whole cents', '22023');
select test.throws($$ select public.admin_set_setting('trial_length_months', '24') $$, 'trial length has a ceiling', '22023');
select test.throws($$ select public.admin_set_setting('trial_reminder_days', '[7, 0]') $$, 'reminder days must be 1–60', '22023');
select test.throws($$ select public.admin_set_setting('made_up_key', '1') $$, 'unknown settings are refused', 'P0002');
select public.admin_set_setting('subscription_price_cents', '700');
select public.admin_set_setting('subscription_price_cents', '700');
select test.ok((select value = '700'::jsonb and updated_by = '00000000-0000-0000-0000-0000000004a1'
                  from public.platform_settings where key = 'subscription_price_cents'), 'a valid change is saved with who made it');
select test.ok((select count(*) = 1 from public.admin_audit_logs where action = 'setting.update'), 'saving the same value twice logs once');
rollback;

-- ---------------------------------------------------------------------------
-- Colleges, categories, cancellation default
-- ---------------------------------------------------------------------------
begin;
select test.login('00000000-0000-0000-0000-0000000004c1');
select test.throws($$ insert into public.colleges (name, slug, city, state) values ('Fake U', 'fake-u', 'Nowhere', 'CA') $$,
                   'members cannot add colleges', '42501');
rollback;

begin;
select test.login('00000000-0000-0000-0000-0000000004a1');
insert into public.colleges (name, short_name, slug, city, state, email_domains)
values ('Allan Hancock College', 'Hancock', 'hancock', 'Santa Maria', 'CA', '{hancockcollege.edu}');
update public.service_categories set is_active = false where slug = (select slug from public.service_categories order by sort_order limit 1);
select test.ok((select count(*) = 1 from public.admin_audit_logs where action = 'colleges.insert' and after ->> 'name' = 'Allan Hancock College'),
               'adding a college is audited with the new row');
select test.ok((select count(*) = 1 from public.admin_audit_logs where action = 'service_categories.update'
                  and before ->> 'is_active' = 'true' and after ->> 'is_active' = 'false'),
               'hiding a category is audited with before and after');
select public.admin_set_default_cancellation_policy((select id from public.cancellation_policies where free_until_hours = 72));
select test.ok((select count(*) = 1 and bool_and(free_until_hours = 72) from public.cancellation_policies where is_default),
               'exactly one cancellation policy is the default after a switch');
rollback;

begin;
select test.login('00000000-0000-0000-0000-0000000004c1');
select test.ok((select count(*) = 0 from public.admin_audit_logs), 'members cannot read the audit log');
select test.throws($$ insert into public.admin_audit_logs (action, target_type) values ('fake', 'x') $$,
                   'nobody writes audit rows directly', '42501');
rollback;
\echo ''
\echo 'All admin tool tests passed.'
