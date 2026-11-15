"use client";

import { useActionState } from "react";
import { saveReview } from "@/app/review-actions";
import { CheckboxField, FormMessage, SubmitButton, TextAreaField, keepChoice, type FormState } from "@/components/forms/fields";
import { StarInput } from "@/components/reviews/star-input";

export function ReviewForm({
  bookingId,
  existing,
  technicianName,
}: {
  bookingId: string;
  existing: { id: string; rating: number; body: string | null; anonymous: boolean } | null;
  technicianName: string;
}) {
  const [state, action] = useActionState<FormState, FormData>(saveReview.bind(null, bookingId, existing?.id ?? null), {});
  const v = state.values;
  return (
    <form action={action} onReset={keepChoice} className="flex flex-col gap-5">
      <FormMessage state={state} />
      <StarInput label={`How was your appointment with ${technicianName}?`} initial={v?.rating ? Number(v.rating) : existing?.rating} error={state.fieldErrors?.rating} />
      <TextAreaField
        label="Tell others about it (optional)"
        name="body"
        rows={5}
        maxLength={2000}
        defaultValue={v?.body ?? existing?.body ?? ""}
        error={state.fieldErrors?.body}
        hint="What you had done, how it turned out, how it's holding up. Don't include phone numbers or addresses."
      />
      <CheckboxField name="anonymous" defaultChecked={v ? v.anonymous === "on" : existing?.anonymous}>
        Post anonymously. Your review shows as “Anonymous Verified Customer” instead of your first name and initial.
      </CheckboxField>
      {!existing ? (
        <CheckboxField name="confirmed" defaultChecked={v?.confirmed === "on"} error={state.fieldErrors?.confirmed}>
          This review is about my real appointment and is my honest experience.
        </CheckboxField>
      ) : null}
      <SubmitButton pendingLabel="Posting…" className="sm:w-auto sm:self-start">{existing ? "Save changes" : "Post review"}</SubmitButton>
    </form>
  );
}
