"use client";

import { useActionState } from "react";
import { rateClient } from "@/app/review-actions";
import { FormMessage, SubmitButton, TextAreaField, keepChoice, type FormState } from "@/components/forms/fields";
import { StarInput } from "@/components/reviews/star-input";

export function RateClientForm({ bookingId, clientName }: { bookingId: string; clientName: string }) {
  const [state, action] = useActionState<FormState, FormData>(rateClient.bind(null, bookingId), {});
  return (
    <form action={action} onReset={keepChoice} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <StarInput label={`How was ${clientName} as a client?`} initial={state.values?.rating ? Number(state.values.rating) : undefined} error={state.fieldErrors?.rating} />
      <TextAreaField label="Note for Pretty Please (optional)" name="note" rows={2} maxLength={500} defaultValue={state.values?.note} error={state.fieldErrors?.note} hint={`Private. ${clientName} never sees this.`} />
      <SubmitButton variant="secondary" pendingLabel="Saving…" className="sm:w-auto sm:self-start">Save rating</SubmitButton>
    </form>
  );
}
