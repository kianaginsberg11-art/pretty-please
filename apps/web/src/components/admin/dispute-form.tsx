"use client";

import { useActionState, useState } from "react";
import { resolveDispute } from "@/app/booking-actions";
import { formatCents } from "@pp/core";
import { FormMessage, SubmitButton, TextAreaField, TextField, keepChoice, type FormState } from "@/components/forms/fields";

const OUTCOMES = [
  { value: "completed", label: "Completed", body: "The appointment happened as booked." },
  { value: "no_show", label: "No-show", body: "The client didn't come." },
  { value: "cancelled", label: "Cancelled", body: "Treat it as if it didn't go ahead." },
];

export function DisputeForm({ id, refundableCents = 0 }: { id: string; refundableCents?: number }) {
  const [state, action] = useActionState<FormState, FormData>(resolveDispute.bind(null, id), {});
  const [choice, setChoice] = useState(state.values?.outcome ?? "");
  if (state.notice) return <FormMessage state={state} />;
  return (
    <form action={action} onReset={keepChoice} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Outcome</legend>
        <div className="flex flex-col gap-2">
          {OUTCOMES.map((o) => (
            <label key={o.value} className="flex cursor-pointer gap-3 rounded-xl border border-line p-3 has-[:checked]:border-blush-strong">
              <input type="radio" name="outcome" value={o.value} checked={choice === o.value} onChange={() => setChoice(o.value)} className="mt-1 size-4 accent-[var(--pp-blush-strong)]" />
              <span><span className="block font-medium">{o.label}</span><span className="block text-sm text-ink-muted">{o.body}</span></span>
            </label>
          ))}
        </div>
        {state.fieldErrors?.outcome ? <p className="mt-1 text-sm text-danger">{state.fieldErrors.outcome}</p> : null}
      </fieldset>
      {refundableCents > 0 ? (
        <TextField
          label="Refund to the client (optional)"
          name="refund"
          inputMode="decimal"
          defaultValue={state.values?.refund}
          error={state.fieldErrors?.refund}
          hint={`In dollars. Up to ${formatCents(refundableCents)} was paid by card and can be refunded.`}
        />
      ) : null}
      <TextAreaField label="What was decided" name="note" rows={3} maxLength={2000} defaultValue={state.values?.note} error={state.fieldErrors?.note} hint="Both people see this on the booking history." />
      <SubmitButton pendingLabel="Saving…" className="sm:w-auto sm:self-start">Settle dispute</SubmitButton>
    </form>
  );
}
