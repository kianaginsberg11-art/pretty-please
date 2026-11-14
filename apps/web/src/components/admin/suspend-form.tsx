"use client";

import { useActionState } from "react";
import { setAccountSuspended } from "@/app/admin/actions";
import { FormMessage, SubmitButton, TextAreaField, type FormState } from "@/components/forms/fields";

/** Suspend needs a reason the person will read; restore takes an optional note for the log. */
export function SuspendForm({ userId, suspended, blockedReason }: { userId: string; suspended: boolean; blockedReason?: string }) {
  const [state, action] = useActionState<FormState, FormData>(setAccountSuspended.bind(null, userId, !suspended), {});
  if (blockedReason) return <p className="text-sm text-ink-muted">{blockedReason}</p>;
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <TextAreaField
        label={suspended ? "Note for the log (optional)" : "Reason"}
        name="reason"
        rows={3}
        defaultValue={state.values?.reason}
        error={state.fieldErrors?.reason}
        hint={suspended ? "Only admins see this." : "They see this when they sign in."}
      />
      <SubmitButton variant={suspended ? "primary" : "danger"} pendingLabel="Saving…">
        {suspended ? "Restore account" : "Suspend account"}
      </SubmitButton>
    </form>
  );
}
