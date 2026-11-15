import Link from "next/link";
import { CheckCircle2, CircleAlert, Landmark } from "lucide-react";
import { CARD_DISCLOSURE, cardFeeCents, formatCents, type FeeSnapshot } from "@pp/core";
import { openPayoutDashboard, setCardPayments, startPayouts } from "@/app/payment-actions";
import { ActionButton } from "@/components/payments/payment-controls";
import { BackLink } from "@/components/pro/back-link";
import { PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { getMyTechnician } from "@/lib/pro";
import { stripeConfigured } from "@/lib/stripe";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Card payments and payouts" };

const DONE: Record<string, string> = {
  returned: "Thanks. Stripe has your details.",
  cards_on: "Card payments are on. New bookings are paid in the app.",
  cards_off: "Card payments are off. New bookings are paid to you directly.",
};

const REQUIREMENT: Record<string, string> = {
  external_account: "your bank account for payouts",
  "tos_acceptance.date": "accepting Stripe's terms",
  "individual.verification.document": "a photo ID",
};
const describeDue = (key: string) => REQUIREMENT[key] ?? (key.includes("dob") ? "your date of birth" : key.includes("ssn") ? "the last 4 of your SSN" : key.replace(/[._]/g, " "));

export default async function PayoutsPage({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const viewer = await requireViewer("/pro/payouts");
  const tech = (await getMyTechnician(viewer.id))!;
  const { done } = await searchParams;
  const supabase = await createClient();
  const [{ data: account }, { data: settings }] = await Promise.all([
    supabase.from("stripe_accounts").select("charges_enabled, payouts_enabled, details_submitted, requirements_due").eq("technician_id", tech.id).maybeSingle(),
    supabase.from("platform_settings").select("key, value").in("key", ["card_payments_enabled", "platform_fee_bps", "processing_fee_bps", "processing_fee_fixed_cents"]),
  ]);
  const get = (k: string) => settings?.find((s) => s.key === k)?.value;
  const open = get("card_payments_enabled") === true;
  const fee: FeeSnapshot = { platform_bps: Number(get("platform_fee_bps") ?? 0), processing_bps: Number(get("processing_fee_bps") ?? 290), processing_fixed_cents: Number(get("processing_fee_fixed_cents") ?? 30) };
  const example = 5500;
  const configured = stripeConfigured();
  const ready = Boolean(account?.charges_enabled);
  const due = (account?.requirements_due ?? []) as string[];
  const approved = tech.status === "approved";

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <div>
        <BackLink href="/pro/profile">Profile</BackLink>
        <PageTitle title="Card payments and payouts" subtitle="Let clients pay by card when they book. Stripe sends the money to your bank." />
      </div>
      {done && DONE[done] ? (
        <p role="status" className="rounded-card border border-success/30 bg-[#E4F0E8] px-4 py-3 text-sm text-[#2C5A40]">{DONE[done]}</p>
      ) : null}

      <section aria-labelledby="status-title" className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5">
        <div className="flex items-start gap-3">
          <span className={`grid size-10 shrink-0 place-items-center rounded-full ${ready ? "bg-[#E4F0E8] text-[#2C5A40]" : "bg-blush-tint text-blush-strong"}`}>
            {ready ? <CheckCircle2 aria-hidden className="size-5" /> : account ? <CircleAlert aria-hidden className="size-5" /> : <Landmark aria-hidden className="size-5" />}
          </span>
          <div>
            <h2 id="status-title" className="font-semibold">
              {ready ? "Payouts are set up" : account?.details_submitted ? "Stripe needs a bit more" : account ? "Finish setting up payouts" : "Set up payouts"}
            </h2>
            <p className="text-sm text-ink-muted">
              {ready
                ? account?.payouts_enabled ? "Card payments go to your Stripe account and pay out to your bank automatically." : "You can take card payments. Payouts start once Stripe finishes checking your bank details."
                : account
                  ? due.length ? `Stripe still needs ${due.map(describeDue).join(", ")}.` : "Stripe is checking your details. This usually takes a few minutes."
                  : "Stripe, our payment partner, checks your identity and collects your bank account. It takes about 5 minutes. Pretty Please never sees your bank or ID details."}
            </p>
          </div>
        </div>
        {!configured ? (
          <p className="text-sm text-ink-muted">Card payments aren&apos;t set up on this site yet.</p>
        ) : !approved ? (
          <p className="text-sm text-ink-muted">You can set up payouts once your profile is approved.</p>
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row">
            {!ready || due.length ? <ActionButton action={startPayouts} pendingLabel="Opening Stripe…">{account ? "Continue with Stripe" : "Set up payouts with Stripe"}</ActionButton> : null}
            {account?.details_submitted ? <ActionButton action={openPayoutDashboard} variant="secondary" pendingLabel="Opening…">Open Stripe dashboard</ActionButton> : null}
          </div>
        )}
      </section>

      {ready ? (
        <section aria-labelledby="cards-title" className="flex flex-col gap-3 rounded-card border border-line bg-surface p-5">
          <h2 id="cards-title" className="font-semibold">Take card payments in the app</h2>
          {!open ? (
            <p className="text-sm text-ink-muted">Card payments open to everyone soon. Until then, clients keep paying you directly.</p>
          ) : (
            <>
              <p className="text-sm">
                {tech.cardPayments
                  ? "On. Clients pay the deposit (or the full price, if your service has no deposit) by card after you accept. Bookings confirm when they pay."
                  : "Off. Clients pay you directly, as in the pilot."}
              </p>
              <ActionButton action={setCardPayments.bind(null, !tech.cardPayments)} variant={tech.cardPayments ? "secondary" : "primary"} pendingLabel="Saving…">
                {tech.cardPayments ? "Turn off card payments" : "Turn on card payments"}
              </ActionButton>
              <p className="text-xs text-ink-muted">Changes apply to new bookings. Existing bookings keep the way they were paid.</p>
            </>
          )}
        </section>
      ) : null}

      <section aria-labelledby="fees-title" className="rounded-card border border-line bg-surface p-5 text-sm">
        <h2 id="fees-title" className="mb-2 font-semibold">Fees</h2>
        <p className="text-ink-muted">{CARD_DISCLOSURE.technician}</p>
        <dl className="mt-3 flex flex-col gap-1">
          <div className="flex justify-between gap-3"><dt>A {formatCents(example)} card payment</dt><dd>{formatCents(example)}</dd></div>
          <div className="flex justify-between gap-3 text-ink-muted">
            <dt>Card processing{fee.platform_bps ? " and Pretty Please fee" : ""} ({((fee.processing_bps + fee.platform_bps) / 100).toFixed(1)}% + {formatCents(fee.processing_fixed_cents)})</dt>
            <dd>−{formatCents(cardFeeCents(example, fee))}</dd>
          </div>
          <div className="flex justify-between gap-3 border-t border-line pt-1 font-medium"><dt>You receive</dt><dd>{formatCents(example - cardFeeCents(example, fee))}</dd></div>
        </dl>
        <p className="mt-3 text-ink-muted">Refunds return the matching part of the fee. Clients never pay a booking fee.</p>
      </section>

      <p className="text-sm">
        <Link href="/pro/earnings" className="font-medium text-blush-strong underline-offset-4 hover:underline">See your earnings</Link>
        {" · "}
        <Link href="/pro/profile/payments" className="font-medium text-blush-strong underline-offset-4 hover:underline">Venmo, Zelle and cash</Link>
      </p>
    </div>
  );
}
