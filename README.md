# Pretty Please

A beauty-services marketplace for college students, starting at Cal Poly San Luis Obispo.
Customers discover and book student and emerging technicians; technicians get a storefront,
calendar and bookings in one place.

## Status

**Phase 1 is feature-complete** (milestones 1–12). Payments stay off-platform under the disclosed pilot;
Stripe arrives in Phase 2.

**Milestone 12 — Analytics and hardening**: product events (no search terms or message text are
stored), admin Analytics with date and college filters and daily charts, demo-data seed that is
flagged and excluded from metrics, security headers with a content security policy, and an
accessibility pass (axe: no serious or critical issues on 36 pages at phone and desktop sizes).

**Milestone 11 — Notifications, email, dashboard**: notification center with unread badges; every
booking change notifies the right person once; message notices fold per conversation; reminders the
day before, for requests about to expire, to mark outcomes, and trial dates (7/3/1 days); emails
through Resend or SMTP with per-person preferences; Pro dashboard with requests, new-time
proposals, appointments to wrap up, this week, earnings paid directly, and rating.

**Milestone 10 — Reviews and ratings**: review invite after completion, star rating, optional
anonymous display, 30-day window, edit marking, private client ratings by technicians, report a
review, and admin moderation (hide, remove, restore) with audit log.

**Milestone 9 — Messaging**: inbox for each side, live threads (Supabase Realtime with a polling
fallback), unread counts, block and unblock, report a conversation, rate limits, and admin review
of reported conversations with hide/unhide.

**Milestone 8 — Booking**: request flow with live open times, add-ons, location, notes, policy and
pilot payment disclosure; accept/decline; 24-hour expiry; cancellation with the frozen policy and
late flag; reschedule by proposal and approval; completed/no-show; report an issue within 7 days;
admin disputes; booking detail with history; exact address and payment handles after confirmation.

**Milestone 7 — Availability**: open times from weekly hours, time off and extra hours, minimum
notice, booking window and gaps, correct across daylight saving; cancellation policy choice;
calendar with day, week and month views.

**Milestone 6 — Discovery**: Explore rows (near campus, available this week, by category, highly
rated, recently added), search across names, specialties and services, filters (price, rating,
where, distance, availability, verified) and sorts, and Saved technicians.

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

Tests: 59 unit tests (booking rules, prices, open-time math across daylight saving, notification
wording) and 324 database rule tests plus a demo-seed check. Every milestone also runs end to end in a
real browser against Supabase Auth, PostgREST and a storage stand-in, at phone and desktop sizes:
17 steps for accounts, 18 for the technician application, 18 for admin tools, 16 for discovery and
booking (including two clients requesting the same time at once), and 11 for messaging, reviews,
notifications and email. All 80 pass together on a fresh database with the content security policy on.

Acceptance tests from the spec: A (only approved technicians are bookable) · B (application and
open times) · C (accounts and roles) · D (each change notifies once) · E (no double booking) ·
F (verified reviews) · G (messaging privacy) · I (owners edit only their listings) · J (expiry) ·
K (no horizontal scrolling on phones) · L (audited admin actions) are each covered by the database
tests and the browser runs. H (paid subscriptions) is Phase 2.

Next: Phase 2 (Stripe Connect checkout and deposits, refunds, technician subscriptions).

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
