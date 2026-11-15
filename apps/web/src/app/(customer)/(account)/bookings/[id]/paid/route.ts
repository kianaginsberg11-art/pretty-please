import { NextResponse, type NextRequest } from "next/server";
import { syncBookingCheckoutById } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";

/**
 * Stripe Checkout sends the client back here. We record the payment straight away
 * (the webhook does the same; whichever comes first wins, the other is a no-op).
 */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sessionId = request.nextUrl.searchParams.get("session_id") ?? "";
  const back = (done: string) => NextResponse.redirect(new URL(`/bookings/${id}?done=${done}`, request.url), 303);
  const supabase = await createClient();
  const { data: booking } = await supabase.from("bookings").select("id").eq("id", id).maybeSingle();
  if (!booking || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return NextResponse.redirect(new URL("/bookings", request.url), 303);
  try {
    const result = await syncBookingCheckoutById(sessionId);
    if (result === "confirmed" || result === "duplicate" || result === "balance_paid") return back("paid");
    if (result === "refund_needed") return back("refunding");
  } catch (e) {
    console.error("checkout return", e);
  }
  return back("processing");
}
