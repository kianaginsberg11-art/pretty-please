import { NextResponse, type NextRequest } from "next/server";
import { startPayoutOnboarding } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";

/** Stripe's "refresh" link: an onboarding link expired, so make a fresh one. */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.redirect(new URL("/login?next=/pro/payouts", request.url), 303);
  try {
    return NextResponse.redirect(await startPayoutOnboarding(auth.user.id), 303);
  } catch (e) {
    console.error("payouts refresh", e);
    return NextResponse.redirect(new URL("/pro/payouts", request.url), 303);
  }
}
