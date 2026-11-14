-- Sign-up, roles, role switching and student verification.
\set ON_ERROR_STOP on
\set QUIET on

insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000001a1', 'tess@example.com',
   '{"first_name":"Tess","last_name":"Ito","roles":["technician"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000001a2', 'max@calpoly.edu',
   '{"first_name":"Max","last_name":"Ruiz","roles":["customer","admin"],"adult_confirmed":true,"terms_accepted":true}', null),
  ('00000000-0000-0000-0000-0000000001a3', 'gina@gmail.com',
   '{"full_name":"Gina Park","email_verified":true}', now());

select test.ok((select array_agg(role::text order by role) = '{technician}' from public.user_roles
                 where user_id = '00000000-0000-0000-0000-0000000001a1'), 'sign-up as a technician grants only that role');
select test.ok((select active_role = 'technician' from public.users where id = '00000000-0000-0000-0000-0000000001a1'),
               'a technician-only account lands on the Pro side');
select test.ok((select count(*) = 0 from public.customer_profiles where user_id = '00000000-0000-0000-0000-0000000001a1'),
               'no customer profile for a technician-only account');
select test.ok((select adult_confirmed_at is not null and terms_accepted_at is not null
                  from public.users where id = '00000000-0000-0000-0000-0000000001a1'),
               'age and terms confirmations from the sign-up form are recorded');

select test.ok((select array_agg(role::text) = '{customer}' from public.user_roles
                 where user_id = '00000000-0000-0000-0000-0000000001a2'),
               'an "admin" role smuggled into sign-up metadata is ignored');
select test.ok((select count(*) = 1 from public.customer_profiles where user_id = '00000000-0000-0000-0000-0000000001a2'),
               'customers get a customer profile');

select test.ok((select count(*) = 0 from public.user_roles where user_id = '00000000-0000-0000-0000-0000000001a3'),
               'an OAuth sign-up has no roles until onboarding');
select test.ok((select first_name = 'Gina' and last_name = 'Park' and adult_confirmed_at is null
                  from public.users where id = '00000000-0000-0000-0000-0000000001a3'),
               'an OAuth sign-up gets its name but must still confirm age and terms');

-- Student verification follows a verified college email.
update public.users set college_id = (select id from public.colleges where slug = 'cal-poly-slo')
 where id in ('00000000-0000-0000-0000-0000000001a2', '00000000-0000-0000-0000-0000000001a3');
select test.ok((select count(*) = 0 from public.student_verifications where user_id = '00000000-0000-0000-0000-0000000001a2'),
               'a college email is not Student Verified before the email is confirmed');
update auth.users set email_confirmed_at = now() where id = '00000000-0000-0000-0000-0000000001a2';
select test.ok((select count(*) = 1 from public.student_verifications where user_id = '00000000-0000-0000-0000-0000000001a2'),
               'confirming a calpoly.edu email makes the account Student Verified');
select test.ok((select count(*) = 0 from public.student_verifications where user_id = '00000000-0000-0000-0000-0000000001a3'),
               'choosing Cal Poly with a personal email does not claim student status');

begin;
select test.login('00000000-0000-0000-0000-0000000001a3');
select test.throws($$ update public.users set active_role = 'technician' where id = auth.uid() $$,
                   'cannot switch into a role you do not hold', '42501');
select test.throws($$ select public.add_my_roles(array['admin']) $$, 'onboarding cannot grant admin', '42501');
select public.add_my_roles(array['customer', 'technician']);
update public.users set adult_confirmed_at = now(), terms_accepted_at = now() where id = auth.uid();
update public.users set active_role = 'technician' where id = auth.uid();
select test.ok((select active_role = 'technician' from public.users where id = auth.uid()), 'C: a dual-role user can switch to Pro');
update public.users set active_role = 'customer' where id = auth.uid();
select test.ok((select active_role = 'customer' from public.users where id = auth.uid()), 'C: and back to customer');
select test.throws($$ update public.users set adult_confirmed_at = null where id = auth.uid() $$,
                   'the age confirmation cannot be withdrawn', '42501');

select public.start_technician_draft('Gina Glow', '');
select public.start_technician_draft('Gina Glow Studio', 'Glow Co');
select test.ok((select count(*) = 1 and min(display_name) = 'Gina Glow Studio' and min(approval_status::text) = 'draft'
                  from public.technician_profiles where user_id = auth.uid()),
               'starting the technician application creates one draft and updates it');
commit;

\echo ''
\echo 'All onboarding tests passed.'
