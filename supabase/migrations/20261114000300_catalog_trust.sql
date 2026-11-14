-- Pretty Please · 0300 · categories, services, portfolio, locations, credentials, trust & safety

create table public.service_categories (
  id           uuid primary key default gen_random_uuid(),
  name         text not null unique,
  slug         text not null unique check (slug ~ '^[a-z0-9-]+$'),
  icon         text not null,
  sort_order   integer not null default 0,
  -- Informational only. No category requires a license to list or book.
  is_regulated boolean not null default false,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now()
);

create table public.services (
  id             uuid primary key default gen_random_uuid(),
  technician_id  uuid not null references public.technician_profiles (id) on delete cascade,
  category_id    uuid not null references public.service_categories (id),
  title          text not null check (char_length(title) between 1 and 80),
  description    text check (char_length(description) <= 1500),
  price_cents    integer not null check (price_cents >= 0),
  price_type     public.price_type not null default 'fixed',
  duration_min   integer not null check (duration_min between 5 and 720),
  buffer_min     integer not null default 0 check (buffer_min between 0 and 240),
  deposit_cents  integer not null default 0 check (deposit_cents >= 0),
  prep_notes     text check (char_length(prep_notes) <= 1000),
  is_active      boolean not null default true,
  archived_at    timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index services_technician_idx on public.services (technician_id, is_active);
create index services_category_idx on public.services (category_id) where is_active;
create index services_title_trgm on public.services using gin (title extensions.gin_trgm_ops);
create trigger services_updated_at before update on public.services
  for each row execute function public.set_updated_at();

create table public.service_addons (
  id           uuid primary key default gen_random_uuid(),
  service_id   uuid not null references public.services (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 60),
  price_cents  integer not null check (price_cents >= 0),
  duration_min integer not null default 0 check (duration_min between 0 and 240),
  is_active    boolean not null default true,
  created_at   timestamptz not null default now()
);
create index service_addons_service_idx on public.service_addons (service_id);

create table public.portfolio_items (
  id                     uuid primary key default gen_random_uuid(),
  technician_id          uuid not null references public.technician_profiles (id) on delete cascade,
  category_id            uuid references public.service_categories (id),
  service_id             uuid references public.services (id) on delete set null,
  title                  text check (char_length(title) <= 80),
  description            text check (char_length(description) <= 500),
  -- Shown as "Price for this set" — historical, not a quote.
  historical_price_cents integer check (historical_price_cents >= 0),
  moderation_status      public.moderation_status not null default 'approved',
  created_at             timestamptz not null default now()
);
create index portfolio_items_technician_idx on public.portfolio_items (technician_id, created_at desc);

create table public.portfolio_images (
  id                uuid primary key default gen_random_uuid(),
  portfolio_item_id uuid not null references public.portfolio_items (id) on delete cascade,
  storage_path      text not null,
  width             integer,
  height            integer,
  sort_order        integer not null default 0
);
create index portfolio_images_item_idx on public.portfolio_images (portfolio_item_id, sort_order);

create table public.social_links (
  id            uuid primary key default gen_random_uuid(),
  technician_id uuid not null references public.technician_profiles (id) on delete cascade,
  kind          public.social_kind not null,
  url           text not null check (url ~* '^https://'),
  unique (technician_id, kind, url)
);

-- Public, approximate service areas. Coordinates are rounded on write.
create table public.service_locations (
  id            uuid primary key default gen_random_uuid(),
  technician_id uuid not null references public.technician_profiles (id) on delete cascade,
  kind          public.location_kind not null,
  public_label  text not null check (char_length(public_label) between 1 and 80),
  public_lat    double precision,
  public_lng    double precision,
  college_id    uuid references public.colleges (id),
  is_active     boolean not null default true,
  created_at    timestamptz not null default now()
);
create index service_locations_technician_idx on public.service_locations (technician_id);

create or replace function public.round_public_coordinates()
returns trigger
language plpgsql
as $$
begin
  -- ~0.01 degree ≈ 0.7 mile: enough for distance sorting, never a doorstep.
  new.public_lat := round(new.public_lat::numeric, 2)::double precision;
  new.public_lng := round(new.public_lng::numeric, 2)::double precision;
  return new;
end;
$$;
create trigger service_locations_round before insert or update on public.service_locations
  for each row execute function public.round_public_coordinates();

-- Exact addresses live apart from public data and are revealed by policy only.
create table public.private_addresses (
  location_id uuid primary key references public.service_locations (id) on delete cascade,
  line1       text not null,
  line2       text,
  city        text not null,
  postal_code text not null,
  lat         double precision,
  lng         double precision,
  access_notes text check (char_length(access_notes) <= 500)
);

-- Trust & safety ----------------------------------------------------------------

create table public.credentials (
  id                uuid primary key default gen_random_uuid(),
  technician_id     uuid not null references public.technician_profiles (id) on delete cascade,
  kind              public.credential_kind not null,
  title             text not null check (char_length(title) between 1 and 120),
  license_type      text,
  issuing_authority text,
  license_number    text,
  expires_on        date,
  scope             text,
  document_path     text,
  status            public.credential_status not null default 'self_reported',
  is_public         boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index credentials_technician_idx on public.credentials (technician_id);
create trigger credentials_updated_at before update on public.credentials
  for each row execute function public.set_updated_at();

-- Badges derive from these rows, never from profile flags.
create table public.verification_records (
  id            uuid primary key default gen_random_uuid(),
  technician_id uuid references public.technician_profiles (id) on delete cascade,
  user_id       uuid not null references public.users (id) on delete cascade,
  kind          public.verification_kind not null,
  result        public.verification_result not null,
  credential_id uuid references public.credentials (id) on delete set null,
  reviewer_id   uuid references public.users (id),
  provider_ref  text,
  notes         text,
  decided_at    timestamptz not null default now()
);
create index verification_records_user_idx on public.verification_records (user_id, kind);

create table public.technician_status_events (
  id            uuid primary key default gen_random_uuid(),
  technician_id uuid not null references public.technician_profiles (id) on delete cascade,
  from_status   public.approval_status,
  to_status     public.approval_status not null,
  actor_id      uuid references public.users (id),
  reason        text,
  created_at    timestamptz not null default now()
);
create index technician_status_events_idx on public.technician_status_events (technician_id, created_at desc);

create table public.reports (
  id           uuid primary key default gen_random_uuid(),
  reporter_id  uuid not null references public.users (id),
  subject_type public.report_subject not null,
  subject_id   uuid not null,
  category     public.report_category not null,
  details      text check (char_length(details) <= 2000),
  status       public.report_status not null default 'open',
  resolution   text,
  resolved_by  uuid references public.users (id),
  resolved_at  timestamptz,
  created_at   timestamptz not null default now()
);
create index reports_status_idx on public.reports (status, created_at desc);
create index reports_subject_idx on public.reports (subject_type, subject_id);

-- Insert-only record of sensitive admin actions.
create table public.admin_audit_logs (
  id          uuid primary key default gen_random_uuid(),
  admin_id    uuid references public.users (id),
  action      text not null,
  target_type text not null,
  target_id   uuid,
  before      jsonb,
  after       jsonb,
  created_at  timestamptz not null default now()
);
create index admin_audit_logs_created_idx on public.admin_audit_logs (created_at desc);
