"use client";

import { useActionState } from "react";
import { requestPasswordReset, updatePassword } from "@/app/auth/actions";
import { FormMessage, SubmitButton, TextField, type FormState } from "@/components/forms/fields";

export function ForgotPasswordForm() {
  const [state, action] = useActionState<FormState, FormData>(requestPasswordReset, {});
  return (
    <form action={action} noValidate className="flex flex-col gap-4">
      <FormMessage state={state} />
      <TextField label="Email" name="email" type="email" autoComplete="email" error={state.fieldErrors?.email} />
      <SubmitButton pendingLabel="Sending…">Send reset link</SubmitButton>
    </form>
  );
}

export function ResetPasswordForm() {
  const [state, action] = useActionState<FormState, FormData>(updatePassword, {});
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} noValidate className="flex flex-col gap-4">
      <FormMessage state={state} />
      <TextField label="New password" name="password" type="password" autoComplete="new-password" error={e.password} hint="At least 8 characters." />
      <TextField label="Confirm new password" name="confirm" type="password" autoComplete="new-password" error={e.confirm} />
      <SubmitButton pendingLabel="Saving…">Save new password</SubmitButton>
    </form>
  );
}
