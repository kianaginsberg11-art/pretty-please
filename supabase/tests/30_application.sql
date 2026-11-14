-- Technician application: slugs, weekly hours, checklist, submission, license review, file access.
\set ON_ERROR_STOP on
\set QUIET on

insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000002a1', 'sofia@example.com', '{"first_name":"Sofia","last_name":"Reyes","roles":["technician"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000002a2', 'remy@example.com',  '{"first_name":"Remy","last_name":"Cho","roles":["technician"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000002a3', 'ops@example.com',   '{"first_name":"Ops","last_name":"Admin","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now());
insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000002a3', 'admin');

begin;
select test.login('00000000-0000-0000-0000-0000000002a1');
select public.start_technician_draft('Sofia''s Gel-X Nails!');
commit;
begin;
select test.login('00000000-0000-0000-0000-0000000002a2');
select public.start_technician_draft('Sofia''s Gel-X Nails');
commit;

select test.ok((select slug = 'sofia-s-gel-x-nails' from public.technician_profiles where user_id = '00000000-0000-0000-0000-0000000002a1'),
               'a readable slug is made from the display name');
select test.ok((select slug = 'sofia-s-gel-x-nails-2' from public.technician_profiles where user_id = '00000000-0000-0000-0000-0000000002a2'),
               'a second profile with the same name gets a numbered slug');

-- ---------------------------------------------------------------------------
-- Checklist and submission (acceptance test B)
-- ---------------------------------------------------------------------------
begin;
select test.login('00000000-0000-0000-0000-0000000002a1');
select test.ok((select public.application_checklist(public.my_technician_id()) =
                '{"photo":false,"about":false,"services":false,"portfolio":false,"areas":false,"hours":false}'::jsonb),
               'B: a new draft starts with nothing checked off');
select test.throws($$ select public.submit_technician_application() $$, 'B: an incomplete application cannot be submitted', '23514');

update public.technician_profiles
   set photo_path = '00000000-0000-0000-0000-0000000002a1/profile.webp',
       headline = 'Gel-X Nail Specialist',
       bio = 'Third-year Cal Poly student doing Gel-X and builder gel from my home studio.'
 where id = public.my_technician_id();
insert into public.services (id, technician_id, category_id, title, price_cents, duration_min)
values ('00000000-0000-0000-0000-0000000025e1', public.my_technician_id(),
        (select id from public.service_categories where slug = 'nails'), 'Gel-X Full Set', 4500, 90);
insert into public.portfolio_items (id, technician_id, title, historical_price_cents)
values ('00000000-0000-0000-0000-00000002f001', public.my_technician_id(), 'Chrome french', 5000);
insert into public.portfolio_images (portfolio_item_id, storage_path)
values ('00000000-0000-0000-0000-00000002f001', '00000000-0000-0000-0000-0000000002a1/portfolio/a.webp');
insert into public.service_locations (technician_id, kind, public_label, college_id)
values (public.my_technician_id(), 'home_studio', 'Near Cal Poly', (select id from public.colleges where slug = 'cal-poly-slo'));

insert into public.availability_rules (technician_id, weekday, start_time, end_time) values
  (public.my_technician_id(), 1, '15:00', '18:00'),
  (public.my_technician_id(), 1, '19:00', '21:00');
select test.ok(true, 'two separate blocks on the same day are allowed');
select test.throws($$ insert into public.availability_rules (technician_id, weekday, start_time, end_time)
                      values (public.my_technician_id(), 1, '17:30', '19:30') $$,
                   'overlapping hours on the same day are rejected', '23P01');
select test.throws($$ insert into public.availability_rules (technician_id, weekday, start_time, end_time)
                      values (public.my_technician_id(), 2, '18:00', '09:00') $$,
                   'hours must end after they start', '23514');

select test.ok((select not exists (select 1 from jsonb_each(public.application_checklist(public.my_technician_id())) where value = 'false'::jsonb)),
               'B: the checklist is complete');
select public.submit_technician_application();
select test.ok((select approval_status = 'submitted' and submitted_at is not null from public.technician_profiles where id = public.my_technician_id()),
               'B: the application is submitted');
select test.throws($$ select public.submit_technician_application() $$, 'B: it cannot be submitted twice', '55000');
select test.ok((select approval_status = 'submitted' from public.my_application_status()), 'B: the technician can see their status');
commit;

-- Another technician can't touch Sofia's hours, photos or files (acceptance test I).
begin;
select test.login('00000000-0000-0000-0000-0000000002a2');
select test.throws($$ insert into public.availability_rules (technician_id, weekday, start_time, end_time)
                      values ((select id from public.technician_profiles where user_id = '00000000-0000-0000-0000-0000000002a1'), 3, '09:00', '10:00') $$,
                   'I: cannot add hours to another technician', '42501');
select test.throws($$ insert into public.portfolio_images (portfolio_item_id, storage_path)
                      values ('00000000-0000-0000-0000-00000002f001', 'x/y.webp') $$,
                   'I: cannot add photos to another technician''s portfolio', '42501');
select test.ok((select public.application_checklist((select id from public.technician_profiles where user_id = '00000000-0000-0000-0000-0000000002a1')) is null),
               'I: cannot read another draft''s checklist');
commit;

-- ---------------------------------------------------------------------------
-- File storage
-- ---------------------------------------------------------------------------
begin;
select test.login('00000000-0000-0000-0000-0000000002a1');
insert into storage.objects (bucket_id, name) values
  ('portfolio',   '00000000-0000-0000-0000-0000000002a1/portfolio/a.webp'),
  ('credentials', '00000000-0000-0000-0000-0000000002a1/license.pdf');
select test.ok(true, 'owners upload into their own folder');
select test.throws($$ insert into storage.objects (bucket_id, name) values ('portfolio', '00000000-0000-0000-0000-0000000002a2/sneaky.webp') $$,
                   'nobody can upload into someone else''s folder', '42501');
select test.throws($$ insert into storage.objects (bucket_id, name) values ('portfolio', 'loose-file.webp') $$,
                   'files outside a personal folder are refused', '42501');
commit;
begin;
select test.login('00000000-0000-0000-0000-0000000002a2');
select test.ok((select count(*) = 0 from storage.objects where bucket_id = 'credentials'), 'another technician cannot see license documents');
delete from storage.objects where bucket_id = 'portfolio';
commit;
select test.ok((select count(*) = 1 from storage.objects where bucket_id = 'portfolio'), 'another technician cannot delete someone''s photos');
begin;
select test.login('00000000-0000-0000-0000-0000000002a3');
select test.ok((select count(*) = 1 from storage.objects where bucket_id = 'credentials'), 'staff can open license documents for review');
commit;

-- ---------------------------------------------------------------------------
-- Optional license, reviewed by an admin
-- ---------------------------------------------------------------------------
begin;
select test.login('00000000-0000-0000-0000-0000000002a1');
insert into public.credentials (id, technician_id, kind, title, license_type, issuing_authority, license_number, document_path)
values ('00000000-0000-0000-0000-0000000c2ed1', public.my_technician_id(), 'gov_license', 'Manicurist License',
        'Manicurist', 'California Board of Barbering and Cosmetology', 'M 12345', '00000000-0000-0000-0000-0000000002a1/license.pdf');
select test.throws($$ select public.admin_review_credential('00000000-0000-0000-0000-0000000c2ed1', true) $$,
                   'technicians cannot verify their own license', '42501');
commit;
begin;
select test.login('00000000-0000-0000-0000-0000000002a3');
select test.ok((select public.admin_technician_contact((select id from public.technician_profiles where user_id = '00000000-0000-0000-0000-0000000002a1')) = 'sofia@example.com'),
               'staff can see an applicant''s contact email');
select public.admin_review_credential('00000000-0000-0000-0000-0000000c2ed1', true, 'Matches state lookup');
commit;
select test.ok((select status = 'verified' from public.credentials where id = '00000000-0000-0000-0000-0000000c2ed1'),
               'an admin can mark a license verified');
select test.ok((select count(*) = 1 from public.verification_records where credential_id = '00000000-0000-0000-0000-0000000c2ed1' and result = 'passed')
               and (select count(*) = 1 from public.admin_audit_logs where action = 'credential.review'),
               'license reviews leave a verification record and an audit entry');
begin;
select test.login('00000000-0000-0000-0000-0000000002a2');
select test.ok((select public.admin_technician_contact((select id from public.technician_profiles where user_id = '00000000-0000-0000-0000-0000000002a1')) is null),
               'non-staff cannot look up an applicant''s email');
commit;

-- ---------------------------------------------------------------------------
-- Rejection and resubmission
-- ---------------------------------------------------------------------------
begin;
select test.login('00000000-0000-0000-0000-0000000002a3');
select public.admin_set_technician_status((select id from public.technician_profiles where user_id = '00000000-0000-0000-0000-0000000002a1'),
                                          'rejected', 'Please add a clearer photo of your work.');
commit;
begin;
select test.login('00000000-0000-0000-0000-0000000002a1');
select test.ok((select approval_status = 'rejected' and reason = 'Please add a clearer photo of your work.' from public.my_application_status()),
               'a rejected technician sees the reason');
select public.submit_technician_application();
select test.ok((select approval_status = 'submitted' from public.my_application_status()), 'a rejected application can be fixed and resubmitted');
commit;


-- Weekly hours are saved all-or-nothing.
begin;
select test.login('00000000-0000-0000-0000-0000000002a2');
select public.set_my_weekly_hours('[{"weekday":2,"start":"10:00","end":"14:00"},{"weekday":4,"start":"16:00","end":"20:00"}]');
select test.ok((select count(*) = 2 from public.availability_rules where technician_id = public.my_technician_id()), 'weekly hours save as a set');
select test.throws($$ select public.set_my_weekly_hours('[{"weekday":2,"start":"10:00","end":"14:00"},{"weekday":2,"start":"13:00","end":"15:00"}]') $$,
                   'a schedule with overlapping blocks is refused', '23P01');
select test.ok((select count(*) = 2 from public.availability_rules where technician_id = public.my_technician_id()),
               'a refused schedule leaves the old one untouched');
commit;

-- Public badges come from real checks only.
insert into public.student_verifications (user_id, college_id, email)
values ('00000000-0000-0000-0000-0000000002a1', (select id from public.colleges where slug = 'cal-poly-slo'), 'sofia@calpoly.edu');
update public.technician_profiles set approval_status = 'approved' where user_id = '00000000-0000-0000-0000-0000000002a1';
begin;
set local role anon;
select test.ok((select student_verified and not identity_verified from public.technician_stats
                 where technician_id = (select id from public.technician_profiles where slug = 'sofia-s-gel-x-nails')),
               'the public sees Student Verified, and no identity badge without an identity check');
select test.ok((select count(*) = 0 from public.student_verifications), 'the public cannot read verification emails');
commit;

\echo ''
\echo 'All technician application tests passed.'
