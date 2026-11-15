import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";

/**
 * Scheduled jobs: expire stale requests, complete finished bookings, queue
 * reminders and send email. Call every 5 minutes with
 *   Authorization: Bearer $CRON_SECRET
 * (Vercel Cron sends this header automatically when CRON_SECRET is set.)
 * If pg_cron is enabled in Supabase, the database runs the booking jobs itself
 * and this route still sends the email.
 */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  }
  const supabase = createServiceClient();
  const { data: jobs, error } = await supabase.rpc("run_booking_jobs");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const extra = await import("@/lib/cron-extra").then((m) => m.runExtraJobs(supabase)).catch(() => ({}));
  return NextResponse.json({ ok: true, jobs, ...extra });
}
