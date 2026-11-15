import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Jobs added by later milestones (reminders, email). */
export async function runExtraJobs(_supabase: SupabaseClient): Promise<Record<string, unknown>> {
  return {};
}
