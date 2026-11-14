"use client";

import { useActionState } from "react";
import { deleteAccount } from "@/app/account/actions";
import { FormMessage, SubmitButton, TextField, type FormState } from "@/components/forms/fields";

export function DeleteAccountForm() {
  const [state, action] = useActionState<FormState, FormData>(deleteAccount, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <TextField label="Type DELETE to confirm" name="confirm" autoComplete="off" autoCapitalize="characters" error={state.fieldErrors?.confirm} />
      <SubmitButton variant="danger" pendingLabel="Deleting…">Delete my account</SubmitButton>
    </form>
  );
}
