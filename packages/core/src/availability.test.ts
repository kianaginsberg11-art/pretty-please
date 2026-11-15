import { describe, expect, it } from "vitest";
import { blockedMinutes, computeSlots, localDate, openTime, subtract, union, zonedTime } from "./availability";

const TZ = "America/Los_Angeles";
const at = (iso: string) => Date.parse(iso);
const local = (ms: number) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(ms);

// Monday 16 Nov 2026, hours 9–12.
const base = {
  timezone: TZ,
  weekly: [{ weekday: 1, start: "09:00", end: "12:00" }],
  durationMin: 60,
  minNoticeMin: 120,
  maxAdvanceDays: 60,
  now: at("2026-11-14T12:00:00-08:00"),
  days: 7,
};

describe("time zones", () => {
  it("finds the instant of a local time either side of daylight saving", () => {
    expect(zonedTime("2026-10-25", "09:00", TZ)).toBe(at("2026-10-25T16:00:00Z"));
    expect(zonedTime("2026-11-01", "09:00", TZ)).toBe(at("2026-11-01T17:00:00Z"));
    expect(zonedTime("2027-03-14", "09:00", TZ)).toBe(at("2027-03-14T16:00:00Z"));
  });
  it("reads the local date of an instant", () => {
    expect(localDate(at("2026-11-15T07:30:00Z"), TZ)).toBe("2026-11-14");
  });
  it("builds a day's hours on the daylight-saving Sunday", () => {
    const open = openTime({ timezone: TZ, weekly: [{ weekday: 0, start: "09:00", end: "17:00" }] }, at("2026-11-01T07:00:00Z"), at("2026-11-02T08:00:00Z"));
    expect(open).toEqual([[at("2026-11-01T17:00:00Z"), at("2026-11-02T01:00:00Z")]]);
  });
});

describe("intervals", () => {
  it("merges and subtracts", () => {
    expect(union([[5, 8], [1, 3], [2, 4]])).toEqual([[1, 4], [5, 8]]);
    expect(subtract([[0, 10]], [[2, 3], [5, 12]])).toEqual([[0, 2], [3, 5]]);
  });
  it("blocks the larger of clean-up time and the gap", () => {
    expect(blockedMinutes(60, 10, 15)).toBe(75);
    expect(blockedMinutes(60)).toBe(60);
  });
});

describe("computeSlots", () => {
  it("offers quarter-hour starts that end inside the hours", () => {
    const slots = computeSlots(base);
    expect(slots.map(local)).toEqual(["09:00", "09:15", "09:30", "09:45", "10:00", "10:15", "10:30", "10:45", "11:00"]);
  });
  it("leaves out times that overlap a booking, including the gap after it", () => {
    const busy = [[at("2026-11-16T10:00:00-08:00"), at("2026-11-16T11:00:00-08:00")]] as const;
    expect(computeSlots({ ...base, busy }).map(local)).toEqual(["09:00", "11:00"]);
    expect(computeSlots({ ...base, busy, technicianGapMin: 15 }).map(local)).toEqual(["11:00"]);
  });
  it("respects time off and extra hours", () => {
    const timeOff = [[at("2026-11-16T09:00:00-08:00"), at("2026-11-16T10:00:00-08:00")]] as const;
    const extraHours = [[at("2026-11-17T14:00:00-08:00"), at("2026-11-17T15:30:00-08:00")]] as const;
    const slots = computeSlots({ ...base, timeOff, extraHours }).map((t) => `${localDate(t, TZ)} ${local(t)}`);
    expect(slots[0]).toBe("2026-11-16 10:00");
    expect(slots.filter((s) => s.startsWith("2026-11-17"))).toEqual(["2026-11-17 14:00", "2026-11-17 14:15", "2026-11-17 14:30"]);
  });
  it("respects minimum notice and the booking window", () => {
    const now = at("2026-11-16T08:30:00-08:00");
    expect(computeSlots({ ...base, now, days: 1 }).map(local)[0]).toBe("10:30");
    expect(computeSlots({ ...base, now: at("2026-11-14T12:00:00-08:00"), maxAdvanceDays: 1 })).toEqual([]);
  });
});

import { parseTimeOff } from "./calendar";

describe("parseTimeOff", () => {
  const now = at("2026-11-14T12:00:00-08:00");
  const base = { kind: "blocked", startDate: "2026-11-20", endDate: "", allDay: true, startTime: "", endTime: "", note: "" };
  it("turns all-day time off into whole local days", () => {
    const r = parseTimeOff({ ...base, endDate: "2026-11-21" }, TZ, now);
    expect(r).toMatchObject({ ok: true, value: { startsAt: "2026-11-20T08:00:00.000Z", endsAt: "2026-11-22T08:00:00.000Z" } });
  });
  it("uses times for part-day time off and extra hours", () => {
    const r = parseTimeOff({ ...base, kind: "extra_hours", allDay: true, startTime: "14:00", endTime: "16:00" }, TZ, now);
    expect(r).toMatchObject({ ok: true, value: { kind: "extra_hours", startsAt: "2026-11-20T22:00:00.000Z" } });
  });
  it("refuses backwards or past times", () => {
    expect(parseTimeOff({ ...base, allDay: false, startTime: "16:00", endTime: "14:00" }, TZ, now)).toMatchObject({ ok: false, field: "endTime" });
    expect(parseTimeOff({ ...base, startDate: "2026-11-01" }, TZ, now)).toMatchObject({ ok: false, field: "startDate" });
  });
});
