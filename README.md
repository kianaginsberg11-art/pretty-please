# Pretty Please

A beauty-services marketplace for college students, starting at Cal Poly San Luis Obispo.
Customers discover and book student and emerging technicians; technicians get a storefront,
calendar and bookings in one place.

## Status

**Milestone 1 — Foundations** (this build)

- Monorepo: `apps/web` (Next.js 16, TypeScript, Tailwind 4), `packages/core` (shared rules), `packages/ui-tokens`
- Full Phase 1 database schema with row-level security, rule-enforcing triggers and seed data
- Design tokens and UI primitives; welcome screen, role picker, customer and technician shells
  with five-tab mobile navigation, admin layout, legal drafts
- 17 unit tests, 52 database rule tests, CI for both

Next: milestone 2 — sign-up, email verification, onboarding and role switching.

## Quick start

```bash
pnpm install
pnpm dev        # http://localhost:3000
pnpm test       # unit tests
pnpm db:test    # migrations + business-rule tests on a throwaway Postgres
```

Full setup, Supabase and deployment: [docs/setup.md](docs/setup.md).

## Layout

```text
apps/web/              Next.js app (App Router)
  src/app/(customer)   Explore, Search, Saved, Bookings, Inbox, Profile
  src/app/pro          Technician Dashboard, Calendar, Services, Inbox, Profile
  src/app/admin        Admin area
packages/core/         Booking state machine, price math, roles (shared with the future iOS app)
packages/ui-tokens/    Colors, type, spacing for web and mobile
supabase/migrations/   Schema, RLS, functions — applied in filename order
supabase/seed.sql      Reference data safe for every environment
supabase/tests/        Business-rule tests run by scripts/db-test.sh
```

## Decisions baked in

- Request-to-book; Phase 1 payments are arranged off-platform under a disclosed pilot.
- Licenses are optional. Self-reported unless an admin verifies them.
- Technician subscription: $5/month after a one-month free trial that starts at approval.
  Enforcement is off at launch (`platform_settings.subscription_enforced`).
- Student verification by college email domain.
