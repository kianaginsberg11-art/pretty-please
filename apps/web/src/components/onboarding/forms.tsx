"use client";

import Link from "next/link";
import { useActionState } from "react";
import { clsx } from "clsx";
import { saveCommunity, savePreferences, skipStep, startAccount, startTechnician } from "@/app/onboarding/actions";
import { CheckboxField, FormMessage, SubmitButton, TextField, type FormState } from "@/components/forms/fields";

const CHOICES = [
  { value: "customer", label: "I'm looking for beauty services." },
  { value: "technician", label: "I offer beauty services." },
  { value: "both", label: "Both!" },
];

const radioCard =
  "flex cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3.5 text-[15px] has-[:checked]:border-blush-strong has-[:checked]:bg-blush-tint/50";

export function StartForm({ firstName, lastName }: { firstName: string; lastName: string }) {
  const [state, action] = useActionState<FormState, FormData>(startAccount, {});
  const v = state.values ?? {};
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} noValidate className="flex flex-col gap-5">
      <FormMessage state={state} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-medium">How will you use Pretty Please?</legend>
        {CHOICES.map((c) => (
          <label key={c.value} className={radioCard}>
            <input type="radio" name="choice" value={c.value} defaultChecked={v.choice === c.value} className="size-4 accent-[var(--pp-blush-strong)]" />
            {c.label}
          </label>
        ))}
        {e.choice ? <p className="text-sm text-danger">{e.choice}</p> : null}
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <TextField label="First name" name="firstName" autoComplete="given-name" defaultValue={v.firstName ?? firstName} error={e.firstName} />
        <TextField label="Last name" name="lastName" autoComplete="family-name" defaultValue={v.lastName ?? lastName} error={e.lastName} />
      </div>
      <div className="flex flex-col gap-1">
        <CheckboxField name="adult" error={e.adult}>I&apos;m 18 or older.</CheckboxField>
        <CheckboxField name="terms" error={e.terms}>
          I agree to the{" "}
          <Link href="/legal/terms" target="_blank" className="font-medium text-blush-strong underline underline-offset-2">Terms of Service</Link> and{" "}
          <Link href="/legal/privacy" target="_blank" className="font-medium text-blush-strong underline underline-offset-2">Privacy Policy</Link>.
        </CheckboxField>
      </div>
      <SubmitButton pendingLabel="Saving…">Continue</SubmitButton>
    </form>
  );
}

export function CommunityForm({
  colleges,
  current,
  returnTo,
}: {
  colleges: { id: string; name: string; city: string; state: string }[];
  current: string | null;
  returnTo?: "profile";
}) {
  const [state, action] = useActionState<FormState, FormData>(saveCommunity, {});
  return (
    <form action={action} className="flex flex-col gap-5">
      <FormMessage state={state} />
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">College community</legend>
        {colleges.map((c) => (
          <label key={c.id} className={radioCard}>
            <input type="radio" name="college" value={c.id} defaultChecked={current === c.id} className="size-4 accent-[var(--pp-blush-strong)]" />
            <span>
              <span className="block font-medium">{c.name}</span>
              <span className="block text-sm text-ink-muted">
                {c.city}, {c.state}
              </span>
            </span>
          </label>
        ))}
        <label className={radioCard}>
          <input type="radio" name="college" value="none" defaultChecked={returnTo === "profile" && current === null} className="size-4 accent-[var(--pp-blush-strong)]" />
          Other / Not affiliated
        </label>
      </fieldset>
      <p className="text-sm text-ink-muted">
        Choosing a community doesn&apos;t say you&apos;re a student. Sign up with your college email to get a Student Verified badge.
      </p>
      {returnTo ? <input type="hidden" name="returnTo" value={returnTo} /> : null}
      <SubmitButton pendingLabel="Saving…">{returnTo ? "Save community" : "Continue"}</SubmitButton>
    </form>
  );
}

export function PreferencesForm({
  categories,
  initial,
  returnTo,
}: {
  categories: { id: string; name: string }[];
  initial: { categoryIds: string[]; area: string; reminders: boolean; promos: boolean };
  returnTo?: "profile";
}) {
  const [state, action] = useActionState<FormState, FormData>(savePreferences, {});
  return (
    <div className="flex flex-col gap-3">
      <form action={action} className="flex flex-col gap-6">
        <FormMessage state={state} />
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Which services are you interested in?</legend>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <label
                key={c.id}
                className={clsx(
                  "cursor-pointer rounded-none border border-line bg-surface px-4 py-2.5 text-sm font-medium",
                  "has-[:checked]:border-blush-strong has-[:checked]:bg-blush-tint has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blush-strong",
                )}
              >
                <input type="checkbox" name="categories" value={c.id} defaultChecked={initial.categoryIds.includes(c.id)} className="sr-only" />
                {c.name}
              </label>
            ))}
          </div>
        </fieldset>
        <TextField
          label="What city or campus area should we search around?"
          name="area"
          defaultValue={initial.area}
          placeholder="San Luis Obispo"
          hint="You can change this anytime. We never need your exact location."
        />
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-sm font-medium">Notifications</legend>
          <CheckboxField name="reminders" defaultChecked={initial.reminders}>
            Remind me before my appointments
          </CheckboxField>
          <CheckboxField name="promos" defaultChecked={initial.promos}>
            Send me news and offers from Pretty Please
          </CheckboxField>
        </fieldset>
        {returnTo ? <input type="hidden" name="returnTo" value={returnTo} /> : null}
        <SubmitButton pendingLabel="Saving…">{returnTo ? "Save preferences" : "Continue"}</SubmitButton>
      </form>
      {returnTo ? null : (
        <form action={skipStep.bind(null, "preferences")}>
          <button type="submit" className="min-h-11 w-full rounded-none text-sm font-medium text-ink-muted hover:text-ink">
            Skip for now
          </button>
        </form>
      )}
    </div>
  );
}

export function ProStartForm({ initial }: { initial: { displayName: string; businessName: string } }) {
  const [state, action] = useActionState<FormState, FormData>(startTechnician, {});
  const v = state.values ?? initial;
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} noValidate className="flex flex-col gap-4">
      <FormMessage state={state} />
      <TextField
        label="Professional display name"
        name="displayName"
        defaultValue={v.displayName}
        error={e.displayName}
        placeholder="Sophia's Gel-X Nails"
        hint="How clients will see you in search."
      />
      <TextField label="Business or brand name (optional)" name="businessName" defaultValue={v.businessName} error={e.businessName} />
      <p className="text-sm text-ink-muted">
        Next you&apos;ll add your services, photos and hours from your dashboard, then submit for review. Your free month starts when
        you&apos;re approved.
      </p>
      <SubmitButton pendingLabel="Saving…">Start my application</SubmitButton>
    </form>
  );
}
