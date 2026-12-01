# Launching Pretty Please

A plain-language checklist for putting the real app online with real accounts and bookings.
It takes about two hours, spread over a few days because Stripe reviews your account.
`docs/setup.md` has the technical detail behind each step.

**Running costs:** about $12 a year for a domain. Supabase, Vercel, Resend and Stripe are all free
to start. Stripe takes 2.9% + 30¢ per card payment, and the app passes that fee on by default.

**Your free accounts**

| Service  | What it does                         | Sign up at   |
|----------|--------------------------------------|--------------|
| GitHub   | Stores the app's code                | github.com   |
| Supabase | Database, logins, photos             | supabase.com |
| Vercel   | Hosts the website                    | vercel.com   |
| Resend   | Sends sign-up and booking emails     | resend.com   |
| Stripe   | Card payments and payouts to techs   | stripe.com   |

Sign up for Vercel with "Continue with GitHub" so the two are linked.

---

## Step 1 · Put the code on GitHub (5 min)

1. On github.com, click **New repository**.
2. Name it `pretty-please`, choose **Private**, and leave every box unticked. Then click **Create**.
3. Tell Claude the repository name (for example `yourname/pretty-please`). Claude uploads the code for you.

## Step 2 · Create the database (20 min)

1. On supabase.com, create a project called **Pretty Please**.
   - Region: **West US**.
   - Save the database password it shows you somewhere safe.
2. Go to **Database → Extensions** and switch on `pg_cron`.
3. Load the app's tables. The easiest way is to ask Claude: share your project's
   "Connection string" (**Project Settings → Database**) in a private message and Claude runs it.
   To do it yourself instead, follow `setup.md` step 2.3.
4. Open **SQL Editor**, paste the contents of `supabase/seed.sql`, and click **Run**.
   This adds Cal Poly, the service categories and the cancellation policies.
   **Never run `seed-demo.sql` here.** It adds fake people.
5. Go to **Authentication → Sign In / Providers → Email** and turn on **Confirm email**.
6. Go to **Project Settings → API** and copy these three values for Step 4:
   - **Project URL**
   - **anon key**
   - **service_role key**

   The service_role key is a master key. Paste it only into Vercel, never into a chat,
   an email or the code.

## Step 3 · Buy the domain (10 min)

Buy one from Vercel (**Domains → Buy**) or from Namecheap. Something like `prettypleaseslo.com`.

## Step 4 · Put the site online (20 min)

1. On vercel.com, click **Add New → Project**, pick the `pretty-please` repository, and set **Root Directory** to `apps/web`.
2. Under **Environment Variables**, add these:

   | Name | Value |
   |------|-------|
   | `NEXT_PUBLIC_SUPABASE_URL` | Supabase Project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key |
   | `SUPABASE_SERVICE_ROLE_KEY` | Supabase service_role key |
   | `NEXT_PUBLIC_SITE_URL` | `https://yourdomain.com` |
   | `CRON_SECRET` | Any long random password (40+ characters) |
   | `NEXT_PUBLIC_SUPPORT_EMAIL` | Your support email |

3. Click **Deploy**.
4. Go to **Settings → Domains**, add your domain, and follow the instructions to point it at Vercel.
5. Back in Supabase, open **Authentication → URL Configuration**:
   - Set **Site URL** to `https://yourdomain.com`.
   - Add `https://yourdomain.com/auth/callback` under **Redirect URLs**.
6. Set up the 5-minute background job, which expires old requests, completes bookings and sends reminders:
   1. Make a free account at cron-job.org.
   2. Create a job that calls `https://yourdomain.com/api/cron` every 5 minutes.
   3. Add a header: `Authorization: Bearer <your CRON_SECRET>`.

## Step 5 · Emails (15 min)

1. On resend.com, add your domain and copy the DNS records it gives you into your domain settings.
   Resend checks them, usually within an hour.
2. Create an API key.
3. In Vercel, add these two variables, then click **Redeploy**:
   - `EMAIL_API_KEY`: the key from Resend.
   - `EMAIL_FROM`: `Pretty Please <hello@yourdomain.com>`.
4. In Supabase, go to **Authentication → Emails → SMTP Settings** and turn on custom SMTP with Resend's settings:
   - Host: `smtp.resend.com`
   - Port: `465`
   - User: `resend`
   - Password: your API key

   Without this, Supabase only sends a few sign-up emails an hour.

## Step 6 · Make yourself the admin (2 min)

1. Sign up on your live site with your own email and click the confirmation link.
2. In Supabase **SQL Editor**, run this with your email:

   ```sql
   insert into public.user_roles (user_id, role)
   select id, 'admin' from public.users where lower(email) = lower('you@example.com');
   ```

   You now see **Admin**, where you approve technicians, handle reports and change settings.

The free trial for technicians is **1 month**. You can change it in **Admin → Settings**.

## Step 7 · Card payments (Stripe, 1 hour plus review time)

You can open with **pilot bookings** first. In pilot mode, clients request, techs accept, and the
client pays the tech directly (Venmo or cash). Turn on cards when Stripe is ready.

1. On stripe.com, finish **Activate account**. You'll need:
   - Business details (a sole proprietorship is fine)
   - A bank account
   - Your SSN or EIN
2. Follow `setup.md` → **Payments**, steps 2–5. They cover:
   - Connect with **Express** accounts
   - API key
   - Two webhooks to `https://yourdomain.com/api/stripe/webhook`
   - Receipt emails
3. Add `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and `STRIPE_CONNECT_WEBHOOK_SECRET` in Vercel, then redeploy.
4. Do everything in **test mode** first:
   1. Book and pay with card `4242 4242 4242 4242`.
   2. Cancel a booking and check the refund.
   3. Repeat with live keys.
5. Turn it on in **Admin → Settings → Payments → Card payments in the app**.

## Before you invite people

- Have someone read **Terms** and **Privacy** (`/legal/terms` and `/legal/privacy`) against how you
  actually run things. Cal Poly's entrepreneurship center or a law-school clinic can help for free.
- Get 3–5 technicians to sign up and approve them in **Admin → Applications**. Then point the
  flyer's QR code at your domain.
