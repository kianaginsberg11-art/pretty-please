"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { SignupChoice } from "@pp/core";
import { signUp } from "@/app/auth/actions";
import { CheckboxField, FormMessage, SubmitButton, TextField, type FormState } from "@/components/forms/fields";

const CHOICE_LABEL: Record<SignupChoice, string> = {
  customer: "Booking beauty services",
  technician: "Offering beauty services",
  both: "Booking and offering services",
};

export function SignupForm({ choice }: { choice: SignupChoice | null }) {
  const [state, action] = useActionState<FormState, FormData>(signUp, {});
  const v = state.values ?? {};
  const e = state.fieldErrors ?? {};
  const selected = (v.choice as SignupChoice | undefined) || choice;

  return (
    <form action={action} noValidate className="flex flex-col gap-4">
      <FormMessage state={state} />
      {selected ? (
        <div className="flex items-center justify-between rounded-xl bg-blush-tint/60 px-4 py-3 text-sm">
          <span>
            <span className="text-ink-muted">Using Pretty Please for </span>
            <span className="font-medium text-ink">{CHOICE_LABEL[selected].toLowerCase()}</span>
          </span>
          <Link href="/onboarding/role" className="py-2 font-medium text-blush-strong underline-offset-4 hover:underline">
            Change
          </Link>
          <input type="hidden" name="choice" value={selected} />
        </div>
      ) : (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-sm font-medium">How will you use Pretty Please?</legend>
          {(Object.keys(CHOICE_LABEL) as SignupChoice[]).map((c) => (
            <label key={c} className="flex cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-sm">
              <input type="radio" name="choice" value={c} className="size-4 accent-[var(--pp-blush-strong)]" />
              {CHOICE_LABEL[c]}
            </label>
          ))}
          {e.choice ? <p className="text-sm text-danger">{e.choice}</p> : null}
        </fieldset>
      )}
      <div className="grid grid-cols-2 gap-3">
        <TextField label="First name" name="firstName" autoComplete="given-name" defaultValue={v.firstName} error={e.firstName} />
        <TextField label="Last name" name="lastName" autoComplete="family-name" defaultValue={v.lastName} error={e.lastName} />
      </div>
      <TextField
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        inputMode="email"
        defaultValue={v.email}
        error={e.email}
        hint="Students: sign up with your school email (like @calpoly.edu or @cuesta.edu) and your profile gets a Student Verified badge."
      />
      <TextField label="Password" name="password" type="password" autoComplete="new-password" error={e.password} hint="At least 8 characters." />
      <div className="flex flex-col gap-1 pt-1">
        <CheckboxField name="adult" error={e.adult}>
          I&apos;m 18 or older.
        </CheckboxField>
        <CheckboxField name="terms" error={e.terms}>
          I agree to the{" "}
          <Link href="/legal/terms" target="_blank" className="font-medium text-blush-strong underline underline-offset-2">
            Terms of Service
          </Link>{" "}
          and{" "}
          <Link href="/legal/privacy" target="_blank" className="font-medium text-blush-strong underline underline-offset-2">
            Privacy Policy
          </Link>
          .
        </CheckboxField>
      </div>
      <SubmitButton pendingLabel="Creating your account…">Create account</SubmitButton>
    </form>
  );
}
