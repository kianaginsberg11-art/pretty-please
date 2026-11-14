"use client";

import { useActionState } from "react";
import { submitApplication } from "@/app/pro/actions";
import { FormMessage, SubmitButton, type FormState } from "@/components/forms/fields";

export function SubmitApplication({ ready }: { ready: boolean }) {
  const [state, action] = useActionState<FormState>(submitApplication, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <FormMessage state={state} />
      {state.notice ? null : (
        <>
          <SubmitButton pendingLabel="Submitting…" disabled={!ready}>
            Submit for review
          </SubmitButton>
          {!ready ? <p className="text-center text-sm text-ink-muted">Finish every step above to submit.</p> : null}
        </>
      )}
    </form>
  );
}
