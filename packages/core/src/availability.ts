/**
 * Open-time math. Mirrors the authoritative SQL in
 * supabase/migrations/…_availability.sql (private.open_time, get_available_slots).
 * Times are instants in milliseconds; weekly hours are local to the technician's
 * time zone, so daylight-saving changes are handled the same way as in Postgres.
 */

export type Interval = readonly [start: number, end: number];

export interface WeeklyBlock {
  weekday: number; // 0 = Sunday
  start: string; // "HH:MM"
  end: string; // "HH:MM"
}

export interface SlotInput {
  timezone: string;
  weekly: readonly WeeklyBlock[];
  extraHours?: readonly Interval[];
  timeOff?: readonly Interval[];
  /** Blocked ranges of bookings that hold the slot, and synced busy blocks. */
  busy?: readonly Interval[];
  durationMin: number;
  serviceBufferMin?: number;
  technicianGapMin?: number;
  minNoticeMin: number;
  maxAdvanceDays: number;
  now: number;
  from?: number;
  days?: number;
}

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const STEP = 15 * MIN;

/** The appointment plus the larger of clean-up time and the gap between clients. */
export function blockedMinutes(durationMin: number, serviceBufferMin = 0, technicianGapMin = 0): number {
  return durationMin + Math.max(serviceBufferMin, technicianGapMin);
}

function partsIn(timezone: string, at: number) {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const p = Object.fromEntries(f.formatToParts(new Date(at)).map((x) => [x.type, x.value]));
  return { y: +p.year!, m: +p.month!, d: +p.day!, h: +p.hour!, min: +p.minute!, s: +p.second! };
}

/** Offset of the zone from UTC at an instant, in ms (Pacific summer: -7h). */
function offsetAt(timezone: string, at: number): number {
  const p = partsIn(timezone, at);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s) - Math.floor(at / 1000) * 1000;
}

/** The instant a local wall-clock time happens ("2026-11-01", "09:00" in Los Angeles). */
export function zonedTime(date: string, time: string, timezone: string): number {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const [h, min] = time.split(":").map(Number) as [number, number];
  const asUtc = Date.UTC(y, m - 1, d, h, min);
  let guess = asUtc - offsetAt(timezone, asUtc);
  guess = asUtc - offsetAt(timezone, guess);
  return guess;
}

/** Local calendar date ("YYYY-MM-DD") of an instant. */
export function localDate(at: number, timezone: string): string {
  const p = partsIn(timezone, at);
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}

function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

function weekdayOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Sorted, non-overlapping union. */
export function union(intervals: readonly Interval[]): Interval[] {
  const sorted = [...intervals].filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  const out: [number, number][] = [];
  for (const [a, b] of sorted) {
    const last = out.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** a minus b. */
export function subtract(a: readonly Interval[], b: readonly Interval[]): Interval[] {
  let out = union(a);
  for (const [s, e] of union(b)) {
    out = out.flatMap(([x, y]): Interval[] => {
      if (e <= x || s >= y) return [[x, y]];
      const parts: Interval[] = [];
      if (s > x) parts.push([x, s]);
      if (e < y) parts.push([e, y]);
      return parts;
    });
  }
  return out;
}

const overlaps = (a: Interval, b: Interval) => a[0] < b[1] && b[0] < a[1];

/** Working time between two instants: weekly hours + extra hours − time off. */
export function openTime(input: Pick<SlotInput, "timezone" | "weekly" | "extraHours" | "timeOff">, from: number, to: number): Interval[] {
  const ranges: Interval[] = [];
  const last = addDays(localDate(to, input.timezone), 1);
  for (let day = addDays(localDate(from, input.timezone), -1); day <= last; day = addDays(day, 1)) {
    const wd = weekdayOf(day);
    for (const b of input.weekly) {
      if (b.weekday === wd) ranges.push([zonedTime(day, b.start, input.timezone), zonedTime(day, b.end, input.timezone)]);
    }
  }
  const open = subtract([...ranges, ...(input.extraHours ?? [])], input.timeOff ?? []);
  return open.map(([a, b]): Interval => [Math.max(a, from), Math.min(b, to)]).filter(([a, b]) => b > a);
}

/** Bookable start times on the quarter hour. */
export function computeSlots(input: SlotInput): number[] {
  const duration = input.durationMin * MIN;
  const blocked = blockedMinutes(input.durationMin, input.serviceBufferMin, input.technicianGapMin) * MIN;
  const start = Math.max(input.from ?? input.now, input.now + input.minNoticeMin * MIN);
  const end = Math.min((input.from ?? input.now) + Math.min(Math.max(input.days ?? 14, 1), 62) * DAY, input.now + input.maxAdvanceDays * DAY);
  if (end <= start) return [];
  const busy = union(input.busy ?? []);
  const slots: number[] = [];
  for (const [a, b] of openTime(input, start, end + duration)) {
    for (let t = Math.ceil(a / STEP) * STEP; t + duration <= b; t += STEP) {
      if (t >= end) break;
      if (!busy.some((r) => overlaps(r, [t, t + blocked]))) slots.push(t);
    }
  }
  return slots;
}
