import { CancellationDefaultForm, PlatformSettingsForm, type PlatformValues } from "@/components/admin/settings-forms";
import { SettingsTabs } from "@/components/admin/settings-tabs";
import { PageTitle } from "@/components/ui/states";
import { formatDateTime } from "@/lib/format";
import { stripeConfigured } from "@/lib/stripe";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Settings" };

export default async function AdminSettingsPage() {
  const supabase = await createClient();
  const [{ data: settings }, { data: policies }] = await Promise.all([
    supabase.from("platform_settings").select("key, value, updated_at, updated_by"),
    supabase.from("cancellation_policies").select("id, name, description, free_until_hours, is_default").order("free_until_hours"),
  ]);
  const s = new Map((settings ?? []).map((r) => [r.key, r.value as unknown]));
  const num = (k: string, fallback: number) => (typeof s.get(k) === "number" ? (s.get(k) as number) : fallback);
  const initial: PlatformValues = {
    subscriptionEnforced: s.get("subscription_enforced") === true,
    subscriptionPrice: (num("subscription_price_cents", 500) / 100).toFixed(2).replace(/\.00$/, ""),
    trialMonths: String(num("trial_length_months", 1)),
    reminderDays: ((s.get("trial_reminder_days") as number[] | undefined) ?? [7, 3, 1]).join(", "),
    requestTtlHours: String(num("request_ttl_hours", 24)),
    paymentTtlHours: String(num("payment_ttl_hours", 12)),
    minNoticeMinutes: String(num("min_notice_minutes", 120)),
    cardPaymentsEnabled: s.get("card_payments_enabled") === true,
    platformFeePercent: String(num("platform_fee_bps", 0) / 100),
    processingFeePercent: String(num("processing_fee_bps", 290) / 100),
    processingFeeFixed: (num("processing_fee_fixed_cents", 30) / 100).toFixed(2),
    graceDays: String(num("subscription_grace_days", 7)),
  };
  const lastChange = (settings ?? []).filter((r) => r.updated_by).sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];

  return (
    <>
      <PageTitle title="Settings" subtitle={lastChange ? `Last changed ${formatDateTime(lastChange.updated_at)}. Every change is in the audit log.` : "Every change is recorded in the audit log."} />
      <SettingsTabs current="/admin/settings" />
      <div className="flex max-w-3xl flex-col gap-10">
        <PlatformSettingsForm initial={initial} stripeReady={stripeConfigured()} />
        <section>
          <h2 className="mb-1 font-semibold">Default cancellation policy</h2>
          <p className="mb-4 text-sm text-ink-muted">New technicians start with this. They can pick another in their settings.</p>
          <CancellationDefaultForm policies={policies ?? []} current={(policies ?? []).find((p) => p.is_default)?.id ?? null} />
        </section>
      </div>
    </>
  );
}
