import Link from "next/link";
import { SUBSCRIPTION_STATUSES, SUBSCRIPTION_STATUS_LABEL, daysLeft, formatCents, type SubscriptionStatus } from "@pp/core";
import { ExtendTrialForm } from "@/components/admin/trial-form";
import { EmptyState, PageTitle } from "@/components/ui/states";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { BadgeCheck } from "lucide-react";

export const metadata = { title: "Subscriptions" };

interface Row {
  technician_id: string;
  user_id: string;
  display_name: string;
  email: string;
  status: SubscriptionStatus;
  trial_started_at: string | null;
  trial_ends_at: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  card_last4: string | null;
  price_cents: number | null;
  payment_failed_at: string | null;
  trial_extended_days: number;
  paid_cents: number;
  total: number;
}

export default async function AdminSubscriptionsPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string; done?: string }> }) {
  const sp = await searchParams;
  const status = SUBSCRIPTION_STATUSES.includes(sp.status as SubscriptionStatus) ? (sp.status as SubscriptionStatus) : null;
  const page = Math.max(1, Number(sp.page) || 1);
  const supabase = await createClient();
  const [{ data }, { data: settings }] = await Promise.all([
    supabase.rpc("admin_subscriptions", { p_status: status, p_limit: 50, p_offset: (page - 1) * 50 }),
    supabase.from("platform_settings").select("key, value").in("key", ["subscription_enforced", "subscription_price_cents", "max_trial_extension_days"]),
  ]);
  const rows = (data ?? []) as Row[];
  const total = Number(rows[0]?.total ?? 0);
  const get = (k: string) => settings?.find((s) => s.key === k)?.value;
  const tabs: { key: SubscriptionStatus | null; label: string }[] = [{ key: null, label: "All" }, ...SUBSCRIPTION_STATUSES.map((s) => ({ key: s, label: SUBSCRIPTION_STATUS_LABEL[s] }))];

  return (
    <>
      <PageTitle
        title="Subscriptions"
        subtitle={`${formatCents(Number(get("subscription_price_cents") ?? 500))}/month for new subscriptions. Enforcement is ${get("subscription_enforced") === true ? "on" : "off"}; change both in Settings. Trials can be extended by up to ${Number(get("max_trial_extension_days") ?? 60)} days in total.`}
      />
      {sp.done === "extended" ? <p role="status" className="mb-4 rounded-card border border-success/30 bg-[#E4F0E8] px-4 py-3 text-sm text-[#2C5A40]">Trial extended. The technician has been told.</p> : null}
      <nav aria-label="Filter by status" className="mb-4 flex flex-wrap gap-2">
        {tabs.map((t) => (
          <Link
            key={t.label}
            href={t.key ? `/admin/subscriptions?status=${t.key}` : "/admin/subscriptions"}
            aria-current={t.key === status ? "page" : undefined}
            className={`min-h-11 rounded-none border px-4 py-2 text-sm font-medium ${t.key === status ? "border-ink bg-ink text-white" : "border-line bg-surface hover:bg-surface-muted"}`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {rows.length ? (
        <ul className="flex flex-col gap-3">
          {rows.map((r) => {
            const trial = r.status === "trialing" || (r.status === "expired" && !r.card_last4);
            return (
              <li key={r.technician_id} className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link href={`/admin/users/${r.user_id}`} className="font-medium underline-offset-4 hover:underline">{r.display_name}</Link>
                    <p className="truncate text-sm text-ink-muted">{r.email}</p>
                  </div>
                  <span className="rounded-none bg-surface-muted px-3 py-1 text-sm font-medium">{SUBSCRIPTION_STATUS_LABEL[r.status]}</span>
                </div>
                <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                  <div><dt className="text-ink-muted">Trial ends</dt><dd>{formatDate(r.trial_ends_at)}{r.status === "trialing" ? ` (${daysLeft(r.trial_ends_at)}d)` : ""}{r.trial_extended_days ? ` · +${r.trial_extended_days}d` : ""}</dd></div>
                  <div><dt className="text-ink-muted">Card</dt><dd>{r.card_last4 ? `•••• ${r.card_last4}` : "None"}</dd></div>
                  <div><dt className="text-ink-muted">{r.cancel_at_period_end ? "Ends" : "Renews"}</dt><dd>{formatDate(r.current_period_end)}</dd></div>
                  <div><dt className="text-ink-muted">Paid so far</dt><dd>{formatCents(Number(r.paid_cents))}{r.payment_failed_at ? ` · failed ${formatDate(r.payment_failed_at)}` : ""}</dd></div>
                </dl>
                {trial ? <ExtendTrialForm technicianId={r.technician_id} name={r.display_name} /> : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon={BadgeCheck} title="Nothing here" body={status ? `No technicians are in “${SUBSCRIPTION_STATUS_LABEL[status]}” right now.` : "Trials start when technicians are approved."} />
      )}
      {total > page * 50 ? (
        <p className="mt-4"><Link className="font-medium underline underline-offset-4" href={`/admin/subscriptions?${status ? `status=${status}&` : ""}page=${page + 1}`}>Next page</Link></p>
      ) : null}
    </>
  );
}
