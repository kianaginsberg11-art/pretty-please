-- Pretty Please · 0400 · availability, bookings, booking history

create table public.availability_rules (
  id            uuid primary key default gen_random_uuid(),
  technician_id uuid not null references public.technician_profiles (id) on delete cascade,
  weekday       smallint not null check (weekday between 0 and 6), -- 0 = Sunday
  start_time    time not null,
  end_time      time not null,
  created_at    timestamptz not null default now(),
  check (end_time > start_time)
);
create index availability_rules_technician_idx on public.availability_rules (technician_id, weekday);

create table public.availability_exceptions (
  id            uuid primary key default gen_random_uuid(),
  technician_id uuid not null references public.technician_profiles (id) on delete cascade,
  starts_at     timestamptz not null,
  ends_at       timestamptz not null,
  kind          public.availability_exception_kind not null default 'blocked',
  note          text check (char_length(note) <= 200),
  created_at    timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index availability_exceptions_idx on public.availability_exceptions (technician_id, starts_at);

-- Phase 3: Google free/busy. Titles and descriptions are never stored.
create table public.external_busy_blocks (
  id            uuid primary key default gen_random_uuid(),
  technician_id uuid not null references public.technician_profiles (id) on delete cascade,
  starts_at     timestamptz not null,
  ends_at       timestamptz not null,
  source        text not null default 'google',
  synced_at     timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index external_busy_blocks_idx on public.external_busy_blocks (technician_id, starts_at);

create table public.bookings (
  id                 uuid primary key default gen_random_uuid(),
  customer_id        uuid not null references public.users (id),
  technician_id      uuid not null references public.technician_profiles (id),
  service_id         uuid not null references public.services (id),
  location_id        uuid references public.service_locations (id),
  status             public.booking_status not null default 'pending',
  starts_at          timestamptz not null,
  ends_at            timestamptz not null,
  -- ends_at + the technician's buffer; this is what blocks the calendar.
  blocked_until      timestamptz not null,
  blocked_range      tstzrange generated always as (tstzrange(starts_at, blocked_until, '[)')) stored,
  -- Frozen at request time so later price edits never change a booking.
  service_snapshot   jsonb not null,
  addons_snapshot    jsonb not null default '[]',
  policy_snapshot    jsonb not null,
  subtotal_cents     integer not null check (subtotal_cents >= 0),
  addons_cents       integer not null default 0 check (addons_cents >= 0),
  total_cents        integer not null check (total_cents >= 0),
  deposit_cents      integer not null default 0 check (deposit_cents >= 0),
  customer_notes     text check (char_length(customer_notes) <= 1000),
  payment_mode       public.payment_mode not null default 'off_platform',
  expires_at         timestamptz,
  proposed_starts_at timestamptz,
  proposed_by        uuid references public.users (id),
  cancelled_by       uuid references public.users (id),
  cancel_reason      text check (char_length(cancel_reason) <= 500),
  cancelled_at       timestamptz,
  completed_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (ends_at > starts_at),
  check (blocked_until >= ends_at),
  check (total_cents = subtotal_cents + addons_cents),
  -- Acceptance test E: no two slot-holding bookings may overlap for one technician.
  constraint bookings_no_overlap exclude using gist (
    technician_id extensions.gist_uuid_ops with =,
    blocked_range with &&
  ) where (status in ('pending', 'accepted_awaiting_payment', 'confirmed', 'cancellation_requested'))
);
create index bookings_technician_time_idx on public.bookings (technician_id, starts_at);
create index bookings_customer_time_idx on public.bookings (customer_id, starts_at desc);
create index bookings_expiry_idx on public.bookings (expires_at) where status in ('pending', 'accepted_awaiting_payment');
create trigger bookings_updated_at before update on public.bookings
  for each row execute function public.set_updated_at();

-- Insert-only history of every status change.
create table public.booking_events (
  id          uuid primary key default gen_random_uuid(),
  booking_id  uuid not null references public.bookings (id) on delete cascade,
  from_status public.booking_status,
  to_status   public.booking_status not null,
  actor       public.booking_actor not null,
  actor_id    uuid references public.users (id),
  reason      text,
  created_at  timestamptz not null default now()
);
create index booking_events_booking_idx on public.booking_events (booking_id, created_at);

-- The state machine. Mirrors packages/core/src/booking-status.ts — keep in sync.
create or replace function public.booking_transition_allowed(
  p_from public.booking_status, p_to public.booking_status, p_actor public.booking_actor)
returns boolean
language sql
immutable
as $$
  select exists (
  select 1 from (values
      ('pending', 'confirmed', 'technician'),
      ('pending', 'accepted_awaiting_payment', 'technician'),
      ('pending', 'declined', 'technician'),
      ('pending', 'expired', 'system'),
      ('pending', 'cancelled', 'customer'),
      ('accepted_awaiting_payment', 'confirmed', 'system'),
      ('accepted_awaiting_payment', 'expired', 'system'),
      ('accepted_awaiting_payment', 'cancelled', 'customer'),
      ('confirmed', 'cancellation_requested', 'customer'),
      ('confirmed', 'cancellation_requested', 'technician'),
      ('cancellation_requested', 'cancelled', 'system'),
      ('cancellation_requested', 'cancelled', 'admin'),
      ('confirmed', 'completed', 'technician'),
      ('confirmed', 'completed', 'system'),
      ('confirmed', 'no_show', 'technician'),
      ('completed', 'disputed', 'customer'),
      ('completed', 'disputed', 'technician'),
      ('no_show', 'disputed', 'customer'),
      ('no_show', 'disputed', 'technician'),
      ('disputed', 'completed', 'admin'),
      ('disputed', 'no_show', 'admin'),
      ('disputed', 'cancelled', 'admin')
    ) as t(f, s, a)
    where t.f = p_from::text and t.s = p_to::text and t.a = p_actor::text
  );
$$;
