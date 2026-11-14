export const APP_ROLES = ["customer", "technician", "admin", "moderator"] as const;
export type AppRole = (typeof APP_ROLES)[number];

/** The two roles a user can switch between in the main app. */
export type ActiveRole = "customer" | "technician";

export const TECHNICIAN_APPROVAL_STATUSES = [
  "draft",
  "submitted",
  "under_review",
  "approved",
  "rejected",
  "suspended",
] as const;
export type TechnicianApprovalStatus = (typeof TECHNICIAN_APPROVAL_STATUSES)[number];

export const SUBSCRIPTION_STATUSES = [
  "trialing",
  "active",
  "past_due",
  "grace",
  "cancelled",
  "expired",
] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export interface BookabilityInput {
  approvalStatus: TechnicianApprovalStatus;
  emailVerified: boolean;
  subscriptionEnforced: boolean;
  subscriptionStatus: SubscriptionStatus | null;
}

/**
 * Whether a technician can receive new public bookings.
 * Licenses are optional by owner decision (Nov 2026) and are not checked here.
 * Mirrors `public.is_technician_bookable` in the database.
 */
export function isBookable(t: BookabilityInput): boolean {
  if (t.approvalStatus !== "approved") return false;
  if (!t.emailVerified) return false;
  if (!t.subscriptionEnforced) return true;
  return t.subscriptionStatus === "trialing" || t.subscriptionStatus === "active" || t.subscriptionStatus === "grace";
}

export const VERIFICATION_BADGES = {
  identity: { label: "Identity Verified", meaning: "Required identity checks completed." },
  license: { label: "License Verified", meaning: "An admin reviewed the professional license details." },
  license_self_reported: {
    label: "License on file",
    meaning: "Self-reported by the technician. Not checked by Pretty Please.",
  },
  student: { label: "Student Verified", meaning: "University email address confirmed." },
  booking: { label: "Verified Booking", meaning: "Written after a completed Pretty Please appointment." },
} as const;
export type VerificationBadge = keyof typeof VERIFICATION_BADGES;
