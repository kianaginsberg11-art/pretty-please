"use client";

import { useActionState } from "react";
import { CREDENTIAL_KIND_LABEL, CREDENTIAL_KINDS } from "@pp/core";
import { addCredential } from "@/app/pro/actions";
import { CheckboxField, FormMessage, SelectField, SubmitButton, TextField, type FormState } from "@/components/forms/fields";

export function CredentialForm() {
  const [state, action] = useActionState<FormState, FormData>(addCredential, {});
  const v = state.values ?? {};
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} noValidate className="flex flex-col gap-4" key={state.notice ?? "form"}>
      <FormMessage state={state} />
      <SelectField
        label="Type"
        name="kind"
        defaultValue={v.kind || "gov_license"}
        options={CREDENTIAL_KINDS.map((k) => ({ value: k, label: CREDENTIAL_KIND_LABEL[k] }))}
      />
      <TextField label="Name" name="title" defaultValue={v.title} error={e.title} placeholder="Manicurist License" />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Issued by (optional)" name="issuingAuthority" defaultValue={v.issuingAuthority} placeholder="California Board of Barbering and Cosmetology" />
        <TextField label="License type (optional)" name="licenseType" defaultValue={v.licenseType} placeholder="Manicurist" />
        <TextField label="License number (optional)" name="licenseNumber" defaultValue={v.licenseNumber} hint="Only Pretty Please staff see this." />
        <TextField label="Expires (optional)" name="expiresOn" type="date" defaultValue={v.expiresOn} error={e.expiresOn} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="document" className="text-sm font-medium">
          Photo or PDF of the document (optional)
        </label>
        <input id="document" name="document" type="file" accept="image/*,application/pdf" className="text-sm file:mr-3 file:min-h-11 file:rounded-full file:border file:border-line file:bg-surface file:px-4 file:font-medium" />
        {e.document ? <p className="text-sm text-danger">{e.document}</p> : <p className="text-xs text-ink-muted">Private. Helps us verify it faster.</p>}
      </div>
      <CheckboxField name="isPublic" defaultChecked>
        Show this on my public profile
      </CheckboxField>
      <SubmitButton pendingLabel="Adding…">Add credential</SubmitButton>
    </form>
  );
}
