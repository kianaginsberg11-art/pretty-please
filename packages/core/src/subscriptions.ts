/**
 * Technician subscription states. Mirrors public.sync_subscription() and
 * private.subscription_allows_booking() in supabase/migrations/…_subscriptions.sql.
 */

import type { SubscriptionStatus } from "./roles";

export const SUBSCRIPTION_STATUS_LABEL: Record<SubscriptionStatus, string> = {
  trialing: "Free trial",
  active: "Active",
  grace: "Payment failed",
  past_due: "Past due",
  cancelled: "Renewal off",
  expired: "Ended",
};

export interface StripeSubscriptionState {
  stripeStatus: string;
  cancelAtPeriodEnd: boolean;
  /** When the first failed payment happened, if any. */
  paymentFailedAt?: Date | null;
  graceDays: number;
  now?: Date;
}

/** Our status for a Stripe subscription. */
export function mapSubscriptionStatus(s: StripeSubscriptionState, current: SubscriptionStatus = "trialing"): SubscriptionStatus {
  const now = s.now ?? new Date();
  switch (s.stripeStatus) {
    case "trialing":
      return s.cancelAtPeriodEnd ? "cancelled" : "trialing";
    case "active":
      return s.cancelAtPeriodEnd ? "cancelled" : "active";
    case "past_due": {
      const failed = s.paymentFailedAt ?? now;
      return failed.getTime() + s.graceDays * 86_400_000 > now.getTime() ? "grace" : "past_due";
    }
    case "unpaid":
    case "paused":
      return "past_due";
    case "canceled":
    case "incomplete_expired":
      return "expired";
    default:
      return current;
  }
}

export interface SubscriptionLike {
  status: SubscriptionStatus;
  trial_ends_at: string | null;
  current_period_end: string | null;
  stripe_status?: string | null;
}

/** Whether the technician keeps taking new bookings when enforcement is on. */
export function subscriptionAllowsBooking(s: SubscriptionLike | null, now: number = Date.now()): boolean {
  if (!s) return false;
  switch (s.status) {
    case "trialing":
      return (s.trial_ends_at ? Date.parse(s.trial_ends_at) > now : false) || s.stripe_status === "trialing";
    case "active":
    case "grace":
      return true;
    case "cancelled": {
      const end = s.current_period_end ?? s.trial_ends_at;
      return end ? Date.parse(end) > now : false;
    }
    default:
      return false;
  }
}

/** Whole days left, rounded up; 0 once it's over. */
export function daysLeft(iso: string | null, now: number = Date.now()): number {
  if (!iso) return 0;
  return Math.max(0, Math.ceil((Date.parse(iso) - now) / 86_400_000));
}

/** What happens when a subscription ends, as promised on the subscription page. */
export const EXPIRY_POLICY =
  "If your subscription ends, your profile, reviews, booking history and upcoming appointments all stay. New clients can't book you until you renew, and renewing picks up right where you left off.";
