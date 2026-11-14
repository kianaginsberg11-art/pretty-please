# Pretty Please

A beauty-services marketplace for college students, starting at Cal Poly San Luis Obispo.
Customers discover and book student and emerging technicians; technicians get a storefront,
calendar and bookings in one place.

## Status

**Milestone 4 — Admin tools** (this build)

- Overview with what needs attention (applications waiting, open reports, suspended accounts) and all-time totals
- User search by name, email or business, with filters; account page with email, roles, reports and admin history
- Suspend and restore accounts with a reason the person sees; suspended profiles disappear from public view
  and can't be booked, and restoring brings them back without re-approval
- "Report this profile" for clients, and a reports queue (oldest first) to investigate, resolve or dismiss with a note
- Settings: subscription switch and price, trial length and reminders, booking defaults, pilot payments,
  default cancellation policy, colleges (with student email domains) and service categories
- Audit log of every admin change, with who, when and what changed

**Milestone 3 — Technician application**

- Pro profile editor: photo, specialty, bio, school, social links, profile link
- Services with prices (fixed, starting-at, after consultation), lengths, clean-up time, deposits and add-ons;
  pause or remove without losing booking history
- Portfolio uploads (photos are resized in the browser first) with "price for this set"
- Service areas with an optional private address that stays hidden until a booking is confirmed
- Weekly hours with several blocks per day, minimum notice, booking window and gap between clients
- Optional license or certificate with a private document; shown as self-reported until an admin verifies it
- Six-step checklist and Submit for review; status and admin notes on the dashboard
- Public profile page (`/t/<name>`), with a private preview before approval
- Admin queue and review page: open private documents, verify licenses, approve, ask for changes, suspend

**Milestone 2 — Accounts and onboarding**

- Sign-up with role choice, age and terms confirmations; email verification; log in; password reset;
  Google/Apple sign-in ready to switch on
- Onboarding: college community → customer preferences → start a Pro application, skipping steps
  that don't apply to the person's roles
- One account, two sides: switch between customer and Pro without logging out; add the other role later
- Student Verified from a confirmed college email; account deletion that keeps other people's records intact

**Milestone 1 — Foundations**: monorepo, full Phase 1 schema with RLS and triggers, design system, app shells.

Tests: 41 unit tests and 161 database rule tests. Every milestone is also run end to end in a real browser
against Supabase Auth, PostgREST and a storage stand-in that enforces the storage policies: 17 steps for
accounts, 18 for the technician application (sign-up → every checklist step with real uploads → submit →
admin verifies the license and approves → public profile), and 18 for admin tools (report → review →
suspend → restore → settings, colleges, categories → audit log).

Next: milestone 5/6 — discovery: Explore and search listing approved technicians, filters and favorites.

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
