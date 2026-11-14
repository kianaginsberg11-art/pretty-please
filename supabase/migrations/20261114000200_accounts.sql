-- Pretty Please · 0200 · accounts, roles, communities, profiles

create table public.colleges (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  short_name    text,
  slug          text not null unique check (slug ~ '^[a-z0-9-]+$'),
  city          text not null,
  state         text not null,
  lat           double precision,
  lng           double precision,
  email_domains text[] not null default '{}',
  is_active     boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create trigger colleges_updated_at before update on public.colleges
  for each row execute function public.set_updated_at();

-- One row per auth user. "Other / Not affiliated" = college_id is null.
create table public.users (
  id                 uuid primary key references auth.users (id) on delete cascade,
  first_name         text not null default '' check (char_length(first_name) <= 60),
  last_name          text not null default '' check (char_length(last_name) <= 60),
  email              text not null,
  email_verified_at  timestamptz,
  adult_confirmed_at timestamptz,
  terms_accepted_at  timestamptz,
  college_id         uuid references public.colleges (id),
  active_role        public.active_role not null default 'customer',
  avatar_path        text,
  onboarding_done_at timestamptz,
  deleted_at         timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create unique index users_email_key on public.users (lower(email));
create index users_college_idx on public.users (college_id);
create trigger users_updated_at before update on public.users
  for each row execute function public.set_updated_at();

create table public.user_roles (
  user_id    uuid not null references public.users (id) on delete cascade,
  role       public.app_role not null,
  granted_at timestamptz not null default now(),
  granted_by uuid references public.users (id),
  primary key (user_id, role)
);

create table public.customer_profiles (
  user_id                uuid primary key references public.users (id) on delete cascade,
  display_name           text check (char_length(display_name) <= 60),
  preferred_category_ids uuid[] not null default '{}',
  search_city            text,
  search_lat             double precision,
  search_lng             double precision,
  notify_reminders       boolean not null default true,
  notify_promos          boolean not null default false,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);
create trigger customer_profiles_updated_at before update on public.customer_profiles
  for each row execute function public.set_updated_at();

-- Platform-level cancellation policies; technicians pick one (24/48/72 h).
create table public.cancellation_policies (
  id               uuid primary key default gen_random_uuid(),
  name             text not null,
  free_until_hours integer not null check (free_until_hours in (24, 48, 72)),
  description      text not null,
  is_default       boolean not null default false,
  created_at       timestamptz not null default now()
);
create unique index cancellation_policies_one_default on public.cancellation_policies (is_default) where is_default;

-- One technician profile per user. This is also what stops a second profile
-- from re-starting the free trial.
create table public.technician_profiles (
  id                     uuid primary key default gen_random_uuid(),
  user_id                uuid not null unique references public.users (id) on delete cascade,
  display_name           text not null check (char_length(display_name) between 1 and 60),
  business_name          text check (char_length(business_name) <= 80),
  slug                   text unique check (slug ~ '^[a-z0-9-]{3,60}$'),
  bio                    text check (char_length(bio) <= 2000),
  experience             text check (char_length(experience) <= 1000),
  years_experience       integer check (years_experience between 0 and 80),
  grad_year              integer check (grad_year between 1950 and 2100),
  major                  text,
  academic_year          text,
  college_id             uuid references public.colleges (id),
  approval_status        public.approval_status not null default 'draft',
  submitted_at           timestamptz,
  approved_at            timestamptz,
  booking_mode           public.booking_mode not null default 'request',
  show_completed_count   boolean not null default false,
  min_notice_minutes     integer not null default 120 check (min_notice_minutes between 0 and 10080),
  max_advance_days       integer not null default 60 check (max_advance_days between 1 and 365),
  buffer_minutes         integer not null default 0 check (buffer_minutes between 0 and 240),
  request_ttl_hours      integer not null default 24 check (request_ttl_hours between 1 and 168),
  payment_ttl_hours      integer not null default 12 check (payment_ttl_hours between 1 and 72),
  timezone               text not null default 'America/Los_Angeles',
  cancellation_policy_id uuid references public.cancellation_policies (id),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);
create index technician_profiles_status_idx on public.technician_profiles (approval_status, college_id);
create index technician_profiles_name_trgm on public.technician_profiles
  using gin (display_name extensions.gin_trgm_ops);
create trigger technician_profiles_updated_at before update on public.technician_profiles
  for each row execute function public.set_updated_at();

create table public.student_verifications (
  user_id     uuid not null references public.users (id) on delete cascade,
  college_id  uuid not null references public.colleges (id),
  email       text not null,
  verified_at timestamptz not null default now(),
  primary key (user_id, college_id)
);
