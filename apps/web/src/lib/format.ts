// Dates are shown in the pilot's time zone so admins and technicians see the same times.
const TZ = "America/Los_Angeles";

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: TZ });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: TZ });
}

/** "just now", "3 hours ago", "4 days ago"; falls back to a date after two weeks. */
export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  if (d < 14) return `${d} day${d === 1 ? "" : "s"} ago`;
  return formatDate(iso);
}

export function fullName(first: string | null | undefined, last: string | null | undefined): string {
  return [first, last].filter(Boolean).join(" ").trim() || "No name";
}

/** "9:30 AM" */
export function formatClock(iso: string, tz = TZ): string {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz });
}

/** "Mon, Nov 16" */
export function formatDay(iso: string, tz = TZ): string {
  return new Date(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: tz });
}

/** "Monday, November 16 at 9:30 AM" */
export function formatWhen(iso: string, tz = TZ): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: tz })} at ${formatClock(iso, tz)}`;
}

/**
 * A readable range: "Mon, Nov 16, 9:00 AM – 12:00 PM", or whole days
 * "Mon, Nov 16 – Wed, Nov 18" when it runs midnight to midnight.
 */
export function formatRange(startIso: string, endIso: string, tz = TZ): string {
  const clockStart = formatClock(startIso, tz);
  const clockEnd = formatClock(endIso, tz);
  if (clockStart === "12:00 AM" && clockEnd === "12:00 AM") {
    const lastDay = new Date(new Date(endIso).getTime() - 1).toISOString();
    const a = formatDay(startIso, tz);
    const b = formatDay(lastDay, tz);
    return a === b ? `${a}, all day` : `${a} – ${b}`;
  }
  const a = formatDay(startIso, tz);
  const b = formatDay(endIso, tz);
  return a === b ? `${a}, ${clockStart} – ${clockEnd}` : `${a}, ${clockStart} – ${b}, ${clockEnd}`;
}
