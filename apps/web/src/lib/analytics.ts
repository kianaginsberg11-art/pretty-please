import "server-only";
import { cleanProps, type AnalyticsEvent, type AnalyticsProps } from "@pp/core";
import { createClient } from "@/lib/supabase/server";

/**
 * Records a product event for admin metrics. Never throws and never blocks a
 * page on failure. Signed-out visitors are recorded without an id.
 */
export async function track(name: AnalyticsEvent, props?: AnalyticsProps, userId?: string | null): Promise<void> {
  try {
    const supabase = await createClient();
    const { error } = await supabase.from("analytics_events").insert({ name, props: cleanProps(props), user_id: userId ?? null });
    if (error) console.warn("track", name, error.message);
  } catch (e) {
    console.warn("track", name, e instanceof Error ? e.message : e);
  }
}
