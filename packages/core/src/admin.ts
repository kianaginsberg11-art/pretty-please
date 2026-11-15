import { z } from "zod";
import { dollarsToCents } from "./technician";

// Reports ------------------------------------------------------------------------

export const REPORT_CATEGORIES = [
  "technician_no_show",
  "customer_no_show",
  "wrong_service_or_price",
  "safety",
  "unsatisfactory_service",
  "payment",
  "inappropriate",
  "spam",
  "other",
] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

export const REPORT_CATEGORY_LABEL: Record<ReportCategory, string> = {
  technician_no_show: "Technician didn't show up",
  customer_no_show: "Client didn't show up",
  wrong_service_or_price: "Wrong service or price",
  safety: "Safety concern",
  unsatisfactory_service: "Unsatisfactory service",
  payment: "Payment problem",
  inappropriate: "Inappropriate content or behavior",
  spam: "Spam or fake profile",
  other: "Something else",
};

export const REPORT_SUBJECTS = ["user", "technician", "review", "message", "conversation", "booking", "portfolio_item"] as const;
export type ReportSubject = (typeof REPORT_SUBJECTS)[number];

/** What people can choose when they report something, in the order shown. */
export const REPORT_CHOICES: Partial<Record<ReportSubject, readonly ReportCategory[]>> = {
  technician: ["spam", "inappropriate", "wrong_service_or_price", "safety", "other"],
  user: ["customer_no_show", "inappropriate", "payment", "safety", "spam", "other"],
  conversation: ["inappropriate", "spam", "payment", "safety", "other"],
  review: ["inappropriate", "spam", "other"],
};

export const REPORT_STATUSES = ["open", "investigating", "resolved", "dismissed"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];
export const REPORT_STATUS_LABEL: Record<ReportStatus, string> = {
  open: "New",
  investigating: "Investigating",
  resolved: "Resolved",
  dismissed: "Dismissed",
};

export const reportSchema = z
  .object({
    subjectType: z.enum(REPORT_SUBJECTS),
    subjectId: z.string().uuid("That link is broken"),
    category: z.enum(REPORT_CATEGORIES, { message: "Choose what's wrong" }),
    details: z.string().trim().max(2000, "Use 2,000 characters or fewer"),
  })
  .superRefine((r, ctx) => {
    const allowed = REPORT_CHOICES[r.subjectType];
    if (allowed && !allowed.includes(r.category)) {
      ctx.addIssue({ code: "custom", path: ["category"], message: "Choose what's wrong" });
    }
    if ((r.category === "safety" || r.category === "other") && r.details.length < 10) {
      ctx.addIssue({ code: "custom", path: ["details"], message: "Tell us what happened (a sentence or two)" });
    }
  });

export const reportDecisionSchema = z
  .object({
    status: z.enum(REPORT_STATUSES),
    note: z.string().trim().max(2000),
  })
  .superRefine((d, ctx) => {
    if ((d.status === "resolved" || d.status === "dismissed") && d.note.length < 5) {
      ctx.addIssue({ code: "custom", path: ["note"], message: "Say what was done" });
    }
  });

// Accounts ------------------------------------------------------------------------

export const suspensionSchema = z.object({
  reason: z.string().trim().min(10, "Say why, in a sentence (they'll see this)").max(1000, "Use 1,000 characters or fewer"),
});

export const USER_FILTERS = [
  { key: "all", label: "Everyone" },
  { key: "customers", label: "Clients" },
  { key: "technicians", label: "Technicians" },
  { key: "suspended", label: "Suspended" },
  { key: "staff", label: "Staff" },
  { key: "deleted", label: "Deleted" },
] as const;
export type UserFilter = (typeof USER_FILTERS)[number]["key"];

// Settings ------------------------------------------------------------------------

const wholeNumber = (label: string, min: number, max: number) =>
  z
    .string()
    .trim()
    .transform((v, ctx) => {
      const n = Number(v);
      if (v === "" || !Number.isInteger(n) || n < min || n > max) {
        ctx.addIssue({ code: "custom", message: `${label} must be a whole number from ${min} to ${max}` });
        return z.NEVER;
      }
      return n;
    });

/** Turns "7, 3, 1" into [7, 3, 1] (largest first, no repeats). */
export function parseReminderDays(input: string): number[] | null {
  const parts = input.split(/[\s,]+/).filter(Boolean);
  if (!parts.length) return [];
  const nums = parts.map(Number);
  if (nums.some((n) => !Number.isInteger(n) || n < 1 || n > 60)) return null;
  return [...new Set(nums)].sort((a, b) => b - a);
}

/** "2.9" (percent) → 290 basis points. */
export function percentToBps(label: string, max: number) {
  return z.string().transform((v, ctx) => {
    const t = v.trim().replace(/%$/, "");
    const n = Number(t);
    if (t === "" || !Number.isFinite(n) || n < 0 || n > max || Math.round(n * 100) !== Number((n * 100).toFixed(6))) {
      ctx.addIssue({ code: "custom", message: `${label}: enter a percentage from 0 to ${max}, like 2.9` });
      return z.NEVER;
    }
    return Math.round(n * 100);
  });
}

export const platformSettingsSchema = z.object({
  subscriptionEnforced: z.boolean(),
  subscriptionPrice: z.string().transform((v, ctx) => {
    const c = dollarsToCents(v);
    if (c === null || Number.isNaN(c) || c < 0 || c > 100000) {
      ctx.addIssue({ code: "custom", message: "Enter a monthly price like 5 or 4.99" });
      return z.NEVER;
    }
    return c;
  }),
  trialMonths: wholeNumber("Trial length", 0, 12),
  reminderDays: z.string().transform((v, ctx) => {
    const days = parseReminderDays(v);
    if (days === null) {
      ctx.addIssue({ code: "custom", message: "Use whole days from 1 to 60, separated by commas" });
      return z.NEVER;
    }
    return days;
  }),
  requestTtlHours: wholeNumber("Request expiry", 1, 168),
  paymentTtlHours: wholeNumber("Payment hold", 1, 72),
  minNoticeMinutes: wholeNumber("Minimum notice", 0, 10080),
  cardPaymentsEnabled: z.boolean(),
  platformFeePercent: percentToBps("Pretty Please fee", 30),
  processingFeePercent: percentToBps("Card processing", 10),
  processingFeeFixed: z.string().transform((v, ctx) => {
    const c = dollarsToCents(v);
    if (c === null || Number.isNaN(c) || c < 0 || c > 500) {
      ctx.addIssue({ code: "custom", message: "Enter an amount from 0 to 5, like 0.30" });
      return z.NEVER;
    }
    return c;
  }),
  graceDays: wholeNumber("Grace period", 0, 30),
});
export type PlatformSettings = z.output<typeof platformSettingsSchema>;

/** Maps form fields to platform_settings keys. */
export const SETTING_KEYS = {
  subscriptionEnforced: "subscription_enforced",
  subscriptionPrice: "subscription_price_cents",
  trialMonths: "trial_length_months",
  reminderDays: "trial_reminder_days",
  requestTtlHours: "request_ttl_hours",
  paymentTtlHours: "payment_ttl_hours",
  minNoticeMinutes: "min_notice_minutes",
  cardPaymentsEnabled: "card_payments_enabled",
  platformFeePercent: "platform_fee_bps",
  processingFeePercent: "processing_fee_bps",
  processingFeeFixed: "processing_fee_fixed_cents",
  graceDays: "subscription_grace_days",
} as const satisfies Record<keyof PlatformSettings, string>;

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

const DOMAIN = /^(?=.{3,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;

/** "calpoly.edu, @CalPoly.EDU" → ["calpoly.edu"]; null when one isn't a domain. */
export function parseDomains(input: string): string[] | null {
  const parts = input
    .split(/[\s,]+/)
    .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
    .filter(Boolean);
  if (parts.some((d) => !DOMAIN.test(d))) return null;
  return [...new Set(parts)];
}

const optionalCoord = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === "") return null;
      const n = Number(v);
      if (!Number.isFinite(n) || n < min || n > max) {
        ctx.addIssue({ code: "custom", message: `Enter a ${label} like ${label === "latitude" ? "35.305" : "-120.663"}` });
        return z.NEVER;
      }
      return n;
    });

export const collegeSchema = z
  .object({
    name: z.string().trim().min(3, "Enter the college's full name").max(120),
    shortName: z.string().trim().max(40).transform((v) => (v === "" ? null : v)),
    city: z.string().trim().min(2, "Enter the city").max(80),
    state: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/, "Use the 2-letter state code, like CA"),
    domains: z.string().transform((v, ctx) => {
      const d = parseDomains(v);
      if (d === null) {
        ctx.addIssue({ code: "custom", message: "Use email domains like calpoly.edu, separated by commas" });
        return z.NEVER;
      }
      return d;
    }),
    lat: optionalCoord(-90, 90, "latitude"),
    lng: optionalCoord(-180, 180, "longitude"),
    isActive: z.boolean(),
  })
  .superRefine((c, ctx) => {
    if ((c.lat === null) !== (c.lng === null)) {
      ctx.addIssue({ code: "custom", path: [c.lat === null ? "lat" : "lng"], message: "Enter both coordinates, or neither" });
    }
    if (c.isActive && c.domains.length === 0) {
      ctx.addIssue({ code: "custom", path: ["domains"], message: "Add at least one email domain before turning it on" });
    }
  });

export const categorySchema = z.object({
  name: z.string().trim().min(2, "Name the category").max(40, "Use 40 characters or fewer"),
  sortOrder: wholeNumber("Position", 0, 999),
  isActive: z.boolean(),
});

// Audit log ------------------------------------------------------------------------

export const AUDIT_ACTION_LABEL: Record<string, string> = {
  "technician.set_status": "Changed application status",
  "credential.review": "Reviewed a license",
  "account.suspend": "Suspended account",
  "account.restore": "Restored account",
  "report.set_status": "Updated report",
  "setting.update": "Changed a setting",
  "cancellation_policy.set_default": "Changed default cancellation policy",
  "booking.refund": "Refunded a booking",
  "booking.resolve_dispute": "Settled a dispute",
  "refund.retry": "Retried a refund",
  "subscription.extend_trial": "Extended a free trial",
  "colleges.insert": "Added college",
  "colleges.update": "Edited college",
  "colleges.delete": "Removed college",
  "service_categories.insert": "Added category",
  "service_categories.update": "Edited category",
  "service_categories.delete": "Removed category",
};

export function auditActionLabel(action: string): string {
  return AUDIT_ACTION_LABEL[action] ?? action.replace(/[._]/g, " ");
}

// Internal columns that mean nothing to someone reading the log.
const IGNORED_DIFF_KEYS = new Set(["updated_at", "created_at", "id", "icon", "slug", "is_regulated"]);

/** Fields that changed between two audit snapshots, for a compact "a → b" list. */
export function auditChanges(
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
): { key: string; from: unknown; to: unknown }[] {
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  const out: { key: string; from: unknown; to: unknown }[] = [];
  for (const key of keys) {
    if (IGNORED_DIFF_KEYS.has(key)) continue;
    const from = before?.[key] ?? null;
    const to = after?.[key] ?? null;
    if (JSON.stringify(from) !== JSON.stringify(to)) out.push({ key, from, to });
  }
  return out;
}
