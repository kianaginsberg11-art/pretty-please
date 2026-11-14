-- Pretty Please · 0100 · extensions, enum types, shared helpers
-- Distance search uses plain lat/lng with a haversine function (no PostGIS needed
-- at single-campus scale; swap to PostGIS later if radius queries get slow).

create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- Roles and lifecycle ---------------------------------------------------------
create type public.app_role as enum ('customer', 'technician', 'admin', 'moderator');
create type public.active_role as enum ('customer', 'technician');
create type public.approval_status as enum ('draft', 'submitted', 'under_review', 'approved', 'rejected', 'suspended');

-- Catalog ---------------------------------------------------------------------
create type public.price_type as enum ('fixed', 'starting_at', 'consult');
create type public.booking_mode as enum ('request', 'instant');
create type public.location_kind as enum ('establishment', 'mobile', 'home_studio', 'other');
create type public.social_kind as enum ('instagram', 'tiktok', 'website', 'other');
create type public.moderation_status as enum ('pending', 'approved', 'rejected');

-- Trust -----------------------------------------------------------------------
create type public.credential_kind as enum ('gov_license', 'training_cert', 'other');
-- Licenses are optional (owner decision, Nov 2026): new credentials start as
-- self_reported and only an admin can mark them verified.
create type public.credential_status as enum ('self_reported', 'verified', 'rejected', 'expired');
create type public.verification_kind as enum ('identity', 'license', 'student');
create type public.verification_result as enum ('passed', 'failed');
create type public.report_subject as enum ('user', 'technician', 'review', 'message', 'conversation', 'booking', 'portfolio_item');
create type public.report_category as enum (
  'technician_no_show', 'customer_no_show', 'wrong_service_or_price', 'safety',
  'unsatisfactory_service', 'payment', 'inappropriate', 'spam', 'other'
);
create type public.report_status as enum ('open', 'investigating', 'resolved', 'dismissed');

-- Booking ---------------------------------------------------------------------
create type public.booking_status as enum (
  'pending', 'accepted_awaiting_payment', 'confirmed', 'declined', 'expired',
  'cancellation_requested', 'cancelled', 'completed', 'no_show', 'disputed'
);
create type public.booking_actor as enum ('customer', 'technician', 'system', 'admin');
create type public.payment_mode as enum ('off_platform', 'stripe');
create type public.availability_exception_kind as enum ('blocked', 'extra_hours');

-- Reviews ---------------------------------------------------------------------
create type public.review_display as enum ('name_initial', 'anonymous');
create type public.review_status as enum ('published', 'hidden', 'removed');

-- Money -----------------------------------------------------------------------
create type public.payment_kind as enum ('deposit', 'full', 'refund');
create type public.payment_status as enum ('pending', 'succeeded', 'failed', 'refunded', 'cancelled');
create type public.subscription_status as enum ('trialing', 'active', 'past_due', 'grace', 'cancelled', 'expired');

-- Helpers ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Great-circle distance in miles.
create or replace function public.distance_miles(lat1 double precision, lng1 double precision,
                                                 lat2 double precision, lng2 double precision)
returns double precision
language sql
immutable
parallel safe
as $$
  select 3958.8 * 2 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  ));
$$;
