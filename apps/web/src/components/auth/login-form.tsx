"use client";

import Link from "next/link";
import { useActionState } from "react";
import { logIn } from "@/app/auth/actions";
import { FormMessage, SubmitButton, TextField, type FormState } from "@/components/forms/fields";
import { ResendForm } from "./resend-form";

export function LoginForm({ next, initial }: { next: string; initial: FormState }) {
  const [state, action] = useActionState<FormState, FormData>(logIn, initial);
  const v = state.values ?? {};
  const e = state.fieldErrors ?? {};
  return (
    <div className="flex flex-col gap-4">
      <form action={action} noValidate className="flex flex-col gap-4">
        <FormMessage state={state} />
        <input type="hidden" name="next" value={next} />
        <TextField label="Email" name="email" type="email" autoComplete="email" inputMode="email" defaultValue={v.email} error={e.email} />
        <TextField label="Password" name="password" type="password" autoComplete="current-password" error={e.password} />
        <div className="-mt-1 text-right">
          <Link href="/forgot-password" className="py-2 text-sm font-medium text-blush-strong underline-offset-4 hover:underline">
            Forgot your password?
          </Link>
        </div>
        <SubmitButton pendingLabel="Logging in…">Log in</SubmitButton>
      </form>
      {v.unconfirmed ? <ResendForm email={v.email ?? ""} /> : null}
    </div>
  );
}
