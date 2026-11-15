import { z } from "zod";
import { zonedTime } from "./availability";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Time off (blocked) or extra hours, entered in local dates and times.
 * Output is UTC ISO strings ready for availability_exceptions.
 */
export function parseTimeOff(
  input: { kind: string; startDate: string; endDate: string; allDay: boolean; startTime: string; endTime: string; note: string },
  timezone: string,
  now = Date.now(),
): { ok: true; value: { kind: "blocked" | "extra_hours"; startsAt: string; endsAt: string; note: string | null } } | { ok: false; field: string; message: string } {
  const kind = input.kind === "extra_hours" ? "extra_hours" : "blocked";
  if (!DATE.test(input.startDate)) return { ok: false, field: "startDate", message: "Choose a date" };
  const endDate = kind === "extra_hours" || !input.endDate ? input.startDate : input.endDate;
  if (!DATE.test(endDate) || endDate < input.startDate) return { ok: false, field: "endDate", message: "End on or after the start date" };
  const allDay = kind === "blocked" && input.allDay;
  if (!allDay) {
    if (!TIME.test(input.startTime)) return { ok: false, field: "startTime", message: "Choose a start time" };
    if (!TIME.test(input.endTime)) return { ok: false, field: "endTime", message: "Choose an end time" };
  }
  const startsAt = zonedTime(input.startDate, allDay ? "00:00" : input.startTime, timezone);
  const endsAt = allDay
    ? zonedTime(new Date(Date.parse(`${endDate}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10), "00:00", timezone)
    : zonedTime(endDate, input.endTime, timezone);
  if (endsAt <= startsAt) return { ok: false, field: "endTime", message: "End after it starts" };
  if (endsAt <= now) return { ok: false, field: "startDate", message: "That time has already passed" };
  if (endsAt - startsAt > 62 * 86_400_000) return { ok: false, field: "endDate", message: "Add up to 62 days at a time" };
  const note = input.note.trim().slice(0, 200);
  return { ok: true, value: { kind, startsAt: new Date(startsAt).toISOString(), endsAt: new Date(endsAt).toISOString(), note: note || null } };
}

export const cancellationPolicyHours = z.union([z.literal(24), z.literal(48), z.literal(72)]);
