/**
 * Money is always integer cents. Never use floats for prices.
 */

export type PriceType = "fixed" | "starting_at" | "consult";

export interface PricedService {
  priceCents: number;
  priceType: PriceType;
  durationMin: number;
  bufferMin: number;
  depositCents: number;
}

export interface PricedAddon {
  priceCents: number;
  durationMin: number;
}

export interface BookingQuote {
  subtotalCents: number;
  addonsCents: number;
  totalCents: number;
  depositCents: number;
  /** Appointment length the customer sees. */
  durationMin: number;
  /** Calendar time blocked, including the technician's buffer. */
  blockedMin: number;
  /** True when the final price needs technician approval before payment. */
  requiresPriceApproval: boolean;
}

function assertCents(n: number, label: string): void {
  if (!Number.isInteger(n) || n < 0) {
    throw new RangeError(`${label} must be a non-negative integer number of cents, got ${n}`);
  }
}

export function quoteBooking(service: PricedService, addons: readonly PricedAddon[] = []): BookingQuote {
  assertCents(service.priceCents, "service price");
  assertCents(service.depositCents, "deposit");
  const addonsCents = addons.reduce((sum, a) => {
    assertCents(a.priceCents, "add-on price");
    return sum + a.priceCents;
  }, 0);
  const durationMin = service.durationMin + addons.reduce((sum, a) => sum + a.durationMin, 0);
  const totalCents = service.priceCents + addonsCents;
  return {
    subtotalCents: service.priceCents,
    addonsCents,
    totalCents,
    depositCents: Math.min(service.depositCents, totalCents),
    durationMin,
    blockedMin: durationMin + service.bufferMin,
    requiresPriceApproval: service.priceType !== "fixed",
  };
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** "$35" for whole dollars, "$35.50" otherwise. */
export function formatCents(cents: number): string {
  const s = usd.format(cents / 100);
  return s.endsWith(".00") ? s.slice(0, -3) : s;
}

export function formatPrice(cents: number, priceType: PriceType): string {
  if (priceType === "consult") return "Price after consultation";
  if (priceType === "starting_at") return `Starting at ${formatCents(cents)}`;
  return formatCents(cents);
}
