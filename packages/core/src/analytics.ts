/** Product events. The database accepts only these names (see the analytics migration). */
export const ANALYTICS_EVENTS = [
  "search_performed",
  "profile_viewed",
  "booking_started",
  "booking_requested",
  "booking_responded",
  "booking_cancelled",
  "message_sent",
  "favorite_added",
  "review_submitted",
  "signup_completed",
] as const;
export type AnalyticsEvent = (typeof ANALYTICS_EVENTS)[number];

/** Props are small and never contain free text people typed (no search terms, no messages). */
export type AnalyticsProps = Record<string, string | number | boolean | null>;

export function cleanProps(props: AnalyticsProps = {}): AnalyticsProps {
  const out: AnalyticsProps = {};
  for (const [k, v] of Object.entries(props).slice(0, 12)) {
    if (!/^[a-z][a-z0-9_]{0,30}$/.test(k)) continue;
    out[k] = typeof v === "string" ? v.slice(0, 80) : v;
  }
  return out;
}
