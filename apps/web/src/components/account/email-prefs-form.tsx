"use client";

import { useActionState } from "react";
import { saveEmailPreferences } from "@/app/notification-actions";
import { CheckboxField, FormMessage, SubmitButton, keepChoice, type FormState } from "@/components/forms/fields";

export function EmailPrefsForm({ initial }: { initial: { messages: boolean; reminders: boolean; reviews: boolean } }) {
  const [state, action] = useActionState<FormState, FormData>(saveEmailPreferences, {});
  return (
    <form action={action} onReset={keepChoice} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <div className="rounded-card border border-line bg-surface p-4">
        <p className="font-medium">Always on</p>
        <p className="text-sm text-ink-muted">Booking requests, confirmations, cancellations, changes of time and account notices. You need these to keep your appointments.</p>
      </div>
      <CheckboxField name="email_messages" defaultChecked={initial.messages}>
        New messages, if you haven&apos;t read them in the app within 10 minutes
      </CheckboxField>
      <CheckboxField name="email_reminders" defaultChecked={initial.reminders}>
        Reminders: the day before an appointment, requests about to expire, and trial dates
      </CheckboxField>
      <CheckboxField name="email_reviews" defaultChecked={initial.reviews}>
        Review invitations and new reviews
      </CheckboxField>
      <SubmitButton pendingLabel="Saving…">Save</SubmitButton>
      <p className="text-xs text-ink-muted">Everything still shows up in Notifications in the app.</p>
    </form>
  );
}
