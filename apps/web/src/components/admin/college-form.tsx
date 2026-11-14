"use client";

import { useActionState } from "react";
import { saveCollege } from "@/app/admin/actions";
import { CheckboxField, FormMessage, SubmitButton, TextField, type FormState } from "@/components/forms/fields";

export interface CollegeValues {
  name: string;
  shortName: string;
  city: string;
  state: string;
  domains: string;
  lat: string;
  lng: string;
  isActive: boolean;
}

export function CollegeForm({ collegeId, initial }: { collegeId: string | null; initial: CollegeValues }) {
  const [state, action] = useActionState<FormState, FormData>(saveCollege.bind(null, collegeId), {});
  const v = state.values;
  const e = state.fieldErrors ?? {};
  const val = (k: Exclude<keyof CollegeValues, "isActive">) => v?.[k] ?? initial[k];
  return (
    <form key={v ? JSON.stringify(v) : "initial"} action={action} className="flex flex-col gap-5">
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
        <TextField label="Full name" name="name" defaultValue={val("name")} error={e.name} placeholder="California Polytechnic State University" />
        <TextField label="Short name (optional)" name="shortName" defaultValue={val("shortName")} error={e.shortName} placeholder="Cal Poly SLO" hint="Shown in the app header." />
      </div>
      <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
        <TextField label="City" name="city" defaultValue={val("city")} error={e.city} />
        <TextField label="State" name="state" defaultValue={val("state")} error={e.state} maxLength={2} placeholder="CA" />
      </div>
      <TextField
        label="Student email domains"
        name="domains"
        defaultValue={val("domains")}
        error={e.domains}
        placeholder="calpoly.edu"
        hint="People who sign up with these get Student Verified. Separate several with commas."
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Campus latitude (optional)" name="lat" inputMode="decimal" defaultValue={val("lat")} error={e.lat} />
        <TextField label="Campus longitude (optional)" name="lng" inputMode="decimal" defaultValue={val("lng")} error={e.lng} />
      </div>
      <p className="-mt-3 text-xs text-ink-muted">Used to show distance from campus. Copy them from a map pin.</p>
      <CheckboxField name="isActive" defaultChecked={v ? v.isActive === "true" : initial.isActive} error={e.isActive}>
        <span className="font-medium">Open for sign-up</span>
        <span className="block text-ink-muted">People can pick this college. Turning it off hides it from new sign-ups; current members keep it.</span>
      </CheckboxField>
      <SubmitButton pendingLabel="Saving…" className="sm:w-auto sm:self-start">
        {collegeId ? "Save college" : "Add college"}
      </SubmitButton>
    </form>
  );
}
