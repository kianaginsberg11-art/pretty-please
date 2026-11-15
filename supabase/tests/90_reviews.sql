-- Reviews (acceptance test F), anonymous display, client ratings, moderation.
\set ON_ERROR_STOP on
\set QUIET on

insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000009a1', 'lux9@example.com', '{"first_name":"Lux","last_name":"Lashes","roles":["technician"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000009c1', 'rae9@example.com', '{"first_name":"Rae","last_name":"Reviewer","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000009c2', 'sky9@example.com', '{"first_name":"Sky","last_name":"Shy","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000009ad', 'mod9@example.com', '{"first_name":"Moe","last_name":"Mod","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now());
insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000009ad', 'moderator');

begin;
select test.login('00000000-0000-0000-0000-0000000009a1');
select public.start_technician_draft('Lux Lashes');
commit;
update public.technician_profiles set approval_status = 'approved' where user_id = '00000000-0000-0000-0000-0000000009a1';
insert into public.services (id, technician_id, category_id, title, price_cents, duration_min)
select '00000000-0000-0000-0000-00000000090a', id, (select id from public.service_categories where slug = 'lashes'), 'Classic set', 6000, 90
  from public.technician_profiles where user_id = '00000000-0000-0000-0000-0000000009a1';

-- Two bookings straight into the past: one completed, one still confirmed.
insert into public.bookings (id, customer_id, technician_id, service_id, status, starts_at, ends_at, blocked_until, service_snapshot, policy_snapshot, subtotal_cents, total_cents, completed_at)
select v.id, v.cust, tp.id, '00000000-0000-0000-0000-00000000090a', v.st::public.booking_status, now() - v.ago, now() - v.ago + interval '90 minutes', now() - v.ago + interval '90 minutes',
       '{"title":"Classic set"}', '{"free_until_hours":24}', 6000, 6000, case when v.st = 'completed' then now() - v.ago + interval '90 minutes' end
  from public.technician_profiles tp,
       (values ('00000000-0000-0000-0000-0000000009b1'::uuid, '00000000-0000-0000-0000-0000000009c1'::uuid, 'completed', interval '2 days'),
               ('00000000-0000-0000-0000-0000000009b2'::uuid, '00000000-0000-0000-0000-0000000009c2'::uuid, 'confirmed', interval '3 days'),
               ('00000000-0000-0000-0000-0000000009b3'::uuid, '00000000-0000-0000-0000-0000000009c2'::uuid, 'completed', interval '40 days'),
               ('00000000-0000-0000-0000-0000000009b4'::uuid, '00000000-0000-0000-0000-0000000009c2'::uuid, 'completed', interval '5 days')) v(id, cust, st, ago)
 where tp.user_id = '00000000-0000-0000-0000-0000000009a1';

begin;
select test.login('00000000-0000-0000-0000-0000000009c2');
select test.throws($$ select public.submit_review('00000000-0000-0000-0000-0000000009b2', 5, 'Great', false, true) $$,
                   'a booking that isn''t completed cannot be reviewed', '55000');
select test.throws($$ select public.submit_review('00000000-0000-0000-0000-0000000009b3', 5, 'Great', false, true) $$,
                   'reviews close 30 days after the appointment', '55000');
select test.throws($$ select public.submit_review('00000000-0000-0000-0000-0000000009b1', 5, 'Not mine', false, true) $$,
                   'nobody can review someone else''s booking', 'P0002');
select test.throws($$ insert into public.reviews (booking_id, technician_id, customer_id, rating, confirmed_actual)
                      select id, technician_id, customer_id, 5, true from public.bookings where id = '00000000-0000-0000-0000-0000000009b4' $$,
                   'reviews cannot be written straight into the table', '42501');
select public.submit_review('00000000-0000-0000-0000-0000000009b4', 4, 'Lovely, a bit late starting.', true, true);
select test.logout();

select test.login('00000000-0000-0000-0000-0000000009c1');
select test.throws($$ select public.submit_review('00000000-0000-0000-0000-0000000009b1', 5, 'x', false, false) $$, 'the "real appointment" box must be ticked', '22023');
select public.submit_review('00000000-0000-0000-0000-0000000009b1', 5, 'Best lashes in SLO!', false, true);
select test.throws($$ select public.submit_review('00000000-0000-0000-0000-0000000009b1', 1, 'Changed my mind', false, true) $$,
                   'a second review for the same booking is refused', '23505');
select public.update_my_review((select id from public.reviews where booking_id = '00000000-0000-0000-0000-0000000009b1'), 5, 'Best lashes in SLO, truly!', false);
select test.ok((select edited_at is not null from public.reviews where booking_id = '00000000-0000-0000-0000-0000000009b1'), 'edits are marked as edited');
select test.logout();

set local role anon;
select test.ok((select author_display = 'Rae R.' from public.public_reviews where body like 'Best lashes%'), 'named reviews show first name and initial');
select test.ok((select author_display = 'Anonymous Verified Customer' from public.public_reviews where body like 'Lovely%'), 'anonymous reviews hide the author');
select test.ok((select review_count = 2 and avg_rating = 4.5 from public.technician_stats where technician_id = (select id from public.technician_profiles where user_id = '00000000-0000-0000-0000-0000000009a1')),
               'rating and count come from published reviews');
select test.ok((select count(*) = 0 from public.reviews), 'visitors cannot read who wrote reviews');
reset role;

-- Client ratings: private
select test.login('00000000-0000-0000-0000-0000000009a1');
select public.rate_customer('00000000-0000-0000-0000-0000000009b1', 5, 'On time and lovely');
select test.throws($$ select public.rate_customer('00000000-0000-0000-0000-0000000009b1', 4, 'again') $$, 'one rating per booking', '23505');
select test.throws($$ select public.rate_customer('00000000-0000-0000-0000-0000000009b2', 4, 'too soon') $$, 'ratings wait until after the appointment', '55000');
select test.ok(public.my_customer_rating_exists('00000000-0000-0000-0000-0000000009b1'), 'the technician knows they already rated');
select test.ok((select count(*) = 0 from public.customer_ratings), 'technicians cannot read ratings back');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000009c1');
select test.ok((select count(*) = 0 from public.customer_ratings), 'clients never see their ratings');
select test.logout();

-- Moderation
select test.login('00000000-0000-0000-0000-0000000009c1');
select test.throws($$ select * from public.admin_reviews() $$, 'members cannot open the moderation list', '42501');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000009ad');
select test.ok((select count(*) = 1 from public.customer_ratings), 'staff can read client ratings');
select test.throws($$ select public.admin_set_review_status((select id from public.admin_reviews() where body like 'Lovely%'), 'hidden', '') $$,
                   'hiding needs a reason', '22023');
select public.admin_set_review_status((select id from public.admin_reviews() where body like 'Lovely%'), 'hidden', 'Mentions another business');
select test.logout();
select test.ok((select count(*) = 1 from public.admin_audit_logs where action = 'review.set_status'), 'moderation is audited');
set local role anon;
select test.ok((select count(*) = 0 from public.public_reviews where body like 'Lovely%'), 'hidden reviews leave the profile');
select test.ok((select review_count = 1 and avg_rating = 5 from public.technician_stats where technician_id = (select id from public.technician_profiles where user_id = '00000000-0000-0000-0000-0000000009a1')),
               'and stop counting toward the rating');
reset role;
rollback;

\echo 'All review tests passed.'
