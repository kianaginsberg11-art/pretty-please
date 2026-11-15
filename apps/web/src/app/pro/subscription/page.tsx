import Link from "next/link";
import { CreditCard, Receipt } from "lucide-react";
import { EXPIRY_POLICY, SUBSCRIPTION_STATUS_LABEL, daysLeft, formatCents, subscriptionAllowsBooking, type SubscriptionStatus } from "@pp/core";
import { changeRenewal, subscribe, updateCard } from "@/app/payment-actions";
import { ActionButton } from "@/components/payments/payment-controls";
import { BackLink } from "@/components/pro/back-link";
import { PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { getMyTechnician } from "@/lib/pro";
import { stripeConfigured } from "@/lib/stripe";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Subscription" };

const DONE: Record<string, string> = {
  subscribed: "You're subscribed. Thanks for supporting Pretty Please!",
  card_updated: "Card updated. Future payments use your new card.",
  renewal_off: "Renewal is off. Your plan stays active until the date below.",
  renewal_on: "Renewal is back on.",
  processing: "Stripe is finishing up. Refresh in a moment if your plan hasn't updated.",
};

const TONE: Record<SubscriptionStatus, string> = {
  trialing: "bg-blush-tint text-blush-strong",
  active: "bg-[#E4F0E8] text-[#2C5A40]",
  grace: "bg-[#FBF0DC] text-[#7A4F12]",
  past_due: "bg-[#FBEDEF] text-[#8A2635]",
  cancelled: "bg-surface-muted text-ink",
  expired: "bg-surface-muted text-ink",
};

function exact(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", { weekday: "short", month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles", timeZoneName: "short" });
}

interface Sub {
  status: SubscriptionStatus;
  trial_started_at: string | null;
  trial_ends_at: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  stripe_subscription_id: string | null;
  stripe_status: string | null;
  price_cents: number | null;
  card_brand: string | null;
  card_last4: string | null;
  grace_ends_at: string | null;
}

export default async function SubscriptionPage({ searchParams }: { searchParams: Promise<{ done?: string; checkout?: string }> }) {
  const viewer = await requireViewer("/pro/subscription");
  const tech = (await getMyTechnician(viewer.id))!;
  const { done, checkout } = await searchParams;
  const supabase = await createClient();
  const [{ data: subRow }, { data: invoices }, { data: settings }] = await Promise.all([
    supabase
      .from("subscriptions")
      .select("status, trial_started_at, trial_ends_at, current_period_end, cancel_at_period_end, stripe_subscription_id, stripe_status, price_cents, card_brand, card_last4, grace_ends_at")
      .eq("technician_id", tech.id)
      .maybeSingle(),
    supabase.from("subscription_invoices").select("stripe_invoice_id, number, amount_paid_cents, amount_due_cents, status, hosted_invoice_url, created_at").eq("technician_id", tech.id).order("created_at", { ascending: false }).limit(24),
    supabase.from("platform_settings").select("key, value").in("key", ["subscription_price_cents", "subscription_enforced"]),
  ]);
  const sub = subRow as Sub | null;
  const price = Number(settings?.find((s) => s.key === "subscription_price_cents")?.value ?? 500);
  const enforced = settings?.find((s) => s.key === "subscription_enforced")?.value === true;
  const configured = stripeConfigured();

  if (!sub) {
    return (
      <div className="mx-auto max-w-2xl">
        <BackLink href="/pro/profile">Profile</BackLink>
        <PageTitle title="Subscription" />
        <p className="rounded-card border border-line bg-surface p-5 text-sm">Your one-month free trial starts the day your profile is approved. After that, Pretty Please Pro is {formatCents(price)}/month.</p>
      </div>
    );
  }

  const live = Boolean(sub.stripe_subscription_id) && sub.status !== "expired";
  const trialLeft = sub.status === "trialing" || (sub.status === "cancelled" && sub.stripe_status === "trialing") ? daysLeft(sub.trial_ends_at) : 0;
  const myPrice = live && sub.price_cents ? sub.price_cents : price;
  const nextCharge = live && !sub.cancel_at_period_end ? (sub.stripe_status === "trialing" ? sub.trial_ends_at : sub.current_period_end) : null;
  const endsAt = sub.status === "cancelled" ? (sub.stripe_status === "trialing" ? sub.trial_ends_at : sub.current_period_end) : null;
  const chargeToday = Boolean(sub.stripe_subscription_id) || !sub.trial_ends_at || Date.parse(sub.trial_ends_at) < Date.now() + 49 * 3_600_000;
  const bookable = subscriptionAllowsBooking(sub);

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <div>
        <BackLink href="/pro/profile">Profile</BackLink>
        <PageTitle title="Subscription" subtitle={`Pretty Please Pro · ${formatCents(myPrice)}/month`} />
      </div>
      {done && DONE[done] ? <p role="status" className="rounded-card border border-success/30 bg-[#E4F0E8] px-4 py-3 text-sm text-[#2C5A40]">{DONE[done]}</p> : null}
      {checkout === "cancelled" ? <p role="status" className="rounded-card border border-line bg-surface px-4 py-3 text-sm">You didn&apos;t finish checkout, so nothing changed and nothing was charged.</p> : null}

      <section aria-labelledby="plan-title" className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="plan-title" className="text-lg font-semibold">Your plan</h2>
          <span className={`rounded-full px-3 py-1 text-sm font-medium ${TONE[sub.status]}`}>{SUBSCRIPTION_STATUS_LABEL[sub.status]}</span>
        </div>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-ink-muted">Free trial started</dt><dd className="font-medium">{exact(sub.trial_started_at)}</dd></div>
          <div>
            <dt className="text-ink-muted">Free trial {sub.trial_ends_at && Date.parse(sub.trial_ends_at) < Date.now() ? "ended" : "ends"}</dt>
            <dd className="font-medium">{exact(sub.trial_ends_at)}</dd>
            {trialLeft ? <dd className="text-ink-muted">{trialLeft} {trialLeft === 1 ? "day" : "days"} left</dd> : null}
          </div>
          <div><dt className="text-ink-muted">Price after the trial</dt><dd className="font-medium">{formatCents(myPrice)} per month</dd></div>
          <div>
            <dt className="text-ink-muted">{nextCharge ? "Next charge" : endsAt ? "Plan ends" : "Card"}</dt>
            <dd className="font-medium">
              {nextCharge ? `${formatCents(myPrice)} on ${formatDate(nextCharge)}` : endsAt ? formatDate(endsAt) : sub.card_last4 ? "" : "No card added"}
            </dd>
            {sub.card_last4 ? (
              <dd className="flex items-center gap-1.5 text-ink-muted"><CreditCard aria-hidden className="size-4" />{(sub.card_brand ?? "Card").replace(/^\w/, (c) => c.toUpperCase())} ending {sub.card_last4}</dd>
            ) : null}
          </div>
        </dl>

        {sub.status === "grace" ? (
          <p className="rounded-xl bg-[#FBF0DC] px-3 py-2 text-sm text-[#7A4F12]">Your last payment didn&apos;t go through. Update your card by {formatDate(sub.grace_ends_at)} to keep taking new bookings. Stripe tries the payment again automatically.</p>
        ) : sub.status === "past_due" ? (
          <p className="rounded-xl bg-[#FBEDEF] px-3 py-2 text-sm text-[#8A2635]">Your payment is past due{enforced ? ", so new clients can't book you right now" : ""}. Update your card and Stripe will try again.</p>
        ) : null}

        <p className="text-sm">
          {enforced
            ? bookable
              ? "You're taking new bookings."
              : "New clients can't book you until you subscribe. Your upcoming appointments go ahead as planned."
            : "Pro is free during our pilot: subscribing is optional for now, and you keep taking bookings either way. We'll tell you before that changes."}
        </p>

        {!configured ? (
          <p className="text-sm text-ink-muted">Billing isn&apos;t set up on this site yet.</p>
        ) : !live ? (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-ink-muted">
              {chargeToday
                ? `You'll add a card with Stripe. It's charged ${formatCents(price)} today, then every month until you cancel.`
                : `You'll add a card with Stripe. You won't be charged until your trial ends on ${formatDate(sub.trial_ends_at)}; then it's ${formatCents(price)} every month until you cancel. Cancel any time before then and you pay nothing.`}
            </p>
            <ActionButton action={subscribe} pendingLabel="Opening secure checkout…">
              {sub.status === "expired" ? "Subscribe" : "Add a card and subscribe"}
            </ActionButton>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-2 sm:flex-row">
              <ActionButton action={updateCard} variant="secondary" pendingLabel="Opening…">Update card</ActionButton>
              {sub.cancel_at_period_end ? (
                <ActionButton action={changeRenewal.bind(null, true)} pendingLabel="Saving…">Turn renewal back on</ActionButton>
              ) : (
                <ActionButton action={changeRenewal.bind(null, false)} variant="secondary" pendingLabel="Saving…">Cancel renewal</ActionButton>
              )}
            </div>
            {!sub.cancel_at_period_end ? <p className="text-xs text-ink-muted">Cancelling stops future charges. Your plan stays active until {formatDate(nextCharge)}.</p> : null}
          </div>
        )}
      </section>

      <section aria-labelledby="invoices-title" className="rounded-card border border-line bg-surface p-5">
        <h2 id="invoices-title" className="mb-3 font-semibold">Payment history</h2>
        {invoices?.length ? (
          <ul className="divide-y divide-line text-sm">
            {invoices.map((i) => (
              <li key={i.stripe_invoice_id} className="flex items-center justify-between gap-3 py-2.5">
                <span>
                  {formatDate(i.created_at)}
                  <span className="block text-xs text-ink-muted">{i.number ?? "Invoice"} · {i.status === "paid" ? "Paid" : i.status === "open" ? "Payment failed" : i.status}</span>
                </span>
                <span className="flex items-center gap-3">
                  <span className="font-medium tabular-nums">{formatCents(i.status === "paid" ? i.amount_paid_cents : i.amount_due_cents)}</span>
                  {i.hosted_invoice_url ? (
                    <a href={i.hosted_invoice_url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 font-medium text-blush-strong underline-offset-4 hover:underline">
                      <Receipt aria-hidden className="size-4" />View<span className="sr-only"> invoice {i.number}</span>
                    </a>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-muted">No payments yet.</p>
        )}
      </section>

      <section aria-labelledby="policy-title" className="text-sm">
        <h2 id="policy-title" className="mb-1 font-semibold">If your subscription ends</h2>
        <p className="text-ink-muted">{EXPIRY_POLICY}</p>
        <p className="mt-2 text-ink-muted">Questions about a charge? <Link href="/report" className="font-medium text-blush-strong underline-offset-4 hover:underline">Contact Pretty Please</Link>.</p>
      </section>
    </div>
  );
}
