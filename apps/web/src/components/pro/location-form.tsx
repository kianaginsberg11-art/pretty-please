"use client";

import { useActionState, useState } from "react";
import { LOCATION_KIND_LABEL, LOCATION_KINDS } from "@pp/core";
import { addLocation } from "@/app/pro/actions";
import { FormMessage, SelectField, SubmitButton, TextAreaField, TextField, type FormState } from "@/components/forms/fields";

export function LocationForm({ colleges, defaultCollegeId }: { colleges: { id: string; name: string }[]; defaultCollegeId: string | null }) {
  const [state, action] = useActionState<FormState, FormData>(addLocation, {});
  const [kind, setKind] = useState<string>("home_studio");
  const v = state.values ?? {};
  const e = state.fieldErrors ?? {};
  const fixedPlace = kind === "establishment" || kind === "home_studio";
  return (
    <form action={action} noValidate className="flex flex-col gap-4">
      <FormMessage state={state} />
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Where do appointments happen?</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {LOCATION_KINDS.map((k) => (
            <label
              key={k}
              className="flex cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-[15px] has-[:checked]:border-blush-strong has-[:checked]:bg-blush-tint/50"
            >
              <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="size-4 accent-[var(--pp-blush-strong)]" />
              {LOCATION_KIND_LABEL[k]}
            </label>
          ))}
        </div>
      </fieldset>
      <TextField
        label="Area clients will see"
        name="publicLabel"
        defaultValue={v.publicLabel}
        error={e.publicLabel}
        placeholder={kind === "mobile" ? "Anywhere near campus" : "Near Cal Poly"}
        hint="Keep it general. Never put your street address here."
      />
      <SelectField
        label="Nearby campus"
        name="collegeId"
        defaultValue={v.collegeId || defaultCollegeId || "none"}
        options={[...colleges.map((c) => ({ value: c.id, label: c.name })), { value: "none", label: "None" }]}
        hint="Helps students near that campus find you."
      />
      {fixedPlace ? (
        <fieldset className="flex flex-col gap-4 rounded-card border border-line bg-surface-muted/60 p-4">
          <legend className="px-1 text-sm font-medium">Exact address (optional)</legend>
          <p className="-mt-1 text-sm text-ink-muted">Only shown to a client after you confirm their booking. Never on your public profile.</p>
          <TextField label="Street address" name="line1" defaultValue={v.line1} error={e.line1} autoComplete="address-line1" />
          <TextField label="Apartment, suite (optional)" name="line2" defaultValue={v.line2} autoComplete="address-line2" />
          <div className="grid grid-cols-[1fr_8rem] gap-3">
            <TextField label="City" name="city" defaultValue={v.city} error={e.city} autoComplete="address-level2" />
            <TextField label="ZIP" name="postalCode" defaultValue={v.postalCode} error={e.postalCode} inputMode="numeric" autoComplete="postal-code" />
          </div>
          <TextAreaField label="Directions (optional)" name="accessNotes" rows={2} defaultValue={v.accessNotes} placeholder="Gate code, parking, which door…" />
        </fieldset>
      ) : null}
      <SubmitButton pendingLabel="Adding…">Add area</SubmitButton>
    </form>
  );
}
