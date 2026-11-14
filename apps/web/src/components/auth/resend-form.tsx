"use client";

import { useActionState } from "react";
import { resendConfirmation } from "@/app/auth/actions";
import { FormMessage, SubmitButton, type FormState } from "@/components/forms/fields";

export function ResendForm({ email }: { email: string }) {
  const [state, action] = useActionState<FormState, FormData>(resendConfirmation, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="email" value={email} />
      <FormMessage state={state} />
      <SubmitButton variant="secondary" pendingLabel="Sending…">
        Send the link again
      </SubmitButton>
    </form>
  );
}
