"use client";

import { useActionState, useState } from "react";
import { decideApplication } from "@/app/admin/actions";
import { FormMessage, keepChoice, SubmitButton, TextAreaField, type FormState } from "@/components/forms/fields";

const OPTIONS = {
  approved: { label: "Approve", body: "Profile goes live and their free month starts.", button: "Approve and publish" },
  rejected: { label: "Ask for changes", body: "They see your note and can resubmit.", button: "Send back with note" },
  under_review: { label: "Mark in review", body: "Lets them know you're looking.", button: "Mark in review" },
  suspended: { label: "Suspend", body: "Hides an approved profile from clients.", button: "Suspend profile" },
} as const;

export function DecisionForm({ technicianId, status }: { technicianId: string; status: string }) {
  const [state, action] = useActionState<FormState, FormData>(decideApplication.bind(null, technicianId), {});
  const available = (status === "approved" ? ["suspended"] : status === "suspended" ? ["approved"] : ["approved", "rejected", "under_review"]) as (keyof typeof OPTIONS)[];
  const [choice, setChoice] = useState<keyof typeof OPTIONS>(available[0]!);
  const needsNote = choice === "rejected" || choice === "suspended";
  return (
    <form action={action} onReset={keepChoice} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">Decision</legend>
        {available.map((k) => (
          <label key={k} className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-surface px-4 py-3 has-[:checked]:border-blush-strong has-[:checked]:bg-blush-tint/50">
            <input type="radio" name="decision" value={k} checked={choice === k} onChange={() => setChoice(k)} className="mt-1 size-4 accent-[var(--pp-blush-strong)]" />
            <span>
              <span className="block font-medium">{OPTIONS[k].label}</span>
              <span className="block text-sm text-ink-muted">{OPTIONS[k].body}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <TextAreaField
        label={needsNote ? "Note to the technician" : "Note (optional)"}
        name="reason"
        rows={3}
        defaultValue={state.values?.reason}
        error={state.fieldErrors?.reason}
        hint="They'll see this on their dashboard."
      />
      <SubmitButton variant={choice === "suspended" ? "danger" : "primary"} pendingLabel="Saving…">
        {OPTIONS[choice].button}
      </SubmitButton>
    </form>
  );
}
