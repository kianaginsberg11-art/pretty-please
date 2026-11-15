import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { handleStripeEvent } from "@/lib/payments";
import { stripe, webhookSecrets } from "@/lib/stripe";
import { createServiceClient } from "@/lib/supabase/server";

/**
 * Stripe webhooks (platform and Connect events). Every event is verified with the
 * signing secret, recorded once in stripe_events, and handled idempotently, so
 * Stripe's retries and duplicates are harmless. A 500 makes Stripe retry later.
 */
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const secrets = webhookSecrets();
  const signature = request.headers.get("stripe-signature");
  if (!secrets.length || !signature) return NextResponse.json({ error: "Not configured" }, { status: 400 });
  const payload = await request.text();

  let event: Stripe.Event | null = null;
  for (const secret of secrets) {
    try {
      event = stripe().webhooks.constructEvent(payload, signature, secret);
      break;
    } catch {
      // Try the next secret (platform vs Connect endpoint).
    }
  }
  if (!event) return NextResponse.json({ error: "Bad signature" }, { status: 400 });

  const supabase = createServiceClient();
  const { data: fresh, error } = await supabase.rpc("stripe_begin_event", { p_id: event.id, p_type: event.type, p_account: event.account ?? null });
  if (error) return NextResponse.json({ error: "Database unavailable" }, { status: 500 });
  if (!fresh) return NextResponse.json({ received: true, duplicate: true });

  try {
    await handleStripeEvent(event);
    await supabase.rpc("stripe_finish_event", { p_id: event.id, p_error: null });
    return NextResponse.json({ received: true });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("stripe webhook", event.type, message);
    await supabase.rpc("stripe_finish_event", { p_id: event.id, p_error: message.slice(0, 500) });
    return NextResponse.json({ error: "Handler failed" }, { status: 500 });
  }
}
