-- Analytics: allowed events only, demo data excluded, admin-only KPIs.
\set ON_ERROR_STOP on
\set QUIET on

insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000099a1', 'kpi-admin@example.com', '{"first_name":"Kay","last_name":"Pi","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000099d1', 'demo-client@example.com', '{"first_name":"Demo","last_name":"Client","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000099c1', 'real-client@example.com', '{"first_name":"Real","last_name":"Client","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now());
insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000099a1', 'admin');
update public.users set is_demo = true where id = '00000000-0000-0000-0000-0000000099d1';

begin;
select test.login('00000000-0000-0000-0000-0000000099c1');
select test.throws($$ update public.users set is_demo = true where id = auth.uid() $$, 'people cannot mark themselves as demo data', '42501');
insert into public.analytics_events (user_id, name, props) values (auth.uid(), 'search_performed', '{"category":"nails"}');
select test.throws($$ insert into public.analytics_events (user_id, name) values (auth.uid(), 'made_up_event') $$, 'only known events are accepted', '42501');
select test.throws($$ insert into public.analytics_events (user_id, name) values ('00000000-0000-0000-0000-0000000099a1', 'search_performed') $$,
                   'nobody can record events as someone else', '42501');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000099d1');
insert into public.analytics_events (user_id, name) values (auth.uid(), 'search_performed');
select test.logout();
select test.ok((select is_synthetic from public.analytics_events where user_id = '00000000-0000-0000-0000-0000000099d1'), 'events from demo accounts are flagged synthetic');
select test.ok((select college_id is not null from public.analytics_events where user_id = '00000000-0000-0000-0000-0000000099c1')
               or (select college_id is null from public.users where id = '00000000-0000-0000-0000-0000000099c1'),
               'events carry the person''s college');

select test.login('00000000-0000-0000-0000-0000000099c1');
select test.throws($$ select public.admin_kpis(now() - interval '7 days', now()) $$, 'members cannot read KPIs', '42501');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000099a1');
create temp table k as select public.admin_kpis(now() - interval '1 day', now() + interval '1 minute') as v, public.admin_overview() as o,
                              (select count(*) from public.admin_daily_series(now() - interval '7 days', now())) as days;
select test.logout();
select test.ok((select (v ->> 'searches')::int from k) = (select count(*) from public.analytics_events where not is_synthetic and created_at > now() - interval '1 day'),
               'KPIs count real searches and leave demo ones out');
select test.ok((select (v ->> 'new_clients')::int from k) = (select count(*) from public.users u join public.user_roles r on r.user_id = u.id and r.role = 'customer'
                                                             where not u.is_demo and u.deleted_at is null and u.created_at > now() - interval '1 day'),
               'new clients exclude demo accounts');
select test.ok((select days = 8 from k), 'the daily series has one row per day');
select test.ok((select (o ->> 'customers')::int from k) = (select count(*) from public.user_roles r join public.users u on u.id = r.user_id
                                                            where r.role = 'customer' and not u.is_demo and u.deleted_at is null),
               'overview totals leave demo accounts out');
rollback;

\echo 'All analytics tests passed.'
