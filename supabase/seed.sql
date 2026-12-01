-- Pretty Please · reference data (safe for every environment)
-- Demo technicians/bookings are NOT seeded here; see supabase/seed-demo.sql
-- (development only, every row flagged synthetic).

insert into public.colleges (name, short_name, slug, city, state, lat, lng, email_domains, is_active)
values ('California Polytechnic State University, San Luis Obispo', 'Cal Poly SLO', 'cal-poly-slo',
        'San Luis Obispo', 'CA', 35.3050, -120.6625, '{calpoly.edu}', true),
       ('Cuesta College', 'Cuesta', 'cuesta',
        'San Luis Obispo', 'CA', 35.3297, -120.7410, '{cuesta.edu,my.cuesta.edu}', true),
       ('San Luis Obispo Beauty College', 'SLO Beauty College', 'slo-beauty-college',
        'San Luis Obispo', 'CA', 35.2706, -120.6628, '{}', true)
on conflict (slug) do nothing;

insert into public.service_categories (name, slug, icon, sort_order) values
  ('Nails',    'nails',    'sparkles', 10),
  ('Hair',     'hair',     'scissors', 20),
  ('Lashes',   'lashes',   'eye',      30),
  ('Brows',    'brows',    'brush',    40),
  ('Makeup',   'makeup',   'palette',  50),
  ('Skincare', 'skincare', 'droplet',  60)
on conflict (slug) do nothing;

insert into public.cancellation_policies (name, free_until_hours, description, is_default) values
  ('Standard (24 hours)', 24, 'Free cancellation until 24 hours before the appointment.', true),
  ('Moderate (48 hours)', 48, 'Free cancellation until 48 hours before the appointment.', false),
  ('Strict (72 hours)',   72, 'Free cancellation until 72 hours before the appointment.', false)
on conflict do nothing;

insert into public.platform_settings (key, value, is_public, description) values
  ('subscription_enforced',    'false',      true,  'When false, technicians can take bookings without a paid subscription.'),
  ('subscription_price_cents', '500',        true,  'Monthly technician subscription price in cents ($5).'),
  ('trial_length_months',      '1',          true,  'Free trial length, starting at profile approval.'),
  ('trial_reminder_days',      '[7, 3, 1]',  false, 'Days before trial end to send reminders.'),
  ('request_ttl_hours',        '24',         false, 'Default hours before a pending request expires.'),
  ('payment_ttl_hours',        '12',         false, 'Default hours an accepted booking holds its slot awaiting payment.'),
  ('min_notice_minutes',       '120',        false, 'Default minimum notice for new bookings.'),
  ('pilot_off_platform_payments', 'true',    true,  'Phase 1 pilot: customers pay technicians directly.'),
  ('licenses_required',        'false',      true,  'Owner decision Nov 2026: licenses are optional profile details.')
on conflict (key) do nothing;
