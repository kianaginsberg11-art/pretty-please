"use client";

import { useActionState, useState } from "react";
import { Plus, X } from "lucide-react";
import { formatTime, validateHours, WEEKDAYS, type HoursBlock } from "@pp/core";
import { saveHours } from "@/app/pro/actions";
import { FormMessage, SelectField, SubmitButton, type FormState } from "@/components/forms/fields";

const TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);
const END_TIMES = [...TIMES.slice(1), "23:59"];
const ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first

const NOTICE = [
  { value: "0", label: "No minimum" },
  { value: "60", label: "1 hour" },
  { value: "120", label: "2 hours" },
  { value: "240", label: "4 hours" },
  { value: "720", label: "12 hours" },
  { value: "1440", label: "1 day" },
  { value: "2880", label: "2 days" },
];
const ADVANCE = [
  { value: "14", label: "2 weeks" },
  { value: "30", label: "1 month" },
  { value: "60", label: "2 months" },
  { value: "90", label: "3 months" },
];
const BUFFER = [0, 5, 10, 15, 30].map((m) => ({ value: String(m), label: m ? `${m} min` : "None" }));

const label = (t: string) => (t === "23:59" ? "Midnight" : formatTime(t));

export function HoursEditor({
  initial,
  settings,
  policies,
}: {
  initial: HoursBlock[];
  settings: { minNotice: number; maxAdvance: number; buffer: number; policyId: string; bookingMode: "request" | "instant" };
  policies: { value: string; label: string }[];
}) {
  const [state, action] = useActionState<FormState, FormData>(saveHours, {});
  const [blocks, setBlocks] = useState<HoursBlock[]>(initial);
  const problem = validateHours(blocks);

  const update = (idx: number, patch: Partial<HoursBlock>) => setBlocks((bs) => bs.map((b, i) => (i === idx ? { ...b, ...patch } : b)));

  return (
    // The schedule lives in React state; stop React's post-submit form reset from
    // snapping the time pickers back to the times the page first loaded with.
    <form action={action} onReset={(e) => e.preventDefault()} className="flex flex-col gap-6">
      <FormMessage state={state} />
      <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
        {ORDER.map((day) => {
          const dayBlocks = blocks.map((b, i) => ({ b, i })).filter(({ b }) => b.weekday === day);
          return (
            <li key={day} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start md:px-5">
              <div className="flex w-36 shrink-0 items-center justify-between sm:block">
                <span className="font-medium">{WEEKDAYS[day]}</span>
                {dayBlocks.length === 0 ? <span className="text-sm text-ink-muted sm:mt-1 sm:block">Unavailable</span> : null}
              </div>
              <div className="flex flex-1 flex-col gap-2">
                {dayBlocks.map(({ b, i }) => (
                  <div key={i} className="flex items-center gap-2">
                    <select
                      aria-label={`${WEEKDAYS[day]} start`}
                      value={b.start}
                      onChange={(e) => update(i, { start: e.target.value })}
                      className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-2 text-[15px]"
                    >
                      {TIMES.map((t) => (
                        <option key={t} value={t}>
                          {label(t)}
                        </option>
                      ))}
                    </select>
                    <span className="text-sm text-ink-muted">to</span>
                    <select
                      aria-label={`${WEEKDAYS[day]} end`}
                      value={b.end}
                      onChange={(e) => update(i, { end: e.target.value })}
                      className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-2 text-[15px]"
                    >
                      {END_TIMES.map((t) => (
                        <option key={t} value={t}>
                          {label(t)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      aria-label={`Remove ${WEEKDAYS[day]} ${label(b.start)} block`}
                      onClick={() => setBlocks((bs) => bs.filter((_, j) => j !== i))}
                      className="grid size-11 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-surface-muted"
                    >
                      <X aria-hidden className="size-5" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    const last = dayBlocks.at(-1)?.b;
                    const start = last ? last.end : "15:00";
                    const startIdx = Math.min(TIMES.indexOf(start) + 2, TIMES.length - 1);
                    setBlocks((bs) => [...bs, { weekday: day, start, end: END_TIMES[Math.min(startIdx + 5, END_TIMES.length - 1)]! }]);
                  }}
                  className="inline-flex min-h-11 items-center gap-1.5 self-start rounded-none px-2 text-sm font-medium text-blush-strong hover:bg-blush-tint/50"
                >
                  <Plus aria-hidden className="size-4" />
                  {dayBlocks.length ? "Add more hours" : "Add hours"}
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-lg font-semibold">Booking rules</legend>
        <SelectField label="Minimum notice" name="minNotice" defaultValue={String(settings.minNotice)} options={NOTICE} />
        <SelectField label="Book up to" name="maxAdvance" defaultValue={String(settings.maxAdvance)} options={ADVANCE} hint="How far ahead." />
        <SelectField label="Gap between clients" name="buffer" defaultValue={String(settings.buffer)} options={BUFFER} />
        <SelectField label="Free cancellation until" name="policy" defaultValue={settings.policyId} options={policies} hint="Clients see this before they book." />
        <SelectField
          label="How clients book"
          name="bookingMode"
          defaultValue={settings.bookingMode}
          options={[
            { value: "request", label: "They request, I accept" },
            { value: "instant", label: "Instant: open times book right away" },
          ]}
          hint="With instant booking, any open time in your hours can be booked without asking you."
          className="sm:col-span-2"
        />
      </fieldset>
      <p className="text-sm text-ink-muted">Times are Pacific time.</p>

      <input type="hidden" name="blocks" value={JSON.stringify(blocks)} />
      {problem ? <p className="text-sm text-danger">{problem}</p> : null}
      <SubmitButton pendingLabel="Saving…">Save hours</SubmitButton>
    </form>
  );
}
