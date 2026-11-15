import type { ReportCategory } from "./admin";

export const PAYMENT_METHODS = ["venmo", "zelle", "cash_app", "paypal", "apple_cash", "cash", "other"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  venmo: "Venmo",
  zelle: "Zelle",
  cash_app: "Cash App",
  paypal: "PayPal",
  apple_cash: "Apple Cash",
  cash: "Cash",
  other: "Other",
};

/** Pilot payment wording, as agreed in the planning package. */
export const PILOT_DISCLOSURE = {
  short:
    "Payment is arranged directly with your technician during our pilot. Pretty Please doesn't process, hold or refund this payment.",
  full:
    "During the Pretty Please pilot, you pay your technician directly using a method you both agree on. Pretty Please does not process, hold, guarantee or refund these payments, and charges no booking fee. Confirm the price and payment method in your messages before your appointment. Any payment usernames shown are provided by the technician and are not verified by Pretty Please. If something goes wrong, use Report an Issue and we'll help where we can.",
  technician:
    "During the pilot, you collect payment directly from your clients. Pretty Please doesn't process payments, issue refunds or take a fee on these appointments. Please honor the price shown on the booking and your stated cancellation policy.",
} as const;

/** True when a client cancelling now is inside the free-cancellation window. */
export function isLateCancellation(startsAt: string | number | Date, freeUntilHours: number, now: number = Date.now()): boolean {
  return now > new Date(startsAt).getTime() - freeUntilHours * 3_600_000;
}

/** Last moment a client can cancel for free. */
export function freeCancellationEnds(startsAt: string | number | Date, freeUntilHours: number): Date {
  return new Date(new Date(startsAt).getTime() - freeUntilHours * 3_600_000);
}

/** Issue reporting stays open this long after the appointment ends. */
export const ISSUE_WINDOW_DAYS = 7;

export const BOOKING_ISSUE_CHOICES: Record<"customer" | "technician", readonly ReportCategory[]> = {
  customer: ["technician_no_show", "wrong_service_or_price", "unsatisfactory_service", "payment", "safety", "other"],
  technician: ["customer_no_show", "payment", "inappropriate", "safety", "other"],
};

export interface ServiceSnapshot {
  title: string;
  description?: string | null;
  price_cents: number;
  price_type: "fixed" | "starting_at" | "consult";
  duration_min: number;
  prep_notes?: string | null;
  category?: string;
  technician_name?: string;
  technician_slug?: string;
  location_label?: string;
  location_kind?: string;
  timezone?: string;
}
