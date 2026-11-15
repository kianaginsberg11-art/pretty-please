import { describe, expect, it } from "vitest";
import {
  BOOKING_STATUSES,
  FINAL_STATUSES,
  canTransition,
  holdsSlot,
  nextStatuses,
  TRANSITIONS,
} from "./booking-status";

describe("booking state machine", () => {
  it("lets a technician confirm a pending request directly (Phase 1 off-platform)", () => {
    expect(canTransition("pending", "confirmed", "technician")).toBe(true);
  });

  it("does not let a customer confirm their own request", () => {
    expect(canTransition("pending", "confirmed", "customer")).toBe(false);
  });

  it("only lets the system confirm after payment", () => {
    expect(canTransition("accepted_awaiting_payment", "confirmed", "system")).toBe(true);
    expect(canTransition("accepted_awaiting_payment", "confirmed", "technician")).toBe(false);
  });

  it("never transitions out of a final status", () => {
    for (const status of FINAL_STATUSES) {
      expect(TRANSITIONS.filter((t) => t.from === status)).toHaveLength(0);
    }
  });

  it("only admins resolve disputes", () => {
    expect(nextStatuses("disputed", "customer")).toEqual([]);
    expect(nextStatuses("disputed", "admin").sort()).toEqual(["cancelled", "completed", "no_show"]);
  });

  it("holds the slot only while a booking is live", () => {
    expect(holdsSlot("pending")).toBe(true);
    expect(holdsSlot("confirmed")).toBe(true);
    expect(holdsSlot("cancellation_requested")).toBe(true);
    expect(holdsSlot("declined")).toBe(false);
    expect(holdsSlot("completed")).toBe(false);
  });

  it("every transition uses known statuses", () => {
    for (const t of TRANSITIONS) {
      expect(BOOKING_STATUSES).toContain(t.from);
      expect(BOOKING_STATUSES).toContain(t.to);
    }
  });
});

import { freeCancellationEnds, isLateCancellation } from "./booking";

describe("cancellation window", () => {
  const start = "2026-11-20T18:00:00Z";
  it("is free until the policy's hours before the start", () => {
    expect(isLateCancellation(start, 24, Date.parse("2026-11-19T17:59:00Z"))).toBe(false);
    expect(isLateCancellation(start, 24, Date.parse("2026-11-19T18:01:00Z"))).toBe(true);
    expect(isLateCancellation(start, 72, Date.parse("2026-11-18T18:01:00Z"))).toBe(true);
    expect(freeCancellationEnds(start, 48).toISOString()).toBe("2026-11-18T18:00:00.000Z");
  });
});
