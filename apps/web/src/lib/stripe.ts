import "server-only";
import Stripe from "stripe";

/**
 * Stripe client, server only. Needs STRIPE_SECRET_KEY (test keys start sk_test_).
 * STRIPE_API_BASE is only for automated tests against the local stand-in
 * (tools/stripe-stand-in); never set it in production.
 */
let client: Stripe | null = null;

export function stripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

export function stripe(): Stripe {
  if (client) return client;
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("Missing environment variable STRIPE_SECRET_KEY. See docs/setup.md.");
  const base = process.env.STRIPE_API_BASE ? new URL(process.env.STRIPE_API_BASE) : null;
  client = new Stripe(key, {
    appInfo: { name: "Pretty Please" },
    maxNetworkRetries: 2,
    ...(base
      ? { host: base.hostname, port: Number(base.port || (base.protocol === "https:" ? 443 : 80)), protocol: base.protocol.replace(":", "") as "http" | "https" }
      : {}),
  });
  return client;
}

/** Webhook signing secrets: the platform endpoint, and the Connect endpoint if it's separate. */
export function webhookSecrets(): string[] {
  return [process.env.STRIPE_WEBHOOK_SECRET, process.env.STRIPE_CONNECT_WEBHOOK_SECRET].filter((s): s is string => Boolean(s));
}

/** Absolute URL on this site (for Stripe return links). */
export function siteUrl(path: string): string {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  return new URL(path, base).toString();
}

/** Stripe uses unix seconds. */
export const fromUnix = (s: number | null | undefined): string | null => (s ? new Date(s * 1000).toISOString() : null);

/** A subscription's period end moved onto its items in newer API versions. */
export function periodEnd(sub: Stripe.Subscription): number | null {
  const legacy = (sub as unknown as { current_period_end?: number }).current_period_end;
  return legacy ?? sub.items?.data?.[0]?.current_period_end ?? null;
}

/** The subscription an invoice belongs to, across API versions. */
export function invoiceSubscription(inv: Stripe.Invoice): string | null {
  const legacy = (inv as unknown as { subscription?: string | { id: string } | null }).subscription;
  const fromParent = inv.parent?.subscription_details?.subscription;
  const v = legacy ?? fromParent ?? null;
  return typeof v === "string" ? v : (v?.id ?? null);
}

export const idOf = (v: string | { id: string } | null | undefined): string | null => (typeof v === "string" ? v : (v?.id ?? null));
