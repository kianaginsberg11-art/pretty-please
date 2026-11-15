import { localDate } from "@pp/core";

export const RANGES = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface RangeParams {
  range?: string;
  from?: string;
  to?: string;
  college?: string;
}

/** Date range from admin filter params: a preset, or custom Pacific dates (inclusive). */
export function parseRange(sp: RangeParams) {
  const today = localDate(Date.now(), "America/Los_Angeles");
  const custom = DATE.test(sp.from ?? "") && DATE.test(sp.to ?? "") && sp.from! <= sp.to!;
  const days = RANGES.some((r) => r.value === sp.range) ? Number(sp.range) : 30;
  const to = custom ? new Date(`${sp.to}T00:00:00-08:00`).getTime() + 86_400_000 : Date.now();
  const from = custom ? new Date(`${sp.from}T00:00:00-08:00`).getTime() : to - days * 86_400_000;
  return { today, custom, days, fromIso: new Date(from).toISOString(), toIso: new Date(to).toISOString() };
}
