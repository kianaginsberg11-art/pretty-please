-- Pretty Please · 0500 · messaging, reviews, favorites, notifications, money, settings, analytics

-- Messaging ---------------------------------------------------------------------
create table public.conversations (
  id              uuid primary key default gen_random_uuid(),
  customer_id     uuid not null references public.users (id),
  technician_id   uuid not null references public.technician_profiles (id),
  booking_id      uuid references public.bookings (id) on delete set null,
  last_message_at timestamptz,
  created_at      timestamptz not null default now(),
  unique (customer_id, technician_id)
);
create index conversations_technician_idx on public.conversations (technician_id, last_message_at desc);
create index conversations_customer_idx on public.conversations (customer_id, last_message_at desc);

create table public.conversation_reads (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id         uuid not null references public.users (id) on delete cascade,
  last_read_at    timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table public.messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id       uuid not null references public.users (id),
  body            text not null check (char_length(body) between 1 and 4000),
  hidden_at       timestamptz,
  created_at      timestamptz not null default now()
);
create index messages_conversation_idx on public.messages (conversation_id, created_at);
create index messages_sender_recent_idx on public.messages (sender_id, created_at desc);

create table public.user_blocks (
  blocker_id uuid not null references public.users (id) on delete cascade,
  blocked_id uuid not null references public.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

-- Reviews -------------------------------------------------------------------------
create table public.reviews (
  id               uuid primary key default gen_random_uuid(),
  booking_id       uuid not null unique references public.bookings (id),  -- acceptance test F: one per booking
  technician_id    uuid not null references public.technician_profiles (id),
  customer_id      uuid not null references public.users (id),
  rating           smallint not null check (rating between 1 and 5),
  body             text check (char_length(body) <= 2000),
  display_mode     public.review_display not null default 'name_initial',
  confirmed_actual boolean not null check (confirmed_actual),
  status           public.review_status not null default 'published',
  edited_at        timestamptz,
  created_at       timestamptz not null default now()
);
create index reviews_technician_idx on public.reviews (technician_id, created_at desc) where status = 'published';

create table public.review_photos (
  id           uuid primary key default gen_random_uuid(),
  review_id    uuid not null references public.reviews (id) on delete cascade,
  storage_path text not null,
  sort_order   integer not null default 0
);

-- Technician feedback on customers. Private: admins and moderators only.
create table public.customer_ratings (
  id            uuid primary key default gen_random_uuid(),
  booking_id    uuid not null unique references public.bookings (id),
  technician_id uuid not null references public.technician_profiles (id),
  customer_id   uuid not null references public.users (id),
  rating        smallint not null check (rating between 1 and 5),
  note          text check (char_length(note) <= 500),
  created_at    timestamptz not null default now()
);

-- Engagement -----------------------------------------------------------------------
create table public.favorites (
  user_id       uuid not null references public.users (id) on delete cascade,
  technician_id uuid not null references public.technician_profiles (id) on delete cascade,
  created_at    timestamptz not null default now(),
  primary key (user_id, technician_id)
);

create table public.follows (
  follower_id   uuid not null references public.users (id) on delete cascade,
  technician_id uuid not null references public.technician_profiles (id) on delete cascade,
  created_at    timestamptz not null default now(),
  primary key (follower_id, technician_id)
);

create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.users (id) on delete cascade,
  type       text not null,
  payload    jsonb not null default '{}',
  read_at    timestamptz,
  emailed_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

-- Money (Phase 2 — tables exist now, stay empty until Stripe is connected) ----------
create table public.payments (
  id                       uuid primary key default gen_random_uuid(),
  booking_id               uuid not null references public.bookings (id),
  stripe_payment_intent_id text unique,
  stripe_refund_id         text unique,
  kind                     public.payment_kind not null,
  amount_cents             integer not null check (amount_cents >= 0),
  status                   public.payment_status not null default 'pending',
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);
create index payments_booking_idx on public.payments (booking_id);
create trigger payments_updated_at before update on public.payments
  for each row execute function public.set_updated_at();

create table public.subscriptions (
  technician_id          uuid primary key references public.technician_profiles (id) on delete cascade,
  user_id                uuid not null unique references public.users (id) on delete cascade,
  status                 public.subscription_status not null default 'trialing',
  trial_started_at       timestamptz,
  trial_ends_at          timestamptz,
  stripe_customer_id     text unique,
  stripe_subscription_id text unique,
  current_period_end     timestamptz,
  cancel_at_period_end   boolean not null default false,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);
create trigger subscriptions_updated_at before update on public.subscriptions
  for each row execute function public.set_updated_at();

-- Set once per person, never cleared: a trial is a one-time benefit even if the
-- technician profile is deleted and recreated.
create table public.trial_grants (
  user_id    uuid primary key references public.users (id) on delete cascade,
  granted_at timestamptz not null default now()
);

-- Settings & analytics ----------------------------------------------------------------
create table public.platform_settings (
  key         text primary key,
  value       jsonb not null,
  is_public   boolean not null default false,
  description text,
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.users (id)
);

create table public.analytics_events (
  id           bigint generated always as identity primary key,
  user_id      uuid references public.users (id) on delete set null,
  anon_id      text,
  name         text not null check (name ~ '^[a-z][a-z0-9_]{1,60}$'),
  props        jsonb not null default '{}',
  college_id   uuid references public.colleges (id),
  -- Demo/seed activity is flagged and excluded from traction metrics.
  is_synthetic boolean not null default false,
  created_at   timestamptz not null default now()
);
create index analytics_events_name_time_idx on public.analytics_events (name, created_at desc);
