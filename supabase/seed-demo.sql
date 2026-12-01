-- Pretty Please · demo data for development and previews ONLY. Never run in production.
--
--   psql "$DATABASE_URL" -f supabase/seed-demo.sql
--
-- Every demo account is flagged users.is_demo, so admin metrics and overview totals
-- leave it out, and its analytics events are marked synthetic. Demo people can log in
-- with password  demo-password-123  (emails end in @demo.prettyplease.test).
-- Re-running is safe: existing demo accounts are left alone.

create extension if not exists pgcrypto with schema extensions;

do $$
declare
  v_cal uuid := (select id from public.colleges where slug = 'cal-poly-slo');
  t record;
  v_uid uuid;
  v_tid uuid;
  v_sid uuid;
  v_client1 uuid := '00000000-0000-4000-8000-00000000d0c1';
  v_client2 uuid := '00000000-0000-4000-8000-00000000d0c2';
  i integer;
begin
  if v_cal is null then
    raise exception 'Run supabase/seed.sql first';
  end if;

  -- Two demo clients.
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
  values (v_client1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'maya@demo.prettyplease.test',
          extensions.crypt('demo-password-123', extensions.gen_salt('bf')), now(),
          '{"first_name":"Maya","last_name":"Demo","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now(), now()),
         (v_client2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'jules@demo.prettyplease.test',
          extensions.crypt('demo-password-123', extensions.gen_salt('bf')), now(),
          '{"first_name":"Jules","last_name":"Demo","roles":["customer"],"adult_confirmed":true,"terms_accepted":true}', now(), now())
  on conflict (id) do nothing;
  update public.users set is_demo = true, college_id = v_cal, onboarding_done_at = coalesce(onboarding_done_at, now())
   where id in (v_client1, v_client2);

  for t in select * from (values
      (1, 'sofia', 'Sofia Gel Studio', 'Gel-X Nail Specialist', 'nails', 'Gel-X full set', 5500, 90, 'Builder gel, chrome and hand-painted art. Third-year Cal Poly student.', 35.30, -120.66),
      (2, 'bree',  'Bree Lash Lab',    'Classic & hybrid lashes', 'lashes', 'Classic lash set', 7000, 120, 'Licensed lash artist; soft, natural sets that last.', 35.28, -120.66),
      (3, 'dani',  'Dani Does Brows',  'Brow lamination & tint', 'brows', 'Brow lamination', 4500, 60, 'Fluffy, brushed-up brows that last six weeks.', 35.29, -120.67),
      (4, 'marisol', 'Marisol Makeup', 'Formal & grad makeup', 'makeup', 'Full glam', 6500, 75, 'Grad photos, formals and events. Mobile around SLO.', 35.27, -120.65)
    ) as v(n, handle, name, headline, cat, svc, price, mins, bio, lat, lng)
  loop
    v_uid := ('00000000-0000-4000-8000-00000000d0a' || t.n)::uuid;
    if exists (select 1 from public.users where id = v_uid) then
      continue;
    end if;
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
    values (v_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', t.handle || '@demo.prettyplease.test',
            extensions.crypt('demo-password-123', extensions.gen_salt('bf')), now(),
            jsonb_build_object('first_name', initcap(t.handle), 'last_name', 'Demo', 'roles', jsonb_build_array('technician'),
                               'adult_confirmed', true, 'terms_accepted', true), now(), now());
    update public.users set is_demo = true, college_id = v_cal, active_role = 'technician', onboarding_done_at = now() where id = v_uid;
    insert into public.user_roles (user_id, role) values (v_uid, 'technician') on conflict do nothing;

    insert into public.technician_profiles (user_id, display_name, headline, bio, college_id)
    values (v_uid, t.name, t.headline, t.bio, v_cal) returning id into v_tid;
    insert into public.services (technician_id, category_id, title, description, price_cents, duration_min, buffer_min)
    values (v_tid, (select id from public.service_categories where slug = t.cat), t.svc, 'Demo service for previews.', t.price, t.mins, 15)
    returning id into v_sid;
    insert into public.service_addons (service_id, name, price_cents, duration_min) values (v_sid, 'Add-on', 1000, 15);
    insert into public.service_locations (technician_id, kind, public_label, public_lat, public_lng, college_id)
    values (v_tid, case when t.n = 4 then 'mobile' else 'home_studio' end::public.location_kind, 'Near Cal Poly', t.lat, t.lng, v_cal);
    insert into public.availability_rules (technician_id, weekday, start_time, end_time)
    select v_tid, d, '10:00', '18:00' from generate_series(1, 6) d;
    insert into public.technician_payment_methods (technician_id, kind, handle) values (v_tid, 'venmo', '@' || t.handle || '-demo');
    update public.technician_profiles set approval_status = 'approved' where id = v_tid;

    -- A couple of finished appointments with reviews, so profiles show ratings.
    for i in 1..2 loop
      insert into public.bookings (customer_id, technician_id, service_id, status, starts_at, ends_at, blocked_until,
                                   service_snapshot, policy_snapshot, subtotal_cents, total_cents, completed_at)
      values (case when i = 1 then v_client1 else v_client2 end, v_tid, v_sid, 'completed',
              date_trunc('hour', now()) - make_interval(days => 7 * i + t.n), date_trunc('hour', now()) - make_interval(days => 7 * i + t.n) + make_interval(mins => t.mins),
              date_trunc('hour', now()) - make_interval(days => 7 * i + t.n) + make_interval(mins => t.mins + 15),
              jsonb_build_object('title', t.svc, 'price_cents', t.price, 'price_type', 'fixed', 'duration_min', t.mins,
                                 'technician_name', t.name, 'location_label', 'Near Cal Poly', 'timezone', 'America/Los_Angeles'),
              '{"name":"Standard (24 hours)","free_until_hours":24}', t.price, t.price, now() - make_interval(days => 7 * i + t.n));
      insert into public.reviews (booking_id, technician_id, customer_id, rating, body, display_mode, confirmed_actual)
      select id, v_tid, customer_id, case when i = 1 then 5 else 4 + (t.n % 2) end,
             case when i = 1 then 'Demo review: loved it, would book again.' else 'Demo review: friendly and on time.' end,
             case when i = 1 then 'name_initial' else 'anonymous' end::public.review_display, true
        from public.bookings where technician_id = v_tid and customer_id = case when i = 1 then v_client1 else v_client2 end
       order by created_at desc limit 1;
    end loop;
  end loop;
end $$;

-- Supabase Auth can't read NULL token columns, so logging in as a demo account would
-- fail with "Database error querying schema". Fill them with empty strings, as Auth does
-- for people who sign up normally. Only touches columns this Auth version has.
do $$
declare
  c text;
begin
  for c in
    select column_name from information_schema.columns
     where table_schema = 'auth' and table_name = 'users'
       and column_name in ('confirmation_token', 'recovery_token', 'email_change_token_new', 'email_change_token_current',
                           'email_change', 'phone_change', 'phone_change_token', 'reauthentication_token')
  loop
    execute format('update auth.users set %1$I = coalesce(%1$I, %2$L) where email like %3$L', c, '', '%@demo.prettyplease.test');
  end loop;
end
$$;
