# Pretty Please

A beauty-services marketplace for college students, starting at Cal Poly San Luis Obispo.
Customers discover and book student and emerging technicians; technicians get a storefront,
calendar and bookings in one place.

## Status

**Milestone 2 — Accounts and onboarding** (this build)

- Sign-up with role choice, age and terms confirmations; email verification; log in; password reset;
  Google/Apple sign-in ready to switch on
- Onboarding: college community → customer preferences → start a Pro application, skipping steps
  that don't apply to the person's roles
- One account, two sides: switch between customer and Pro without logging out; add the other role later
- Student Verified from a confirmed college email; account deletion that keeps other people's records intact
- Signed-out visitors are sent to log in for account pages; the admin area is hidden from non-admins

**Milestone 1 — Foundations**: monorepo, full Phase 1 schema with RLS and triggers, design system, app shells.

Tests: 21 unit tests, 69 database rule tests, and a 17-step browser run-through of sign-up → email link →
onboarding → role switching → password reset → account deletion against a real Supabase Auth server.

Next: milestone 3 — the technician application (profile, services, portfolio uploads, submit for review).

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
