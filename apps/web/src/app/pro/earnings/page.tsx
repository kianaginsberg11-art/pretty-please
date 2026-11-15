import Link from "next/link";
import { Download, Wallet } from "lucide-react";
import { PAYMENT_KIND_LABEL, PAYMENT_STATUS_LABEL, formatCents } from "@pp/core";
import { BackLink } from "@/components/pro/back-link";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { loadEarnings } from "@/lib/earnings";
import { formatDate, formatDateTime } from "@/lib/format";
import { PERIODS, periodRange } from "@/lib/periods";
import { getMyTechnician } from "@/lib/pro";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Earnings" };

const PAYOUT_STATUS: Record<string, string> = { paid: "Paid out", pending: "On its way", in_transit: "On its way", failed: "Failed", canceled: "Cancelled" };

export default async function EarningsPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const viewer = await requireViewer("/pro/earnings");
  const tech = (await getMyTechnician(viewer.id))!;
  const period = periodRange((await searchParams).period, tech.timezone);
  const { totals, rows, payouts } = await loadEarnings(tech.id, period.from, period.to);
  const supabase = await createClient();
  const { data: account } = await supabase.from("stripe_accounts").select("charges_enabled, payouts_enabled").eq("technician_id", tech.id).maybeSingle();

  const tiles = [
    { label: "Card payments", value: formatCents(totals.gross_cents), note: `${totals.payments} ${totals.payments === 1 ? "payment" : "payments"}` },
    { label: "Refunds", value: totals.refunds_cents ? `−${formatCents(totals.refunds_cents)}` : formatCents(0), note: totals.pending_refunds_cents ? `${formatCents(totals.pending_refunds_cents)} on its way` : "Sent back to clients" },
    { label: "Fees", value: totals.fees_cents ? `−${formatCents(totals.fees_cents)}` : formatCents(0), note: "Card processing" },
    { label: "Your earnings", value: formatCents(totals.net_cents), note: `${totals.completed_paid} completed paid ${totals.completed_paid === 1 ? "appointment" : "appointments"}` },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <BackLink href="/pro/profile">Profile</BackLink>
        <PageTitle
          title="Earnings"
          subtitle="From card payments taken in the app. Payments clients make to you directly aren't included."
          action={
            rows.length ? (
              <a href={`/pro/earnings/export?period=${period.key}`} className={buttonClass("secondary", "md", "px-4")}>
                <Download aria-hidden className="size-4" />
                Download CSV
              </a>
            ) : null
          }
        />
      </div>

      <nav aria-label="Period" className="flex flex-wrap gap-2">
        {PERIODS.map((p) => (
          <Link
            key={p.key}
            href={`/pro/earnings?period=${p.key}`}
            aria-current={p.key === period.key ? "page" : undefined}
            className={`min-h-11 rounded-full border px-4 py-2 text-sm font-medium ${p.key === period.key ? "border-ink bg-ink text-white" : "border-line bg-surface hover:bg-surface-muted"}`}
          >
            {p.label}
          </Link>
        ))}
      </nav>

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-card border border-line bg-surface p-4">
            <dt className="text-sm text-ink-muted">{t.label}</dt>
            <dd className="mt-1 font-display text-3xl font-semibold tabular-nums">{t.value}</dd>
            <dd className="text-xs text-ink-muted">{t.note}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <section aria-labelledby="payments-title">
          <h2 id="payments-title" className="mb-3 text-lg font-semibold">Payments · {period.label.toLowerCase()}</h2>
          {rows.length ? (
            <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
              {rows.map((r) => (
                <li key={r.id}>
                  <Link href={`/pro/bookings/${r.booking_id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-muted">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{r.client} · {r.service}</span>
                      <span className="block text-sm text-ink-muted">{PAYMENT_KIND_LABEL[r.kind]} · {formatDateTime(r.succeeded_at)}{r.status !== "succeeded" && r.kind !== "refund" ? ` · ${PAYMENT_STATUS_LABEL[r.status]}` : ""}</span>
                    </span>
                    <span className="text-right tabular-nums">
                      <span className="block font-medium">{r.kind === "refund" ? "−" : ""}{formatCents(r.amount_cents)}</span>
                      <span className="block text-xs text-ink-muted">{r.kind === "refund" ? "fee returned" : "fee"} {formatCents(r.application_fee_cents)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={Wallet} title="No card payments yet" body={account?.charges_enabled ? "Card payments from your clients will show here." : "Set up payouts to let clients pay by card when they book."} />
          )}
        </section>
        <section aria-labelledby="payouts-title" className="flex flex-col gap-3">
          <h2 id="payouts-title" className="text-lg font-semibold">Payouts to your bank</h2>
          {account ? (
            <>
              <p className="text-sm text-ink-muted">
                {account.payouts_enabled ? "Stripe pays out your balance automatically, usually within 2 business days of each payment." : "Payouts start once Stripe finishes checking your bank details."}
              </p>
              {payouts.length ? (
                <ul className="divide-y divide-line rounded-card border border-line bg-surface">
                  {payouts.map((p) => (
                    <li key={p.stripe_payout_id} className="flex justify-between gap-3 px-4 py-3 text-sm">
                      <span>{PAYOUT_STATUS[p.status] ?? p.status}<span className="block text-xs text-ink-muted">{p.arrival_date ? `Arrives ${formatDate(p.arrival_date)}` : ""}</span></span>
                      <span className="font-medium tabular-nums">{formatCents(p.amount_cents)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-card border border-dashed border-line p-4 text-sm text-ink-muted">No payouts yet.</p>
              )}
            </>
          ) : (
            <p className="text-sm text-ink-muted">You haven&apos;t set up payouts.</p>
          )}
          <Link href="/pro/payouts" className="text-sm font-medium text-blush-strong underline-offset-4 hover:underline">Payout settings</Link>
        </section>
      </div>
    </div>
  );
}
