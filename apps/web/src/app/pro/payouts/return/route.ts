import { NextResponse, type NextRequest } from "next/server";
import { syncAccountById } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";

/** Stripe onboarding sends the technician back here; refresh their account status right away. */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.redirect(new URL("/login?next=/pro/payouts", request.url), 303);
  const { data } = await supabase
    .from("stripe_accounts")
    .select("stripe_account_id, technician_profiles!inner(user_id)")
    .eq("technician_profiles.user_id", auth.user.id)
    .maybeSingle();
  if (data) {
    try {
      await syncAccountById(data.stripe_account_id);
    } catch (e) {
      console.error("payouts return", e);
    }
  }
  return NextResponse.redirect(new URL("/pro/payouts?done=returned", request.url), 303);
}
