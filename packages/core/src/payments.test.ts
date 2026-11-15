import { describe, expect, it } from "vitest";
import { amountDueUpFront, cancellationRefundCents, cardFeeCents, refundTerms, summarizePayments } from "./payments";
import { daysLeft, mapSubscriptionStatus, subscriptionAllowsBooking } from "./subscriptions";
import { canTransition } from "./booking-status";
import { describeNotification } from "./notifications";

const fees = { platform_bps: 0, processing_bps: 290, processing_fixed_cents: 30 };

describe("card fees", () => {
  it("passes on card processing: 2.9% + 30¢", () => {
    expect(cardFeeCents(5500, fees)).toBe(160 + 30);
    expect(cardFeeCents(1000, fees)).toBe(29 + 30);
  });
  it("adds the platform fee when one is set", () => {
    expect(cardFeeCents(10_000, { ...fees, platform_bps: 500 })).toBe(790 + 30);
  });
  it("never takes the whole payment", () => {
    expect(cardFeeCents(20, fees)).toBe(19);
    expect(cardFeeCents(0, fees)).toBe(0);
    expect(cardFeeCents(5000, null)).toBe(0);
  });
});

describe("amount due up front", () => {
  it("is the deposit when there is one, otherwise the full price", () => {
    expect(amountDueUpFront(6500, 2000)).toBe(2000);
    expect(amountDueUpFront(6500, 0)).toBe(6500);
    expect(amountDueUpFront(1500, 9000)).toBe(1500);
  });
});

describe("cancellation refunds", () => {
  const base = { paidCents: 2000, refundedCents: 0, depositCents: 2000, status: "confirmed" as const, late: false };
  it("refunds everything when the client cancels in time", () => {
    expect(cancellationRefundCents({ ...base, side: "customer" })).toBe(2000);
  });
  it("keeps the deposit when the client cancels late", () => {
    expect(cancellationRefundCents({ ...base, side: "customer", late: true })).toBe(0);
    expect(cancellationRefundCents({ ...base, paidCents: 6500, side: "customer", late: true })).toBe(4500);
  });
  it("refunds everything when the technician cancels, late or not", () => {
    expect(cancellationRefundCents({ ...base, side: "technician", late: true })).toBe(2000);
  });
  it("refunds a late cancellation in full when there was no deposit", () => {
    expect(cancellationRefundCents({ ...base, depositCents: 0, paidCents: 6500, side: "customer", late: true })).toBe(6500);
  });
  it("never refunds more than is still held", () => {
    expect(cancellationRefundCents({ ...base, refundedCents: 500, side: "customer" })).toBe(1500);
    expect(cancellationRefundCents({ ...base, paidCents: 0, side: "technician" })).toBe(0);
  });
  it("explains the terms in plain words", () => {
    expect(refundTerms({ freeUntilHours: 48, depositCents: 2000, totalCents: 6500 })).toContain("your $20 deposit isn't refunded");
    expect(refundTerms({ freeUntilHours: 24, depositCents: 0, totalCents: 6500 })).toContain("full refund");
  });
});

describe("payment summaries", () => {
  it("adds up charges, refunds and what's left", () => {
    const s = summarizePayments(
      [
        { kind: "deposit", status: "partially_refunded", amount_cents: 2000 },
        { kind: "balance", status: "succeeded", amount_cents: 4500 },
        { kind: "refund", status: "succeeded", amount_cents: 500 },
        { kind: "refund", status: "pending", amount_cents: 300 },
        { kind: "full", status: "cancelled", amount_cents: 6500 },
      ],
      6500,
    );
    expect(s).toEqual({ paid: 6500, refunded: 500, refundPending: 300, refundFailed: 0, net: 6000, remaining: 0 });
  });
});

describe("instant booking", () => {
  it("lets the system confirm or ask for payment straight from a request", () => {
    expect(canTransition("pending", "confirmed", "system")).toBe(true);
    expect(canTransition("pending", "accepted_awaiting_payment", "system")).toBe(true);
    expect(canTransition("pending", "declined", "system")).toBe(false);
  });
});

describe("subscription status", () => {
  const now = new Date("2026-12-01T12:00:00Z");
  it("maps Stripe's states", () => {
    expect(mapSubscriptionStatus({ stripeStatus: "trialing", cancelAtPeriodEnd: false, graceDays: 7, now })).toBe("trialing");
    expect(mapSubscriptionStatus({ stripeStatus: "active", cancelAtPeriodEnd: true, graceDays: 7, now })).toBe("cancelled");
    expect(mapSubscriptionStatus({ stripeStatus: "canceled", cancelAtPeriodEnd: false, graceDays: 7, now })).toBe("expired");
    expect(mapSubscriptionStatus({ stripeStatus: "incomplete", cancelAtPeriodEnd: false, graceDays: 7, now }, "expired")).toBe("expired");
  });
  it("gives a grace period after a failed payment, then past due", () => {
    const failed = new Date("2026-11-28T12:00:00Z");
    expect(mapSubscriptionStatus({ stripeStatus: "past_due", cancelAtPeriodEnd: false, paymentFailedAt: failed, graceDays: 7, now })).toBe("grace");
    expect(mapSubscriptionStatus({ stripeStatus: "past_due", cancelAtPeriodEnd: false, paymentFailedAt: failed, graceDays: 2, now })).toBe("past_due");
  });
  it("decides who keeps taking bookings", () => {
    const t = now.getTime();
    expect(subscriptionAllowsBooking({ status: "trialing", trial_ends_at: "2026-12-05T00:00:00Z", current_period_end: null }, t)).toBe(true);
    expect(subscriptionAllowsBooking({ status: "trialing", trial_ends_at: "2026-11-30T00:00:00Z", current_period_end: null }, t)).toBe(false);
    expect(subscriptionAllowsBooking({ status: "grace", trial_ends_at: null, current_period_end: null }, t)).toBe(true);
    expect(subscriptionAllowsBooking({ status: "cancelled", trial_ends_at: null, current_period_end: "2026-12-10T00:00:00Z" }, t)).toBe(true);
    expect(subscriptionAllowsBooking({ status: "cancelled", trial_ends_at: null, current_period_end: "2026-11-30T00:00:00Z" }, t)).toBe(false);
    expect(subscriptionAllowsBooking({ status: "past_due", trial_ends_at: null, current_period_end: null }, t)).toBe(false);
    expect(subscriptionAllowsBooking(null, t)).toBe(false);
  });
  it("counts remaining days", () => {
    expect(daysLeft("2026-12-03T00:00:00Z", now.getTime())).toBe(2);
    expect(daysLeft("2026-11-01T00:00:00Z", now.getTime())).toBe(0);
  });
});

describe("payment notifications", () => {
  it("tells the client to pay, with the amount and deadline", () => {
    const n = describeNotification({ type: "booking.payment_due", payload: { booking_id: "b1", service: "Gel-X", technician_name: "Sofia", amount_cents: 2000, expires_at: "2026-12-01T20:00:00Z", starts_at: "2026-12-03T18:00:00Z" } });
    expect(n.title).toBe("Sofia accepted. Pay to confirm");
    expect(n.body).toContain("Pay $20 by");
    expect(n.href).toBe("/go/booking/b1");
  });
  it("tells a technician with a card on file when the first charge comes", () => {
    const n = describeNotification({ type: "trial.ending", payload: { days: "3", has_card: true, price_cents: 500, trial_ends_at: "2026-12-04T20:00:00Z" } });
    expect(n.body).toContain("charged $5 on");
  });
  it("confirms refunds with the amount", () => {
    expect(describeNotification({ type: "payment.refunded", payload: { amount_cents: 4500, service: "Gel-X" } }).title).toBe("Refund of $45 sent");
  });
});
