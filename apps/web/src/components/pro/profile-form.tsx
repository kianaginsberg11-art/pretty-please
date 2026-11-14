"use client";

import { useActionState } from "react";
import { updateProfile } from "@/app/pro/actions";
import { FormMessage, SelectField, SubmitButton, TextAreaField, TextField, type FormState } from "@/components/forms/fields";

export interface ProfileFormInitial {
  displayName: string;
  businessName: string;
  headline: string;
  bio: string;
  experience: string;
  yearsExperience: string;
  collegeId: string;
  gradYear: string;
  major: string;
  academicYear: string;
  slug: string;
  instagram: string;
  tiktok: string;
  website: string;
}

export function ProfileForm({ initial, colleges }: { initial: ProfileFormInitial; colleges: { id: string; name: string }[] }) {
  const [state, action] = useActionState<FormState, FormData>(updateProfile, {});
  const v = { ...initial, ...(state.values ?? {}) };
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} noValidate className="flex flex-col gap-8">
      <FormMessage state={state} />

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-1 text-lg font-semibold">The basics</legend>
        <TextField label="Display name" name="displayName" defaultValue={v.displayName} error={e.displayName} hint="How clients see you in search." />
        <TextField label="Business or brand name (optional)" name="businessName" defaultValue={v.businessName} error={e.businessName} />
        <TextField
          label="Main specialty"
          name="headline"
          defaultValue={v.headline}
          error={e.headline}
          placeholder="Gel-X Nail Specialist"
          hint="Shown under your name on listing cards."
        />
        <TextAreaField
          label="About you"
          name="bio"
          rows={6}
          defaultValue={v.bio}
          error={e.bio}
          hint="Who you are, what you love doing, your style, and anything clients should know before booking."
        />
        <TextAreaField label="Experience (optional)" name="experience" rows={3} defaultValue={v.experience} error={e.experience} />
        <TextField
          label="Years of experience (optional)"
          name="yearsExperience"
          inputMode="numeric"
          defaultValue={v.yearsExperience}
          error={e.yearsExperience}
          className="max-w-48"
        />
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-1 text-lg font-semibold">School (optional)</legend>
        <SelectField
          label="College affiliation"
          name="collegeId"
          defaultValue={v.collegeId || "none"}
          options={[...colleges.map((c) => ({ value: c.id, label: c.name })), { value: "none", label: "Not affiliated" }]}
        />
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label="Graduation year" name="gradYear" inputMode="numeric" defaultValue={v.gradYear} error={e.gradYear} />
          <TextField label="Major" name="major" defaultValue={v.major} error={e.major} />
          <TextField label="Year" name="academicYear" defaultValue={v.academicYear} error={e.academicYear} placeholder="Junior" />
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-1 text-lg font-semibold">Social links (optional)</legend>
        <TextField label="Instagram" name="instagram" defaultValue={v.instagram} placeholder="@yourhandle" autoCapitalize="none" />
        <TextField label="TikTok" name="tiktok" defaultValue={v.tiktok} placeholder="@yourhandle" autoCapitalize="none" />
        <TextField label="Website" name="website" defaultValue={v.website} placeholder="yourportfolio.com" autoCapitalize="none" inputMode="url" />
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-1 text-lg font-semibold">Profile address</legend>
        <TextField
          label="Profile link"
          name="slug"
          defaultValue={v.slug}
          error={e.slug}
          autoCapitalize="none"
          hint={`Your page lives at /t/${v.slug}. Lowercase letters, numbers and dashes. Changing it breaks links you've already shared.`}
        />
      </fieldset>

      <SubmitButton pendingLabel="Saving…">Save profile</SubmitButton>
    </form>
  );
}
