"use client";

import { useActionState, useState } from "react";
import { adminExtendTrial, adminRefund } from "@/app/payment-actions";
import { FormMessage, SubmitButton, TextField, type FormState } from "@/components/forms/fields";
import { Button } from "@/components/ui/button";

export function ExtendTrialForm({ technicianId, name }: { technicianId: string; name: string }) {
  const [state, action] = useActionState<FormState, FormData>(adminExtendTrial.bind(null, technicianId), {});
  const [open, setOpen] = useState(Boolean(state.error || state.fieldErrors));
  if (!open) {
    return (
      <Button variant="secondary" className="min-h-11" onClick={() => setOpen(true)}>
        Extend trial<span className="sr-only"> for {name}</span>
      </Button>
    );
  }
  return (
    <form action={action} className="flex w-full flex-col gap-3 rounded-xl border border-line p-3">
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-[120px_1fr]">
        <TextField label="Extra days" name="days" inputMode="numeric" defaultValue={state.values?.days ?? "14"} error={state.fieldErrors?.days} />
        <TextField label="Why" name="reason" defaultValue={state.values?.reason} error={state.fieldErrors?.reason} hint="Kept in the audit log." />
      </div>
      <div className="flex gap-2">
        <SubmitButton pendingLabel="Extending…" className="sm:w-auto">Extend trial</SubmitButton>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}

export function RefundForm({ bookingId, maxLabel }: { bookingId: string; maxLabel: string }) {
  const [state, action] = useActionState<FormState, FormData>(adminRefund.bind(null, bookingId), {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
        <TextField label="Amount ($)" name="amount" inputMode="decimal" defaultValue={state.values?.amount} error={state.fieldErrors?.amount} hint={`Up to ${maxLabel}`} />
        <TextField label="Reason" name="reason" defaultValue={state.values?.reason} error={state.fieldErrors?.reason} hint="The client sees this on their booking." />
      </div>
      <SubmitButton variant="danger" pendingLabel="Refunding…" className="sm:w-auto sm:self-start">Refund to the client&apos;s card</SubmitButton>
    </form>
  );
}
