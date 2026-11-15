import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { notificationEmail, sendEmail } from "@/lib/email";
import { publicEnv } from "@/lib/env";

/** Sends queued notification emails. Failed sends are released for the next run. */
export async function runExtraJobs(supabase: SupabaseClient): Promise<Record<string, unknown>> {
  const { data, error } = await supabase.rpc("claim_notification_emails", { p_limit: 50 });
  if (error) return { email_error: error.message };
  let sent = 0;
  let failed = 0;
  const site = publicEnv().siteUrl;
  for (const n of (data ?? []) as { id: string; email: string; first_name: string | null; type: string; payload: Record<string, unknown> }[]) {
    const res = await sendEmail(notificationEmail(n, site));
    if (res.ok) sent++;
    else {
      failed++;
      console.error("email failed", n.type, res.error);
      await supabase.rpc("release_notification_email", { p_id: n.id });
    }
  }
  return { emails_sent: sent, emails_failed: failed };
}
