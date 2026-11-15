"use client";

import { useActionState, useState } from "react";
import { addTimeOff } from "@/app/pro/actions";
import { CheckboxField, FormMessage, SubmitButton, TextField, keepChoice, type FormState } from "@/components/forms/fields";

export function TimeOffForm({ today }: { today: string }) {
  const [state, action] = useActionState<FormState, FormData>(addTimeOff, {});
  const v = state.values ?? {};
  const [kind, setKind] = useState(v.kind || "blocked");
  const [allDay, setAllDay] = useState(v.allDay ? v.allDay === "on" : true);
  const e = state.fieldErrors ?? {};
  const showTimes = kind === "extra_hours" || !allDay;
  return (
    <form action={action} onReset={keepChoice} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <fieldset>
        <legend className="mb-2 text-sm font-medium">What are you adding?</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {[
            { value: "blocked", label: "Time off", body: "Clients can't request these times." },
            { value: "extra_hours", label: "Extra hours", body: "Open a one-off block outside your weekly hours." },
          ].map((o) => (
            <label key={o.value} className="flex cursor-pointer gap-3 rounded-xl border border-line bg-surface p-3 has-[:checked]:border-blush-strong has-[:checked]:bg-blush-tint/50">
              <input type="radio" name="kind" value={o.value} checked={kind === o.value} onChange={() => setKind(o.value)} className="mt-1 size-4 accent-[var(--pp-blush-strong)]" />
              <span>
                <span className="block font-medium">{o.label}</span>
                <span className="block text-sm text-ink-muted">{o.body}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={kind === "blocked" ? "From" : "Date"} name="startDate" type="date" min={today} defaultValue={v.startDate} error={e.startDate} required />
        {kind === "blocked" ? <TextField label="Through (optional)" name="endDate" type="date" min={today} defaultValue={v.endDate} error={e.endDate} hint="For more than one day." /> : null}
      </div>
      {kind === "blocked" ? (
        <CheckboxField name="allDay" checked={allDay} onChange={(ev) => setAllDay(ev.currentTarget.checked)}>
          All day
        </CheckboxField>
      ) : null}
      {showTimes ? (
        <div className="grid grid-cols-2 gap-4">
          <TextField label="Start time" name="startTime" type="time" step={900} defaultValue={v.startTime} error={e.startTime} required />
          <TextField label="End time" name="endTime" type="time" step={900} defaultValue={v.endTime} error={e.endTime} required />
        </div>
      ) : null}
      <TextField label="Note to yourself (optional)" name="note" maxLength={200} defaultValue={v.note} hint="Only you see this." />
      <SubmitButton pendingLabel="Adding…" className="sm:w-auto sm:self-start">
        {kind === "blocked" ? "Add time off" : "Add extra hours"}
      </SubmitButton>
    </form>
  );
}
