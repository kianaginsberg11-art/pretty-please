"use client";

import { useMemo, useState } from "react";
import { clsx } from "clsx";
import { localDate } from "@pp/core";

/** Pick a day, then a time. Times are shown in the technician's time zone. */
export function SlotPicker({
  slots,
  timezone,
  value,
  onChange,
  loading,
  error,
  name = "startsAt",
}: {
  slots: string[];
  timezone: string;
  value: string;
  onChange: (iso: string) => void;
  loading?: boolean;
  error?: string;
  name?: string;
}) {
  const days = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const s of slots) {
      const d = localDate(Date.parse(s), timezone);
      map.set(d, [...(map.get(d) ?? []), s]);
    }
    return [...map.entries()];
  }, [slots, timezone]);
  const [picked, setPicked] = useState<string | null>(null);
  const valueDay = value ? localDate(Date.parse(value), timezone) : null;
  const day = days.find(([d]) => d === (picked ?? valueDay))?.[0] ?? days[0]?.[0] ?? null;
  const times = days.find(([d]) => d === day)?.[1] ?? [];
  const dayLabel = (d: string) => {
    const dt = new Date(`${d}T12:00:00Z`);
    return {
      wd: dt.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }),
      md: dt.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
      full: dt.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }),
    };
  };
  const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: timezone });

  if (loading) {
    return <p className="rounded-card border border-dashed border-line p-4 text-sm text-ink-muted" aria-live="polite">Finding open times…</p>;
  }
  if (!days.length) {
    return (
      <p className="rounded-card border border-dashed border-line p-4 text-sm text-ink-muted" aria-live="polite">
        No open times in the next few weeks. Try a shorter service, or message the technician.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <input type="hidden" name={name} value={value} />
      <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0" style={{ scrollbarWidth: "none" }}>
        <ul className="flex w-max gap-2 py-1" aria-label="Days with open times">
          {days.map(([d, list]) => {
            const l = dayLabel(d);
            const on = d === day;
            return (
              <li key={d}>
                <button
                  type="button"
                  aria-pressed={on}
                  aria-label={`${l.full}, ${list.length} open ${list.length === 1 ? "time" : "times"}`}
                  onClick={() => setPicked(d)}
                  className={clsx("flex w-16 flex-col items-center rounded-xl border py-2 text-sm", on ? "border-ink bg-ink text-bg" : "border-line bg-surface hover:border-blush")}
                >
                  <span className="text-xs">{l.wd}</span>
                  <span className="font-semibold">{l.md}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      {day ? (
        <fieldset>
          <legend className="mb-2 text-sm font-medium">{dayLabel(day).full}</legend>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5">
            {times.map((t) => (
              <label key={t} className={clsx("flex min-h-11 cursor-pointer items-center justify-center rounded-xl border text-sm font-medium tabular-nums", value === t ? "border-blush-strong bg-blush-tint" : "border-line bg-surface hover:border-blush")}>
                <input type="radio" className="sr-only" name={`${name}-choice`} value={t} checked={value === t} onChange={() => onChange(t)} />
                {clock(t)}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      {error ? <p className="text-sm text-danger" role="alert">{error}</p> : null}
    </div>
  );
}
