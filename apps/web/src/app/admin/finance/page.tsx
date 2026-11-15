import Link from "next/link";
import { Download } from "lucide-react";
import { SUBSCRIPTION_STATUSES, SUBSCRIPTION_STATUS_LABEL, formatCents } from "@pp/core";
import { RangeFilter } from "@/components/admin/range-filter";
import { buttonClass } from "@/components/ui/button";
import { PageTitle } from "@/components/ui/states";
import { parseRange, type RangeParams } from "@/lib/admin-range";
import { formatDateTime } from "@/lib/format";
import { stripeConfigured } from "@/lib/stripe";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Finance" };

type F = Record<string, number | Record<string, number>>;
const pct = (a: number, b: number) => (b && a <= b ? `${Math.round((a / b) * 100)}%` : "—");

export default async function FinancePage({ searchParams }: { searchParams: Promise<RangeParams> }) {
  const sp = await searchParams;
  const { today, custom, days, fromIso, toIso } = parseRange(sp);
  const supabase = await createClient();
  const { data: colleges } = await supabase.from("colleges").select("id, name, short_name").order("name");
  const college = colleges?.find((c) => c.id === sp.college)?.id ?? null;
  const [{ data, error }, { data: problems }, { data: settings }] = await Promise.all([
    supabase.rpc("admin_finance", { p_from: fromIso, p_to: toIso, p_college: college }),
    supabase.rpc("admin_payment_problems"),
    supabase.from("platform_settings").select("key, value").in("key", ["card_payments_enabled", "subscription_enforced"]),
  ]);
  const f = (data ?? {}) as F;
  const n = (k: string) => Number(f[k] ?? 0);
  const subs = (f.subscriptions ?? {}) as Record<string, number>;
  const on = (k: string) => settings?.find((s) => s.key === k)?.value === true;
  const query = new URLSearchParams(Object.entries(sp).filter(([, v]) => typeof v === "string" && v) as [string, string][]).toString();

  const groups = [
    {
      title: "Card payments",
      items: [
        { label: "Collected", value: formatCents(n("gross_cents")), note: `${n("charges")} payments · ${n("deposits")} deposits · ${n("balances")} balances` },
        { label: "Refunded", value: formatCents(n("refunds_cents")), note: n("pending_refunds") ? `${n("pending_refunds")} refunds (${formatCents(n("pending_refunds_cents"))}) on their way` : "None waiting" },
        { label: "Fees kept", value: formatCents(n("fees_cents")), note: "Card processing and Pretty Please fees, net of refunds" },
        { label: "Paid to technicians", value: formatCents(n("technician_net_cents")) },
        { label: "Card vs direct bookings", value: `${n("card_bookings")} / ${n("off_platform_bookings")}`, note: `${pct(n("card_bookings"), n("card_bookings") + n("off_platform_bookings"))} paid by card` },
        { label: "Checkouts that failed", value: String(n("failed_checkouts")) },
        { label: "Technicians taking cards", value: String(n("connected_accounts")), note: "Right now" },
      ],
    },
    {
      title: "Subscriptions",
      items: [
        { label: "Monthly recurring revenue", value: formatCents(n("mrr_cents")), note: "Active and in grace, right now" },
        { label: "Subscription revenue", value: formatCents(n("subscription_revenue_cents")), note: "Invoices paid in these dates" },
        { label: "Trials converted", value: `${n("trials_converted")} of ${n("trials_ended")}`, note: `${pct(n("trials_converted"), n("trials_ended"))} of trials that ended in these dates` },
        { label: "Trialing with a card", value: String(n("trialing_with_card")), note: "Will convert at trial end" },
      ],
    },
  ];

  return (
    <>
      <PageTitle
        title="Finance"
        subtitle={`Card payments are ${on("card_payments_enabled") ? "on" : "off"}${stripeConfigured() ? "" : " (Stripe keys not set)"}. Subscription enforcement is ${on("subscription_enforced") ? "on" : "off"}. Demo accounts are left out.`}
        action={
          <a href={`/admin/finance/export?${query}`} className={buttonClass("secondary", "md", "px-4")}>
            <Download aria-hidden className="size-4" />
            Payments CSV
          </a>
        }
      />
      <RangeFilter action="/admin/finance" today={today} custom={custom} days={days} from={sp.from} to={sp.to} college={college} colleges={colleges ?? []} />
      {error ? (
        <p role="alert" className="text-sm text-danger">Couldn&apos;t load finance numbers.</p>
      ) : (
        <div className="flex flex-col gap-8">
          {problems?.length ? (
            <section aria-labelledby="problems-title" className="rounded-card border border-warning/40 bg-[#FBF0DC] p-5 text-[#7A4F12]">
              <h2 id="problems-title" className="mb-2 font-semibold">Refunds that need a look</h2>
              <ul className="flex flex-col gap-2 text-sm">
                {(problems as { refund_id: string; booking_id: string; amount_cents: number; status: string; failure_message: string | null; created_at: string; service: string; customer: string }[]).map((p) => (
                  <li key={p.refund_id}>
                    <Link href={`/admin/bookings/${p.booking_id}`} className="font-medium underline underline-offset-4">{formatCents(p.amount_cents)} to {p.customer} · {p.service}</Link>
                    <span className="block">{p.status === "failed" ? `Failed: ${p.failure_message ?? "Stripe refused it"}` : "Still processing"} · {formatDateTime(p.created_at)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {groups.map((g) => (
            <section key={g.title} aria-labelledby={`g-${g.title}`}>
              <h2 id={`g-${g.title}`} className="mb-3 text-sm font-semibold text-ink-muted">{g.title}</h2>
              <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {g.items.map((i) => (
                  <div key={i.label} className="rounded-card border border-line bg-surface p-4">
                    <dt className="text-sm text-ink-muted">{i.label}</dt>
                    <dd className="mt-1 font-display text-3xl font-semibold tabular-nums">{i.value}</dd>
                    {i.note ? <dd className="text-xs text-ink-muted">{i.note}</dd> : null}
                  </div>
                ))}
              </dl>
            </section>
          ))}
          <section aria-labelledby="sub-status-title">
            <h2 id="sub-status-title" className="mb-3 text-sm font-semibold text-ink-muted">Technician plans right now</h2>
            <ul className="flex flex-wrap gap-2">
              {SUBSCRIPTION_STATUSES.map((st) => (
                <li key={st}>
                  <Link href={`/admin/subscriptions?status=${st}`} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm hover:bg-surface-muted">
                    {SUBSCRIPTION_STATUS_LABEL[st]} <span className="font-semibold tabular-nums">{subs[st] ?? 0}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </>
  );
}
