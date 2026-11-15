# Setting up Pretty Please

This gets you from an empty machine to the app running against your own Supabase
project. Phase 1 needs Supabase, a host (Vercel) and an email sender (Resend). Google and Apple
sign-in are optional. Only Supabase is needed to start.

## 1. Run it locally (no accounts needed)

```bash
corepack enable          # gives you pnpm
pnpm install
pnpm test                # unit tests for booking rules and price math
pnpm db:test             # applies every migration to a throwaway Postgres and runs 324 rule tests
pnpm dev                 # http://localhost:3000
```

`pnpm db:test` needs Postgres 15+ server binaries installed (`brew install postgresql@16`
on a Mac, `apt install postgresql-16` on Linux). It never touches Supabase.

Without Supabase keys the public pages render, but sign-up and every account page need them.

For development data, run `supabase/seed-demo.sql` after `seed.sql`: four approved demo
technicians with services, hours and reviews, plus two demo clients (password
`demo-password-123`, emails `*@demo.prettyplease.test`). Demo accounts are flagged
`users.is_demo` and left out of every admin metric. **Never run it in production.**

## 2. Create the Supabase project

1. Create a project at supabase.com. Pick the US West region (closest to San Luis Obispo).
2. **Database → Extensions:** confirm `btree_gist` and `pg_trgm` can be enabled (the first migration enables them).
   Also enable **`pg_cron`** *before* pushing migrations: the booking migration then schedules
   the 5-minute job (expire stale requests, complete finished bookings, queue reminders) inside
   the database. Without it, the `/api/cron` route does the same work (see Deploy).
3. Apply the schema with the Supabase CLI:
   ```bash
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push          # runs supabase/migrations in order
   ```
   The migrations also create the three storage buckets (`avatars`, `portfolio`, `credentials`)
   and their access rules — check they appear under **Storage**.
4. Load reference data: open **SQL Editor**, paste `supabase/seed.sql`, run it. This adds
   Cal Poly, the six categories, the three cancellation policies and platform settings
   ($5/month subscription, enforcement off).
5. **Authentication → Providers → Email:** turn on *Confirm email*. People can't log in, message or
   book until they click the link.
6. **Authentication → URL Configuration:** Site URL `http://localhost:3000` for now. Under
   *Redirect URLs* add `http://localhost:3000/auth/callback`, your production
   `https://<domain>/auth/callback`, and `https://*-<team>.vercel.app/**` for preview deploys.
   Email links and Google/Apple sign-in all return through `/auth/callback`.
   The default email templates work as they are.
7. **Project Settings → API:** copy the URL, `anon` key and `service_role` key into
   `apps/web/.env.local` (start from `.env.example` at the repo root).

> The `service_role` key bypasses all row-level security. It belongs only in server
> environment variables, never in code, chat or the browser.

## 3. Make yourself an admin

After you sign up in the app, run this once in the SQL Editor with your email:

```sql
insert into public.user_roles (user_id, role)
select id, 'admin' from public.users where lower(email) = lower('you@example.com');
```

Admins can't be created from the app, by design.

## 4. Deploy (Vercel)

1. Import the repo. Root directory: `apps/web`. Framework: Next.js.
2. Add the variables from `.env.example` for Production and Preview.
3. Set `NEXT_PUBLIC_SITE_URL` to the production URL.
4. Optionally set `NEXT_PUBLIC_SUPPORT_EMAIL`; suspended members see it as the address to contact.
5. **Scheduled jobs and email.** Set `CRON_SECRET` to a long random string. Something must call
   `GET /api/cron` with `Authorization: Bearer $CRON_SECRET` every 5 minutes: it expires stale
   requests, completes finished bookings, queues reminders, and sends notification emails.
   Vercel Cron on the Pro plan can call it every 5 minutes (add a `crons` entry to `vercel.json`);
   on the Hobby plan use pg_cron for the booking jobs plus any free uptime pinger (cron-job.org,
   GitHub Actions) for the route, since email is only sent from the route.
6. **Email.** Create a Resend account, verify your sending domain (SPF + DKIM), then set
   `EMAIL_API_KEY` and `EMAIL_FROM`. (Any SMTP server works instead via `SMTP_URL`.) With neither
   set, emails are only logged. People choose which optional emails they get under
   Profile → Email notifications; booking emails always go out.
7. **Realtime.** In Supabase → Database → Publications, check `supabase_realtime` includes
   `messages` and `notifications` (the migrations add them when the publication exists). Threads
   still refresh every few seconds without it.

## 5. Later integrations

| When | Service | What to do |
| --- | --- | --- |
| Any time | Google sign-in | Google Cloud → OAuth client (web), redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`. Paste the client ID/secret into Supabase → Auth → Providers → Google, then set `NEXT_PUBLIC_AUTH_PROVIDERS=google`. |
| Any time | Apple sign-in | Needs an Apple Developer membership. Supabase → Auth → Providers → Apple, then add `apple` to `NEXT_PUBLIC_AUTH_PROVIDERS`. |
| Before launch | Custom email sender | Supabase's built-in email is rate-limited and for testing only. Add your SMTP (Resend/Postmark) under Auth → SMTP Settings so confirmation and reset emails come from your domain. |
| When you add a second city | Geocoding | Distance is measured from each college's coordinates today; a Mapbox or Google Places key (`GEOCODING_API_KEY`) would add "near me" and address search. |

## 6. Payments (Stripe)

Everything below is optional until you're ready to take cards. Without Stripe keys, or with
**Card payments in the app** off, every booking uses the pilot setup.

1. **Stripe account.** Create one at stripe.com. Stay in **test mode** for all of this.
2. **Connect.** Dashboard → Connect → Get started → choose **Express** accounts and the
   **marketplace / platform collects payments** model. Fill in the platform profile and branding
   (technicians see it during onboarding).
3. **Keys.** Developers → API keys → copy the secret key into `STRIPE_SECRET_KEY` (starts `sk_test_`).
4. **Webhooks.** Developers → Webhooks → add two endpoints, both pointing at
   `https://<your-site>/api/stripe/webhook`:
   - **Your account** events: `checkout.session.completed`, `checkout.session.expired`,
     `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`,
     `charge.refunded`, `refund.created`, `refund.updated`, `refund.failed`,
     `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`,
     `invoice.paid`, `invoice.payment_failed`. Its signing secret → `STRIPE_WEBHOOK_SECRET`.
   - **Connected accounts** events: `account.updated`, `payout.created`, `payout.paid`,
     `payout.failed`. Its signing secret → `STRIPE_CONNECT_WEBHOOK_SECRET`.
5. **Customer emails.** Settings → Customer emails: turn on successful payment and refund receipts.
   Settings → Billing → Subscriptions and emails: turn on failed-payment emails and Smart Retries.
6. **Local testing.** `stripe listen --forward-to localhost:3000/api/stripe/webhook --forward-connect-to localhost:3000/api/stripe/webhook`
   prints a signing secret; put it in both webhook variables. Use card `4242 4242 4242 4242` to pay
   and `4000 0000 0000 0002` to see a decline.
7. **Switch it on.** Admin → Settings → Payments → **Card payments in the app**. Technicians then
   see "Set up payouts with Stripe" under Pro → Profile → Card payments and payouts.
8. **Test checklist before live mode** (the brief asks for payment testing and a compliance review
   before enabling): onboard a test technician; book, pay a deposit, pay the balance; cancel on time
   (full refund) and late (deposit kept); let a payment hold expire; settle a dispute with a partial
   refund; subscribe during a trial, cancel and restore renewal, update the card; check Earnings and
   Admin → Finance match the Stripe dashboard.
9. **Going live.** Activate your Stripe account, repeat steps 2–5 in live mode, swap in live keys and
   secrets, and redeploy. The fee settings (Admin → Settings) default to passing on Stripe's standard
   2.9% + 30¢; Pretty Please's own fee is 0% until you change it.
10. **Subscriptions.** The price and grace period are in Admin → Settings. **Require a subscription
    to take bookings** stays off until you decide to charge; trials and reminders run either way.

`tools/stripe-stand-in` is a local imitation of the parts of Stripe the app uses, for automated tests
in places that can't reach Stripe. Never point a real deployment at it.

## Where the rules live

| Rule | Enforced in |
| --- | --- |
| No overlapping bookings (incl. buffers) | `bookings_no_overlap` exclusion constraint |
| Booking status transitions | `booking_transition_allowed` + `guard_booking` trigger; mirrored in `packages/core` |
| Reviews only after a completed booking, one per booking | `guard_review` trigger + unique key |
| Technicians edit only their own listings | RLS policies in `0700_rls.sql` |
| Only admins approve technicians, always audit-logged | `admin_set_technician_status()` |
| Free trial once per person, starting at approval | `trial_grants` + `after_technician_status_change` |
| Bookings confirm only when Stripe says they're paid | `record_checkout_paid()` (service role, from the webhook) |
| Refund amounts follow the frozen cancellation policy | `private.cancellation_refund()`; mirrored in `packages/core/src/payments.ts` |
| Money on a booking is set only by the system | `protect_booking_money` trigger; payments readable but not writable by members |
| Each Stripe event is handled once | `stripe_events` + `stripe_begin_event()` |
| Who stays bookable when subscriptions are enforced | `private.subscription_allows_booking()` in `is_technician_bookable()` |
| Licenses optional and self-reported unless an admin verifies | `guard_credential` trigger, `admin_review_credential()` |
| Technicians submit only a complete application | `application_checklist()` + `submit_technician_application()` |
| Weekly hours never overlap | `availability_rules_no_overlap` exclusion constraint |
| Files only in your own folder; license documents private to you and staff | storage policies in `1100_storage.sql` |
| Exact addresses only for confirmed bookings | `private_addresses` RLS |
| Anonymous reviewers never exposed | `public_reviews` view; base table is private |
| Sign-up can only grant customer/technician roles | `handle_new_auth_user` + `private.grant_self_roles` |
| You can only switch into a role you hold | `protect_user_columns` trigger |
| Suspended accounts are hidden, unbookable and can't report or message | `private.in_good_standing()`, `technician_is_public()`, `is_email_verified()` |
| Admins can't suspend themselves or other staff | `admin_set_account_suspended()` |
| One open report per person per subject; no self-reports | `reports_one_open_per_reporter` index, `guard_report` trigger |
| Report, setting, college and category changes are always audit-logged | `admin_update_report()`, `admin_set_setting()`, `private.audit_catalog_change()` |
| Student Verified = confirmed email on the college's domain | `private.sync_student_verification` |
| Age and terms confirmations can't be withdrawn | `protect_user_columns` trigger |
| Open times respect hours, time off, notice, booking window, gaps and time zones | `get_available_slots()`, `private.slot_is_open()`; mirrored in `packages/core/src/availability.ts` |
| Requests must land on an open time; two at once can't both win | `request_booking()` + `bookings_no_overlap` |
| Only the technician answers; requests expire after 24 hours | `respond_to_booking()`, `run_booking_jobs()` |
| Late cancellations are recorded from the policy frozen at booking | `cancel_booking()`, `policy_snapshot` |
| A new time needs the other person's approval | `propose_reschedule()`, `respond_reschedule()` |
| Issues within 7 days; admins settle disputes, audit-logged | `report_booking_issue()`, `admin_resolve_dispute()` |
| Payment handles shown only on confirmed bookings | `technician_payment_methods` RLS |
| Only people in a conversation read it; blocks and 20 messages a minute | `conversations`/`messages` RLS, `guard_message` |
| Technicians message only clients who booked them | `start_conversation()` |
| Reviews within 30 days of a completed booking; client ratings private | `submit_review()`, `rate_customer()`, `customer_ratings` RLS |
| Hidden reviews leave profiles and ratings, audit-logged | `admin_set_review_status()`, `public_reviews`, `technician_stats` |
| Each booking change notifies the right person once | `private.notify_booking_event` trigger |
| Optional emails respect preferences; booking emails always sent | `private.email_allowed()`, `claim_notification_emails()` |
| Only known analytics events; demo data never counted | `analytics_insert` policy, `flag_synthetic_event`, `users.is_demo` |
