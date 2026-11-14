"use client";

import { useActionState, useState } from "react";
import type { ReportStatus } from "@pp/core";
import { updateReport } from "@/app/admin/actions";
import { FormMessage, keepChoice, SubmitButton, TextAreaField, type FormState } from "@/components/forms/fields";

const CHOICES: { value: ReportStatus; label: string; button: string }[] = [
  { value: "investigating", label: "Investigating", button: "Mark investigating" },
  { value: "resolved", label: "Resolved", button: "Resolve report" },
  { value: "dismissed", label: "Dismiss", button: "Dismiss report" },
];

export function ReportForm({ reportId, status }: { reportId: string; status: ReportStatus }) {
  const [state, action] = useActionState<FormState, FormData>(updateReport.bind(null, reportId), {});
  const options = CHOICES.filter((c) => c.value !== status);
  const [picked, setChoice] = useState<ReportStatus>(options[0]!.value);
  // After a save the current status drops out of the options; fall back to the first.
  const current = options.find((o) => o.value === picked) ?? options[0]!;
  const choice = current.value;
  const closing = current.value === "resolved" || current.value === "dismissed";
  return (
    <form key={status} action={action} onReset={keepChoice} className="flex flex-col gap-3">
      <FormMessage state={state} />
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Update</legend>
        <div className="flex flex-wrap gap-2">
          {options.map((o) => (
            <label
              key={o.value}
              className="flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-sm has-[:checked]:border-blush-strong has-[:checked]:bg-blush-tint/50"
            >
              <input type="radio" name="status" value={o.value} checked={choice === o.value} onChange={() => setChoice(o.value)} className="size-4 accent-[var(--pp-blush-strong)]" />
              {o.label}
            </label>
          ))}
        </div>
      </fieldset>
      <TextAreaField
        label={closing ? "What was done" : "Note (optional)"}
        name="note"
        rows={2}
        defaultValue={state.values?.note}
        error={state.fieldErrors?.note}
        hint="Only staff see this."
      />
      <SubmitButton variant="secondary" pendingLabel="Saving…" className="sm:w-auto sm:self-start">
        {current.button}
      </SubmitButton>
    </form>
  );
}
