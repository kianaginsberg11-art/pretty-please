# Setting up Pretty Please

This gets you from an empty machine to the app running against your own Supabase
project. Phase 1 needs five accounts: Supabase, a host (Vercel), an email sender,
Google (for Google sign-in) and a geocoder. Only Supabase is needed to start.

## 1. Run it locally (no accounts needed)

```bash
corepack enable          # gives you pnpm
pnpm install
pnpm test                # unit tests for booking rules and price math
pnpm db:test             # applies every migration to a throwaway Postgres and runs 52 rule tests
pnpm dev                 # http://localhost:3000
```

`pnpm db:test` needs Postgres 15+ server binaries installed (`brew install postgresql@16`
on a Mac, `apt install postgresql-16` on Linux). It never touches Supabase.

The app runs without Supabase keys for now: pages render with empty states.
From milestone 2 (accounts) the keys are required.

## 2. Create the Supabase project

1. Create a project at supabase.com. Pick the US West region (closest to San Luis Obispo).
2. **Database → Extensions:** confirm `btree_gist` and `pg_trgm` can be enabled (the first migration enables them).
3. Apply the schema with the Supabase CLI:
   ```bash
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push          # runs supabase/migrations in order
   ```
4. Load reference data: open **SQL Editor**, paste `supabase/seed.sql`, run it. This adds
   Cal Poly, the six categories, the three cancellation policies and platform settings
   ($5/month subscription, enforcement off).
5. **Authentication → Providers → Email:** turn on *Confirm email*.
6. **Authentication → URL Configuration:** Site URL `http://localhost:3000` for now; add your
   production URL and `https://*-<team>.vercel.app/**` for preview deploys.
7. **Project Settings → API:** copy the URL, `anon` key and `service_role` key into
   `apps/web/.env.local` (start from `.env.example` at the repo root).

> The `service_role` key bypasses all row-level security. It belongs only in server
> environment variables, never in code, chat or the browser.

## 3. Make yourself an admin

After you sign up in the app (milestone 2), run this once in the SQL Editor with your email:

```sql
insert into public.user_roles (user_id, role)
select id, 'admin' from public.users where lower(email) = lower('you@example.com');
```

Admins can't be created from the app, by design.

## 4. Deploy (Vercel)

1. Import the repo. Root directory: `apps/web`. Framework: Next.js.
2. Add the variables from `.env.example` for Production and Preview.
3. Set `NEXT_PUBLIC_SITE_URL` to the production URL.

## 5. Later integrations

| When | Service | What to do |
| --- | --- | --- |
| Milestone 2 | Google sign-in | Google Cloud → OAuth client (web). Paste the client ID/secret into Supabase → Auth → Providers → Google. |
| Milestone 2 | Apple sign-in | Needs an Apple Developer membership. Supabase → Auth → Providers → Apple. |
| Milestone 6 | Geocoding | Mapbox or Google Places key, restricted to your domains → `GEOCODING_API_KEY`. |
| Milestone 11 | Email | Resend or Postmark. Verify your sending domain (SPF + DKIM) → `EMAIL_API_KEY`, `EMAIL_FROM`. |
| Phase 2 | Stripe | Connect (Express) + Billing. Webhook to `/api/stripe/webhook` → `STRIPE_*` vars. |

## Where the rules live

| Rule | Enforced in |
| --- | --- |
| No overlapping bookings (incl. buffers) | `bookings_no_overlap` exclusion constraint |
| Booking status transitions | `booking_transition_allowed` + `guard_booking` trigger; mirrored in `packages/core` |
| Reviews only after a completed booking, one per booking | `guard_review` trigger + unique key |
| Technicians edit only their own listings | RLS policies in `0700_rls.sql` |
| Only admins approve technicians, always audit-logged | `admin_set_technician_status()` |
| Free trial once per person, starting at approval | `trial_grants` + `after_technician_status_change` |
| Licenses optional and self-reported unless an admin verifies | `guard_credential` trigger |
| Exact addresses only for confirmed bookings | `private_addresses` RLS |
| Anonymous reviewers never exposed | `public_reviews` view; base table is private |
