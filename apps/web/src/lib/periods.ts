import { localDate, zonedTime } from "@pp/core";

export const PERIODS = [
  { key: "month", label: "This month" },
  { key: "last_month", label: "Last month" },
  { key: "90d", label: "Last 90 days" },
  { key: "year", label: "This year" },
] as const;
export type PeriodKey = (typeof PERIODS)[number]["key"];

/** Start (inclusive) and end (exclusive) of a reporting period, in the given time zone. */
export function periodRange(key: string | undefined, tz = "America/Los_Angeles", now = Date.now()): { key: PeriodKey; from: string; to: string; label: string } {
  const today = localDate(now, tz);
  const [y, m] = today.split("-").map(Number) as [number, number];
  const start = (date: string) => new Date(zonedTime(date, "00:00", tz)).toISOString();
  const pad = (n: number) => String(n).padStart(2, "0");
  const k = (PERIODS.some((p) => p.key === key) ? key : "month") as PeriodKey;
  const label = PERIODS.find((p) => p.key === k)!.label;
  const end = new Date(now + 60_000).toISOString();
  switch (k) {
    case "last_month": {
      const py = m === 1 ? y - 1 : y;
      const pm = m === 1 ? 12 : m - 1;
      return { key: k, label, from: start(`${py}-${pad(pm)}-01`), to: start(`${y}-${pad(m)}-01`) };
    }
    case "90d":
      return { key: k, label, from: new Date(now - 90 * 86_400_000).toISOString(), to: end };
    case "year":
      return { key: k, label, from: start(`${y}-01-01`), to: end };
    default:
      return { key: k, label, from: start(`${y}-${pad(m)}-01`), to: end };
  }
}

/** One CSV cell. */
export function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  // Neutralize spreadsheet formulas.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export const dollars = (cents: number | null | undefined) => ((cents ?? 0) / 100).toFixed(2);
