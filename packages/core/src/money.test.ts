import { describe, expect, it } from "vitest";
import { formatCents, formatPrice, quoteBooking } from "./money";

const builderGel = {
  priceCents: 4000,
  priceType: "fixed" as const,
  durationMin: 75,
  bufferMin: 15,
  depositCents: 0,
};

describe("quoteBooking", () => {
  it("adds add-on prices and durations (spec example: Builder Gel + art + removal)", () => {
    const q = quoteBooking(builderGel, [
      { priceCents: 1000, durationMin: 20 },
      { priceCents: 800, durationMin: 15 },
    ]);
    expect(q.subtotalCents).toBe(4000);
    expect(q.addonsCents).toBe(1800);
    expect(q.totalCents).toBe(5800);
    expect(q.durationMin).toBe(110);
    expect(q.blockedMin).toBe(125);
    expect(q.requiresPriceApproval).toBe(false);
  });

  it("flags starting-at and consult prices for approval", () => {
    expect(quoteBooking({ ...builderGel, priceType: "starting_at" }).requiresPriceApproval).toBe(true);
    expect(quoteBooking({ ...builderGel, priceType: "consult" }).requiresPriceApproval).toBe(true);
  });

  it("caps the deposit at the total", () => {
    expect(quoteBooking({ ...builderGel, depositCents: 9999 }).depositCents).toBe(4000);
  });

  it("rejects fractional cents", () => {
    expect(() => quoteBooking({ ...builderGel, priceCents: 40.5 })).toThrow(RangeError);
  });
});

describe("formatting", () => {
  it("drops .00 on whole dollars", () => {
    expect(formatCents(3500)).toBe("$35");
    expect(formatCents(3550)).toBe("$35.50");
  });

  it("labels price types", () => {
    expect(formatPrice(3500, "starting_at")).toBe("Starting at $35");
    expect(formatPrice(0, "consult")).toBe("Price after consultation");
  });
});
