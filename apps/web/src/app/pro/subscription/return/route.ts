import { NextResponse, type NextRequest } from "next/server";
import { syncSubscriptionCheckoutById } from "@/lib/payments";
import { stripe } from "@/lib/stripe";
import { createClient } from "@/lib/supabase/server";

/** Stripe Checkout (subscribe or new card) returns here. Record it now rather than waiting for the webhook. */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.redirect(new URL("/login?next=/pro/subscription", request.url), 303);
  const sessionId = request.nextUrl.searchParams.get("session_id") ?? "";
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return NextResponse.redirect(new URL("/pro/subscription", request.url), 303);
  let done = "processing";
  try {
    const session = await stripe().checkout.sessions.retrieve(sessionId);
    const { data: mine } = await supabase.from("subscriptions").select("technician_id").eq("user_id", auth.user.id).maybeSingle();
    if (mine && session.metadata?.pp_technician_id === mine.technician_id) {
      await syncSubscriptionCheckoutById(sessionId);
      done = session.mode === "setup" ? "card_updated" : "subscribed";
    }
  } catch (e) {
    console.error("subscription return", e);
  }
  return NextResponse.redirect(new URL(`/pro/subscription?done=${done}`, request.url), 303);
}
