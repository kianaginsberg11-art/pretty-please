-- Discovery: search only shows approved technicians in good standing; favorites.
\set ON_ERROR_STOP on
\set QUIET on

insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000005a1', 'ava@example.com',  '{"first_name":"Ava","last_name":"Gel","roles":["technician"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000005a2', 'bree@example.com', '{"first_name":"Bree","last_name":"Lash","roles":["technician"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000005a3', 'cami@example.com', '{"first_name":"Cami","last_name":"Draft","roles":["technician"],"adult_confirmed":true,"terms_accepted":true}', now()),
  ('00000000-0000-0000-0000-0000000005c1', 'kim@example.com',  '{"first_name":"Kim","last_name":"Client","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now());

do $$
declare
  v_cal uuid := (select id from public.colleges where slug = 'cal-poly-slo');
  v_nails uuid := (select id from public.service_categories where slug = 'nails');
  v_lashes uuid := (select id from public.service_categories where slug = 'lashes');
  r record;
begin
  for r in select * from (values
      ('00000000-0000-0000-0000-0000000005a1'::uuid, 'Ava Gel Studio', 'Gel-X Nail Specialist', v_nails, 'Gel-X full set', 4500, 35.30, -120.66),
      ('00000000-0000-0000-0000-0000000005a2'::uuid, 'Bree Lashes',    'Lash artist',           v_lashes, 'Classic lash set', 6000, 35.28, -120.66),
      ('00000000-0000-0000-0000-0000000005a3'::uuid, 'Cami Nails',     'Nail art',              v_nails, 'Nail art add', 3000, 35.30, -120.66)
    ) as t(uid, name, headline, cat, svc, price, lat, lng)
  loop
    perform test.login(r.uid);
    perform public.start_technician_draft(r.name);
    perform test.logout();
    update public.technician_profiles set headline = r.headline, college_id = v_cal where user_id = r.uid;
    insert into public.services (technician_id, category_id, title, price_cents, duration_min)
    select id, r.cat, r.svc, r.price, 60 from public.technician_profiles where user_id = r.uid;
    insert into public.service_locations (technician_id, kind, public_label, public_lat, public_lng, college_id)
    select id, 'home_studio', 'Near campus', r.lat, r.lng, v_cal from public.technician_profiles where user_id = r.uid;
  end loop;
  update public.technician_profiles set approval_status = 'approved'
   where user_id in ('00000000-0000-0000-0000-0000000005a1', '00000000-0000-0000-0000-0000000005a2');
end $$;

create temp table d as
select (select id from public.technician_profiles where user_id = '00000000-0000-0000-0000-0000000005a1') as ava,
       (select id from public.technician_profiles where user_id = '00000000-0000-0000-0000-0000000005a2') as bree,
       (select id from public.technician_profiles where user_id = '00000000-0000-0000-0000-0000000005a3') as cami,
       (select id from public.colleges where slug = 'cal-poly-slo') as cal;
grant select on d to anon, authenticated;

-- ---------------------------------------------------------------------------
begin;
set local role anon;
select test.ok((select count(*) = 2 from public.search_technicians() where id in ((select ava from d), (select bree from d), (select cami from d))),
               'logged-out visitors see approved technicians only (the draft is hidden)');
select test.ok((select count(*) = 1 from public.search_technicians('gel') where id = (select ava from d)), 'search matches a headline or service title');
select test.ok((select count(*) = 0 from public.search_technicians('gel') where id = (select bree from d)), 'search leaves out non-matches');
select test.ok((select matched_service = 'Classic lash set' from public.search_technicians('lash') where id = (select bree from d)),
               'results say which service matched');
select test.ok((select count(*) = 1 from public.search_technicians('', 'lashes') where id in ((select ava from d), (select bree from d))),
               'the category filter works');
select test.ok((select count(*) = 0 from public.search_technicians('100%')), 'a percent sign is matched literally');
select test.ok((select avg_rating is null and review_count = 0 from public.search_technicians() where id = (select ava from d)),
               'a technician without reviews has no rating, not zero');
select test.ok((select bool_and(from_price_cents <= 5000) from public.search_technicians(p_max_price_cents => 5000)), 'max price filter works');
select test.ok((select array_agg(id order by ord) = array[(select ava from d), (select bree from d)]
                  from (select id, row_number() over () as ord from public.search_technicians(p_sort => 'price_low')
                         where id in ((select ava from d), (select bree from d))) x),
               'price low to high sorts by starting price');
select test.ok((select distance_miles is not null from public.search_technicians(p_near_college => (select cal from d)) where id = (select bree from d)),
               'distance from campus is computed');
select test.ok((select count(*) = 1 from public.search_technicians(p_near_college => (select cal from d), p_radius_miles => 1)
                 where id in ((select ava from d), (select bree from d))),
               'radius filter drops technicians farther away');
select test.throws($$ select * from public.search_technicians(p_sort => 'cheapest') $$, 'an unknown sort is refused', '22023');
select test.ok((select listings >= 1 from public.category_listing_counts() where slug = 'lashes'), 'category counts include live listings');
select test.ok((select listings = 0 from public.category_listing_counts() where slug = 'brows'), 'empty categories count zero');
rollback;

-- Suspended technicians disappear from search ---------------------------------------
begin;
update public.users set suspended_at = now(), suspended_reason = 'Testing suspension' where id = '00000000-0000-0000-0000-0000000005a2';
set local role anon;
select test.ok((select count(*) = 0 from public.search_technicians() where id = (select bree from d)), 'suspended technicians drop out of search');
rollback;

-- Favorites -------------------------------------------------------------------------
begin;
select test.login('00000000-0000-0000-0000-0000000005c1');
insert into public.favorites (user_id, technician_id) values (auth.uid(), (select ava from d));
select test.ok((select count(*) = 1 from public.my_saved_technicians() where id = (select ava from d)), 'saved technicians list shows the favorite');
select test.throws($$ insert into public.favorites (user_id, technician_id) values (auth.uid(), (select cami from d)) $$,
                   'a draft profile cannot be saved', 'P0002');
select test.throws($$ insert into public.favorites (user_id, technician_id) values ('00000000-0000-0000-0000-0000000005a1', (select bree from d)) $$,
                   'nobody can save on someone else''s behalf', '42501');
select test.logout();
select test.login('00000000-0000-0000-0000-0000000005a1');
select test.ok((select count(*) = 0 from public.favorites where user_id = '00000000-0000-0000-0000-0000000005c1'), 'favorites are private');
select test.throws($$ insert into public.favorites (user_id, technician_id) values (auth.uid(), (select ava from d)) $$,
                   'technicians cannot save their own profile', '22023');
rollback;

\echo 'All discovery tests passed.'
