import { auditChanges } from "@pp/core";

const KEY_LABEL: Record<string, string> = {
  approval_status: "Status",
  suspended: "Suspended",
  reason: "Reason",
  status: "Status",
  resolution: "Note",
  note: "Note",
  is_active: "Shown",
  email_domains: "Email domains",
  short_name: "Short name",
  sort_order: "Position",
  default_policy: "Default policy",
  name: "Name",
  city: "City",
  state: "State",
  lat: "Latitude",
  lng: "Longitude",
  subscription_enforced: "Require subscription",
  subscription_price_cents: "Subscription price (cents)",
  trial_length_months: "Trial length (months)",
  trial_reminder_days: "Trial reminder days",
  request_ttl_hours: "Request expiry (hours)",
  payment_ttl_hours: "Payment hold (hours)",
  min_notice_minutes: "Minimum notice (minutes)",
  pilot_off_platform_payments: "Pay technicians directly",
  card_payments_enabled: "Card payments in the app",
  platform_fee_bps: "Pretty Please fee (basis points)",
  processing_fee_bps: "Card processing (basis points)",
  processing_fee_fixed_cents: "Card processing fixed (cents)",
  subscription_grace_days: "Grace period (days)",
  refund_cents: "Refund (cents)",
  paid_cents: "Paid (cents)",
  refunded_cents: "Refunded (cents)",
  trial_ends_at: "Trial ends",
  days: "Days",
};

function show(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (Array.isArray(v)) return v.length ? v.join(", ") : "—";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v).replace(/_/g, " ");
}

/** "Status: submitted → approved" lines for one audit entry. */
export function AuditChanges({ before, after }: { before: Record<string, unknown> | null; after: Record<string, unknown> | null }) {
  const changes = auditChanges(before, after);
  if (!changes.length) return null;
  const isInsert = !before;
  return (
    <ul className="mt-1.5 flex flex-col gap-0.5 text-ink-muted">
      {changes.slice(0, 8).map((c) => (
        <li key={c.key} className="break-words">
          <span className="text-ink">{KEY_LABEL[c.key] ?? c.key.replace(/_/g, " ")}:</span>{" "}
          {isInsert ? show(c.to) : `${show(c.from)} → ${show(c.to)}`}
        </li>
      ))}
    </ul>
  );
}
