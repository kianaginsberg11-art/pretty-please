import "server-only";
import type Stripe from "stripe";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { fromUnix, idOf, invoiceSubscription, periodEnd, siteUrl, stripe } from "@/lib/stripe";

/**
 * Everything that talks to Stripe. The database decides what may happen (who can pay,
 * how much, what gets refunded); this file only carries those decisions to Stripe and
 * records Stripe's answers through service-role functions. Card details never touch
 * our servers: Stripe Checkout collects them.
 */

export class PaymentError extends Error {}

const USER_CODES = new Set(["55000", "42501", "22023", "P0002"]);
function userMessage(error: { code?: string; message: string }): string {
  if (error.code && USER_CODES.has(error.code)) return error.message.replace(/\.?$/, ".");
  console.error("payments", error.code, error.message);
  return "Something went wrong. Try again.";
}

function stripeMessage(e: unknown): string {
  const err = e as { type?: string; message?: string };
  console.error("stripe", err?.type, err?.message);
  return "Payments aren't responding right now. Try again in a minute.";
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await createServiceClient().rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data as T;
}

// Booking checkout ---------------------------------------------------------------------------------

interface Prepared {
  payment_id: string;
  checkout_url?: string;
  kind?: "deposit" | "full" | "balance";
  amount_cents?: number;
  fee_cents?: number;
  destination?: string;
  customer_email?: string;
  service?: string;
  technician_name?: string;
  starts_at?: string;
  timezone?: string;
  pay_by?: string | null;
}

/** Stripe Checkout sessions live between 30 minutes and 24 hours. */
function sessionExpiry(payBy: string | null | undefined): number {
  const now = Math.floor(Date.now() / 1000);
  const want = payBy ? Math.floor(Date.parse(payBy) / 1000) : now + 23 * 3600;
  return Math.min(Math.max(want, now + 31 * 60), now + 23 * 3600 + 50 * 60);
}

/** Opens (or reopens) Stripe Checkout for a booking. Called as the signed-in client. */
export async function startBookingCheckout(bookingId: string): Promise<string> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("prepare_booking_payment", { p_booking_id: bookingId });
  if (error) throw new PaymentError(userMessage(error));
  const p = data as Prepared;
  if (p.checkout_url) return p.checkout_url;

  const when = p.starts_at
    ? new Date(p.starts_at).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: p.timezone })
    : "";
  const label = p.kind === "deposit" ? "Deposit" : p.kind === "balance" ? "Remaining balance" : "Payment";
  let session: Stripe.Checkout.Session;
  try {
    session = await stripe().checkout.sessions.create(
      {
        mode: "payment",
        customer_email: p.customer_email,
        client_reference_id: bookingId,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "usd",
              unit_amount: p.amount_cents!,
              product_data: { name: `${p.service} with ${p.technician_name}`, description: `${label} · ${when}` },
            },
          },
        ],
        payment_intent_data: {
          ...(p.fee_cents ? { application_fee_amount: p.fee_cents } : {}),
          transfer_data: { destination: p.destination! },
          on_behalf_of: p.destination!,
          description: `${label}: ${p.service} with ${p.technician_name}`,
          metadata: { pp_payment_id: p.payment_id, pp_booking_id: bookingId },
        },
        metadata: { pp_payment_id: p.payment_id, pp_booking_id: bookingId, pp_kind: p.kind ?? "" },
        success_url: siteUrl(`/bookings/${bookingId}/paid?session_id={CHECKOUT_SESSION_ID}`),
        cancel_url: siteUrl(`/bookings/${bookingId}?payment=cancelled`),
        expires_at: sessionExpiry(p.pay_by),
      },
      { idempotencyKey: `checkout-${p.payment_id}` },
    );
  } catch (e) {
    throw new PaymentError(stripeMessage(e));
  }
  await rpc("attach_checkout_session", {
    p_payment_id: p.payment_id,
    p_session_id: session.id,
    p_url: session.url,
    p_expires_at: fromUnix(session.expires_at),
  });
  if (!session.url) throw new PaymentError("Checkout couldn't open. Try again.");
  return session.url;
}

/** Records whatever Stripe says about a booking checkout. Safe to call more than once. */
export async function syncBookingCheckout(session: Stripe.Checkout.Session): Promise<string> {
  if (session.mode !== "payment") return "ignored";
  if (session.status === "expired") {
    await rpc("record_checkout_closed", { p_session_id: session.id, p_failure: null });
    return "closed";
  }
  if (session.payment_status !== "paid") return "open";
  const piId = idOf(session.payment_intent as string | Stripe.PaymentIntent | null);
  if (!piId) return "open";
  const pi = await stripe().paymentIntents.retrieve(piId, { expand: ["latest_charge"] });
  const charge = pi.latest_charge as Stripe.Charge | string | null;
  const out = await rpc<{ result: string; booking_id?: string }>("record_checkout_paid", {
    p_payment_id: session.metadata?.pp_payment_id ?? null,
    p_session_id: session.id,
    p_payment_intent: pi.id,
    p_charge: idOf(charge),
    p_amount: session.amount_total ?? pi.amount,
    p_fee: pi.application_fee_amount ?? (typeof charge === "object" ? charge?.application_fee_amount : null) ?? null,
  });
  if (out.result === "refund_needed" && out.booking_id) await processRefunds(out.booking_id);
  return out.result;
}

/** The client came back from Checkout: don't wait for the webhook. */
export async function syncBookingCheckoutById(sessionId: string): Promise<string> {
  const session = await stripe().checkout.sessions.retrieve(sessionId);
  return syncBookingCheckout(session);
}

/** Closes checkouts whose booking moved on (expired, cancelled) so nobody pays for a released slot. */
export async function expireStaleCheckouts(): Promise<number> {
  const rows = await rpc<{ payment_id: string; session_id: string }[]>("claim_stale_checkouts", { p_limit: 50 });
  let n = 0;
  for (const r of rows ?? []) {
    try {
      const s = await stripe().checkout.sessions.retrieve(r.session_id);
      if (s.status === "open") await stripe().checkout.sessions.expire(r.session_id);
      else if (s.status === "complete") {
        await syncBookingCheckout(s);
        continue;
      }
      await rpc("record_checkout_closed", { p_session_id: r.session_id, p_failure: null });
      n++;
    } catch (e) {
      stripeMessage(e);
    }
  }
  return n;
}

// Refunds -------------------------------------------------------------------------------------------------

/** Sends waiting refunds to Stripe. Each refund row is sent at most once (idempotency key). */
export async function processRefunds(bookingId?: string): Promise<{ sent: number; failed: number }> {
  const rows = await rpc<{ refund_id: string; booking_id: string; payment_intent: string | null; amount_cents: number }[]>("claim_refunds", {
    p_booking_id: bookingId ?? null,
    p_limit: 50,
  });
  let sent = 0;
  let failed = 0;
  for (const r of rows ?? []) {
    if (!r.payment_intent) {
      await rpc("record_refund_result", { p_refund_id: r.refund_id, p_stripe_refund_id: null, p_status: "failed", p_failure: "No card payment to refund" });
      failed++;
      continue;
    }
    try {
      const refund = await stripe().refunds.create(
        {
          payment_intent: r.payment_intent,
          amount: r.amount_cents,
          reverse_transfer: true,
          refund_application_fee: true,
          metadata: { pp_refund_id: r.refund_id, pp_booking_id: r.booking_id },
        },
        { idempotencyKey: `refund-${r.refund_id}` },
      );
      await rpc("record_refund_result", { p_refund_id: r.refund_id, p_stripe_refund_id: refund.id, p_status: refund.status ?? "pending", p_failure: null });
      sent++;
    } catch (e) {
      const err = e as { type?: string; message?: string };
      // Stripe said no (already refunded, too much…): record it for an admin. Network trouble: retry later.
      if (err?.type === "StripeInvalidRequestError" || err?.type === "StripeCardError") {
        await rpc("record_refund_result", { p_refund_id: r.refund_id, p_stripe_refund_id: null, p_status: "failed", p_failure: err.message ?? "Refused by Stripe" });
        failed++;
      } else {
        stripeMessage(e);
      }
    }
  }
  return { sent, failed };
}

// Connect: technician payouts ------------------------------------------------------------------------------

/** Creates the technician's Express account if needed and returns Stripe's onboarding link. */
export async function startPayoutOnboarding(userId: string): Promise<string> {
  const supabase = await createClient();
  const { data: tp } = await supabase.from("technician_profiles").select("id, display_name, slug, approval_status").eq("user_id", userId).maybeSingle();
  if (!tp) throw new PaymentError("Set up your technician profile first.");
  const { data: existing } = await supabase.from("stripe_accounts").select("stripe_account_id").eq("technician_id", tp.id).maybeSingle();
  let accountId = existing?.stripe_account_id as string | undefined;
  try {
    if (!accountId) {
      const { data: me } = await supabase.from("users").select("email").eq("id", userId).maybeSingle();
      const account = await stripe().accounts.create(
        {
          type: "express",
          country: "US",
          email: me?.email ?? undefined,
          business_type: "individual",
          capabilities: { card_payments: { requested: true }, transfers: { requested: true } },
          business_profile: {
            mcc: "7230",
            product_description: "Beauty services booked through Pretty Please",
            ...(tp.slug && tp.approval_status === "approved" ? { url: siteUrl(`/t/${tp.slug}`) } : {}),
          },
          metadata: { pp_technician_id: tp.id },
        },
        { idempotencyKey: `account-${tp.id}` },
      );
      accountId = account.id;
      await rpc("stripe_link_account", { p_technician_id: tp.id, p_account_id: accountId });
    }
    const link = await stripe().accountLinks.create({
      account: accountId,
      type: "account_onboarding",
      return_url: siteUrl("/pro/payouts/return"),
      refresh_url: siteUrl("/pro/payouts/start"),
    });
    return link.url;
  } catch (e) {
    if (e instanceof PaymentError) throw e;
    throw new PaymentError(stripeMessage(e));
  }
}

export async function syncAccount(account: Stripe.Account): Promise<void> {
  await rpc("stripe_sync_account", {
    p_account_id: account.id,
    p_charges: account.charges_enabled,
    p_payouts: account.payouts_enabled,
    p_details: account.details_submitted,
    p_due: account.requirements?.currently_due ?? [],
    p_disabled: account.requirements?.disabled_reason ?? null,
  });
}

export async function syncAccountById(accountId: string): Promise<void> {
  await syncAccount(await stripe().accounts.retrieve(accountId));
}

export async function payoutDashboardLink(accountId: string): Promise<string> {
  try {
    return (await stripe().accounts.createLoginLink(accountId)).url;
  } catch (e) {
    throw new PaymentError(stripeMessage(e));
  }
}

// Subscriptions (Stripe Billing) --------------------------------------------------------------------------

interface SubPrep {
  technician_id: string;
  customer_id: string | null;
  email: string;
  name: string;
  price_cents: number;
  trial_end: string | null;
}

/** The Stripe product subscriptions are sold under, created once and remembered. */
async function proProduct(): Promise<string> {
  if (process.env.STRIPE_PRO_PRODUCT_ID) return process.env.STRIPE_PRO_PRODUCT_ID;
  const svc = createServiceClient();
  const { data } = await svc.from("platform_settings").select("value").eq("key", "stripe_pro_product_id").maybeSingle();
  if (typeof data?.value === "string" && data.value) return data.value;
  const product = await stripe().products.create({ name: "Pretty Please Pro", metadata: { pp: "technician_subscription" } }, { idempotencyKey: "pp-pro-product-v1" });
  await svc.from("platform_settings").upsert({ key: "stripe_pro_product_id", value: product.id, is_public: false, description: "Stripe product for technician subscriptions (set automatically)." });
  return product.id;
}

async function ensureCustomer(p: SubPrep): Promise<string> {
  if (p.customer_id) return p.customer_id;
  const customer = await stripe().customers.create(
    { email: p.email, name: p.name, metadata: { pp_technician_id: p.technician_id } },
    { idempotencyKey: `customer-${p.technician_id}` },
  );
  await rpc("set_stripe_customer", { p_technician_id: p.technician_id, p_customer_id: customer.id });
  return customer.id;
}

/** Checkout for the subscription. The rest of the free trial carries over; the card isn't charged until it ends. */
export async function startSubscriptionCheckout(): Promise<string> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("prepare_subscription_checkout");
  if (error) throw new PaymentError(userMessage(error));
  const p = data as SubPrep;
  try {
    const customer = await ensureCustomer(p);
    const session = await stripe().checkout.sessions.create({
      mode: "subscription",
      customer,
      payment_method_collection: "always",
      line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: p.price_cents, recurring: { interval: "month" }, product: await proProduct() } }],
      subscription_data: {
        ...(p.trial_end ? { trial_end: Math.floor(Date.parse(p.trial_end) / 1000) } : {}),
        metadata: { pp_technician_id: p.technician_id },
      },
      metadata: { pp_technician_id: p.technician_id, pp_kind: "subscription" },
      success_url: siteUrl("/pro/subscription/return?session_id={CHECKOUT_SESSION_ID}"),
      cancel_url: siteUrl("/pro/subscription?checkout=cancelled"),
    });
    if (!session.url) throw new PaymentError("Checkout couldn't open. Try again.");
    return session.url;
  } catch (e) {
    if (e instanceof PaymentError) throw e;
    throw new PaymentError(stripeMessage(e));
  }
}

interface MySub {
  technician_id: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  status: string;
}

async function mySubscription(): Promise<MySub> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const { data } = await supabase
    .from("subscriptions")
    .select("technician_id, stripe_customer_id, stripe_subscription_id, status")
    .eq("user_id", auth.user?.id ?? "")
    .maybeSingle();
  if (!data) throw new PaymentError("Subscriptions start once your profile is approved.");
  return data as MySub;
}

/** Checkout in setup mode: saves a new card for future subscription charges. */
export async function startCardUpdate(): Promise<string> {
  const sub = await mySubscription();
  if (!sub.stripe_customer_id || !sub.stripe_subscription_id) throw new PaymentError("Add a card by subscribing first.");
  try {
    const session = await stripe().checkout.sessions.create({
      mode: "setup",
      customer: sub.stripe_customer_id,
      currency: "usd",
      setup_intent_data: { metadata: { pp_technician_id: sub.technician_id, pp_subscription: sub.stripe_subscription_id } },
      metadata: { pp_technician_id: sub.technician_id, pp_kind: "card_update" },
      success_url: siteUrl("/pro/subscription/return?session_id={CHECKOUT_SESSION_ID}"),
      cancel_url: siteUrl("/pro/subscription"),
    });
    if (!session.url) throw new PaymentError("Checkout couldn't open. Try again.");
    return session.url;
  } catch (e) {
    if (e instanceof PaymentError) throw e;
    throw new PaymentError(stripeMessage(e));
  }
}

/** Turns renewal off (cancel at the end of the paid or trial period) or back on. */
export async function setRenewal(on: boolean): Promise<void> {
  const sub = await mySubscription();
  if (!sub.stripe_subscription_id || sub.status === "expired") throw new PaymentError("There's no subscription to change. Subscribe instead.");
  try {
    const updated = await stripe().subscriptions.update(sub.stripe_subscription_id, { cancel_at_period_end: !on });
    await syncSubscription(updated);
  } catch (e) {
    if (e instanceof PaymentError) throw e;
    throw new PaymentError(stripeMessage(e));
  }
}

export async function syncSubscription(sub: Stripe.Subscription): Promise<void> {
  let brand: string | null = null;
  let last4: string | null = null;
  const pmRef = sub.default_payment_method as string | Stripe.PaymentMethod | null;
  if (pmRef) {
    try {
      const pm = typeof pmRef === "string" ? await stripe().paymentMethods.retrieve(pmRef) : pmRef;
      brand = pm.card?.brand ?? null;
      last4 = pm.card?.last4 ?? null;
    } catch {
      // Card details are a nicety; the status matters more.
    }
  }
  await rpc("sync_subscription", {
    p_technician_id: sub.metadata?.pp_technician_id ?? null,
    p_customer_id: idOf(sub.customer as string | Stripe.Customer),
    p_subscription_id: sub.id,
    p_stripe_status: sub.status,
    p_cancel_at_period_end: sub.cancel_at_period_end || Boolean(sub.cancel_at),
    p_period_end: fromUnix(periodEnd(sub)),
    p_trial_end: fromUnix(sub.trial_end),
    p_price_cents: sub.items?.data?.[0]?.price?.unit_amount ?? null,
    p_card_brand: brand,
    p_card_last4: last4,
  });
}

/** After Checkout returns (subscription or card update), record it without waiting for webhooks. */
export async function syncSubscriptionCheckout(session: Stripe.Checkout.Session): Promise<void> {
  if (session.status !== "complete") return;
  if (session.mode === "subscription") {
    const subId = idOf(session.subscription as string | Stripe.Subscription | null);
    if (subId) await syncSubscription(await stripe().subscriptions.retrieve(subId));
  } else if (session.mode === "setup") {
    const siId = idOf(session.setup_intent as string | Stripe.SetupIntent | null);
    if (!siId) return;
    const si = await stripe().setupIntents.retrieve(siId);
    const pm = idOf(si.payment_method as string | Stripe.PaymentMethod | null);
    const subId = si.metadata?.pp_subscription;
    const customer = idOf(session.customer as string | Stripe.Customer | null);
    if (!pm) return;
    if (customer) await stripe().customers.update(customer, { invoice_settings: { default_payment_method: pm } });
    if (subId) {
      const sub = await stripe().subscriptions.update(subId, { default_payment_method: pm });
      await syncSubscription(sub);
    }
  }
}

export async function syncSubscriptionCheckoutById(sessionId: string): Promise<void> {
  await syncSubscriptionCheckout(await stripe().checkout.sessions.retrieve(sessionId));
}

/** Admin extended a trial: move the first charge in Stripe too. */
export async function extendStripeTrial(subscriptionId: string, trialEnd: string): Promise<void> {
  const sub = await stripe().subscriptions.update(subscriptionId, { trial_end: Math.floor(Date.parse(trialEnd) / 1000), proration_behavior: "none" });
  await syncSubscription(sub);
}

async function recordInvoice(inv: Stripe.Invoice, failed: boolean): Promise<void> {
  await rpc("record_subscription_invoice", {
    p_invoice_id: inv.id,
    p_customer_id: idOf(inv.customer as string | Stripe.Customer | null),
    p_subscription_id: invoiceSubscription(inv),
    p_number: inv.number ?? null,
    p_amount_due: inv.amount_due,
    p_amount_paid: inv.amount_paid,
    p_status: inv.status ?? (failed ? "open" : "paid"),
    p_url: inv.hosted_invoice_url ?? null,
    p_pdf: inv.invoice_pdf ?? null,
    p_period_start: fromUnix(inv.period_start),
    p_period_end: fromUnix(inv.period_end),
    p_created: fromUnix(inv.created),
    p_failed: failed,
  });
}

// Webhooks ---------------------------------------------------------------------------------------------------

/** Handles one verified webhook event. Throws to make Stripe retry. */
export async function handleStripeEvent(event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
    case "checkout.session.expired": {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.mode === "payment") await syncBookingCheckout(session);
      else await syncSubscriptionCheckout(session);
      return;
    }
    case "checkout.session.async_payment_failed": {
      const session = event.data.object as Stripe.Checkout.Session;
      await rpc("record_checkout_closed", { p_session_id: session.id, p_failure: "The payment didn't go through" });
      return;
    }
    case "refund.created":
    case "refund.updated":
    case "refund.failed": {
      const r = event.data.object as Stripe.Refund;
      await rpc("record_stripe_refund", {
        p_stripe_refund_id: r.id,
        p_payment_intent: idOf(r.payment_intent as string | Stripe.PaymentIntent | null),
        p_amount: r.amount,
        p_status: r.status ?? "pending",
        p_refund_id: r.metadata?.pp_refund_id ?? null,
      });
      return;
    }
    case "charge.refunded": {
      // Refunds made in the Stripe dashboard arrive here too.
      const c = event.data.object as Stripe.Charge;
      for (const r of c.refunds?.data ?? []) {
        await rpc("record_stripe_refund", {
          p_stripe_refund_id: r.id,
          p_payment_intent: idOf(c.payment_intent as string | Stripe.PaymentIntent | null),
          p_amount: r.amount,
          p_status: r.status ?? "pending",
          p_refund_id: r.metadata?.pp_refund_id ?? null,
        });
      }
      return;
    }
    case "account.updated":
      await syncAccount(event.data.object as Stripe.Account);
      return;
    case "payout.created":
    case "payout.updated":
    case "payout.paid":
    case "payout.failed": {
      if (!event.account) return;
      const po = event.data.object as Stripe.Payout;
      await rpc("stripe_record_payout", {
        p_account_id: event.account,
        p_payout_id: po.id,
        p_amount: po.amount,
        p_status: po.status,
        p_arrival: fromUnix(po.arrival_date),
      });
      return;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.trial_will_end":
      await syncSubscription(event.data.object as Stripe.Subscription);
      return;
    case "invoice.paid":
    case "invoice.finalized":
      await recordInvoice(event.data.object as Stripe.Invoice, false);
      return;
    case "invoice.payment_failed":
      await recordInvoice(event.data.object as Stripe.Invoice, true);
      return;
    default:
      return;
  }
}

/** Housekeeping for the 5-minute job: close stale checkouts, send waiting refunds. */
export async function runPaymentJobs(): Promise<{ checkouts_closed: number; refunds_sent: number; refunds_failed: number }> {
  if (!process.env.STRIPE_SECRET_KEY) return { checkouts_closed: 0, refunds_sent: 0, refunds_failed: 0 };
  const closed = await expireStaleCheckouts();
  const r = await processRefunds();
  return { checkouts_closed: closed, refunds_sent: r.sent, refunds_failed: r.failed };
}
