/**
 * Card payment rules. The database is authoritative (supabase/migrations/…_payments.sql);
 * these mirrors let pages show the same numbers before anything is charged.
 */
import { formatCents } from "./money";

export interface FeeSnapshot {
  platform_bps: number;
  processing_bps: number;
  processing_fixed_cents: number;
}

/** What the technician pays Pretty Please on one card payment. Mirrors private.fee_cents(). */
export function cardFeeCents(amountCents: number, fee: FeeSnapshot | null | undefined): number {
  if (!fee || amountCents <= 0) return 0;
  const pct = Math.round((amountCents * ((fee.platform_bps ?? 0) + (fee.processing_bps ?? 0))) / 10_000);
  return Math.min(amountCents - 1, pct + (fee.processing_fixed_cents ?? 0));
}

/** Smallest card payment we'll take (Stripe's floor is 50¢). */
export const MIN_CARD_PAYMENT_CENTS = 100;

/** What a card booking asks for up front: the deposit when there is one, otherwise the full price. */
export function amountDueUpFront(totalCents: number, depositCents: number): number {
  const deposit = Math.min(Math.max(depositCents, 0), totalCents);
  return deposit > 0 ? deposit : totalCents;
}

export interface RefundInput {
  paidCents: number;
  refundedCents: number;
  depositCents: number;
  /** Who is cancelling. */
  side: "customer" | "technician";
  /** Booking status before cancelling. */
  status: "pending" | "accepted_awaiting_payment" | "confirmed";
  /** Inside the free-cancellation window. Only matters for the client. */
  late: boolean;
}

/**
 * Refund on cancellation. Mirrors private.cancellation_refund():
 * technicians cancelling, withdrawn requests and on-time cancellations get everything back;
 * a late cancellation by the client keeps the deposit.
 */
export function cancellationRefundCents(i: RefundInput): number {
  const held = i.paidCents - i.refundedCents;
  if (held <= 0) return 0;
  if (i.side === "customer" && i.status === "confirmed" && i.late) return Math.max(0, held - i.depositCents);
  return held;
}

/** Plain-language refund terms shown before paying and before cancelling. */
export function refundTerms(opts: { freeUntilHours: number; depositCents: number; totalCents: number }): string {
  const { freeUntilHours, depositCents, totalCents } = opts;
  const deposit = Math.min(depositCents, totalCents);
  if (deposit > 0) {
    return `Cancel at least ${freeUntilHours} hours before for a full refund. After that, your ${formatCents(deposit)} deposit isn't refunded; anything else you paid is. If your technician cancels, you get everything back.`;
  }
  return `Cancel at least ${freeUntilHours} hours before and you get a full refund. Later cancellations are still refunded but show as late. If your technician cancels, you get everything back.`;
}

export type PaymentKind = "deposit" | "full" | "balance" | "refund";
export type PaymentStatus = "pending" | "succeeded" | "failed" | "refunded" | "partially_refunded" | "cancelled";

export const PAYMENT_KIND_LABEL: Record<PaymentKind, string> = {
  deposit: "Deposit",
  full: "Payment",
  balance: "Balance",
  refund: "Refund",
};

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  pending: "Processing",
  succeeded: "Paid",
  failed: "Failed",
  refunded: "Refunded",
  partially_refunded: "Partly refunded",
  cancelled: "Not completed",
};

export interface PaymentRowLike {
  kind: PaymentKind;
  status: PaymentStatus;
  amount_cents: number;
}

/** Where a booking's money stands, from its payment rows. */
export function summarizePayments(rows: readonly PaymentRowLike[], totalCents: number) {
  const paid = rows.filter((r) => r.kind !== "refund" && ["succeeded", "partially_refunded", "refunded"].includes(r.status)).reduce((s, r) => s + r.amount_cents, 0);
  const refunded = rows.filter((r) => r.kind === "refund" && r.status === "succeeded").reduce((s, r) => s + r.amount_cents, 0);
  const refundPending = rows.filter((r) => r.kind === "refund" && r.status === "pending").reduce((s, r) => s + r.amount_cents, 0);
  const refundFailed = rows.filter((r) => r.kind === "refund" && r.status === "failed").reduce((s, r) => s + r.amount_cents, 0);
  return { paid, refunded, refundPending, refundFailed, net: paid - refunded, remaining: Math.max(0, totalCents - paid) };
}

/** Card payment wording, replacing the pilot note for technicians who take cards in the app. */
export const CARD_DISCLOSURE = {
  customer:
    "You pay by card through Stripe after your technician accepts. Pretty Please never sees or stores your card number. The price shown is the price you pay: there's no booking fee for clients.",
  technician:
    "Card payments go through Stripe to your connected account. Stripe pays out to your bank on its schedule. A fee comes out of each payment to cover card processing.",
} as const;
