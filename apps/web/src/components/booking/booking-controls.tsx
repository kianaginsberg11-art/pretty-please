"use client";

import { useActionState, useState, useTransition } from "react";
import { REPORT_CATEGORY_LABEL, type ReportCategory } from "@pp/core";
import { answerNewTime, cancelBooking, loadSlots, markOutcome, proposeTime, reportIssue, respondToBooking } from "@/app/booking-actions";
import { FormMessage, SubmitButton, TextAreaField, keepChoice, type FormState } from "@/components/forms/fields";
import { Button } from "@/components/ui/button";
import { SlotPicker } from "@/components/booking/slot-picker";

/** Accept, or decline with an optional message. */
export function RespondControls({ id, clientName }: { id: string; clientName: string }) {
  const [acceptState, accept] = useActionState<FormState, FormData>(respondToBooking.bind(null, id, true), {});
  const [declineState, decline] = useActionState<FormState, FormData>(respondToBooking.bind(null, id, false), {});
  const [declining, setDeclining] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <FormMessage state={acceptState} />
      <FormMessage state={declineState} />
      {!declining ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <form action={accept} className="sm:flex-1">
            <SubmitButton pendingLabel="Accepting…">Accept request</SubmitButton>
          </form>
          <Button variant="secondary" className="min-h-12 sm:flex-1" onClick={() => setDeclining(true)}>
            Decline
          </Button>
        </div>
      ) : (
        <form action={decline} className="flex flex-col gap-3">
          <TextAreaField label={`Message to ${clientName} (optional)`} name="reason" rows={2} maxLength={500} defaultValue={declineState.values?.reason} hint="For example, suggest another day that works." error={declineState.fieldErrors?.reason} />
          <div className="flex flex-col gap-2 sm:flex-row">
            <SubmitButton variant="danger" pendingLabel="Declining…" className="sm:w-auto">Decline request</SubmitButton>
            <Button type="button" variant="ghost" onClick={() => setDeclining(false)}>Back</Button>
          </div>
        </form>
      )}
    </div>
  );
}

/** Cancel with a reason. Technicians must give one. */
export function CancelControls({ id, side, pending, warning }: { id: string; side: "customer" | "technician"; pending: boolean; warning: string | null }) {
  const [state, action] = useActionState<FormState, FormData>(cancelBooking.bind(null, id, side), {});
  const [open, setOpen] = useState(false);
  if (state.notice) return <FormMessage state={state} />;
  if (!open) {
    return (
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {pending ? "Cancel request" : "Cancel booking"}
      </Button>
    );
  }
  return (
    <form action={action} onReset={keepChoice} className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
      <FormMessage state={state} />
      {warning ? <p className="rounded-xl bg-[#FBF0DC] px-3 py-2 text-sm text-[#7A4F12]">{warning}</p> : null}
      <TextAreaField
        label={side === "technician" ? "Tell your client why" : "Reason (optional)"}
        name="reason"
        rows={2}
        maxLength={500}
        required={side === "technician"}
        defaultValue={state.values?.reason}
      />
      <div className="flex flex-col gap-2 sm:flex-row">
        <SubmitButton variant="danger" pendingLabel="Cancelling…" className="sm:w-auto">{pending ? "Cancel request" : "Cancel booking"}</SubmitButton>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Keep it</Button>
      </div>
    </form>
  );
}

/** Suggest a new time; the other person approves it. */
export function RescheduleControls({ id, serviceId, addonIds, timezone }: { id: string; serviceId: string; addonIds: string[]; timezone: string }) {
  const [open, setOpen] = useState(false);
  const [slots, setSlots] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [pending, start] = useTransition();
  if (!open) {
    return (
      <Button
        variant="secondary"
        onClick={() => {
          setOpen(true);
          setLoading(true);
          loadSlots(serviceId, addonIds, id).then((r) => {
            setSlots(r.slots);
            setError(r.error);
            setLoading(false);
          });
        }}
      >
        Suggest a new time
      </Button>
    );
  }
  return (
    <div className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
      <h3 className="font-semibold">Suggest a new time</h3>
      <SlotPicker slots={slots} timezone={timezone} value={value} onChange={setValue} loading={loading} error={error} name="newTime" />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button
          disabled={!value || pending}
          onClick={() =>
            start(async () => {
              const r = await proposeTime(id, value);
              if (r.error) setError(r.error);
              else setOpen(false);
            })
          }
        >
          {pending ? "Sending…" : "Send new time"}
        </Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>Back</Button>
      </div>
      <p className="text-xs text-ink-muted">Your booking keeps its current time until the other person agrees.</p>
    </div>
  );
}

export function NewTimeAnswer({ id, mine, side }: { id: string; mine: boolean; side: "customer" | "technician" }) {
  const [yes, accept] = useActionState<FormState, FormData>(answerNewTime.bind(null, id, side, true), {});
  const [no, decline] = useActionState<FormState, FormData>(answerNewTime.bind(null, id, side, false), {});
  return (
    <div className="flex flex-col gap-2">
      <FormMessage state={yes} />
      <FormMessage state={no} />
      <div className="flex flex-col gap-2 sm:flex-row">
        {!mine ? (
          <form action={accept}>
            <SubmitButton pendingLabel="Moving…" className="sm:w-auto">Accept new time</SubmitButton>
          </form>
        ) : null}
        <form action={decline}>
          <SubmitButton variant="secondary" pendingLabel="…" className="sm:w-auto">{mine ? "Withdraw new time" : "Keep original time"}</SubmitButton>
        </form>
      </div>
    </div>
  );
}

export function OutcomeControls({ id }: { id: string }) {
  const [done, complete] = useActionState<FormState, FormData>(markOutcome.bind(null, id, "completed"), {});
  const [noShow, markNoShow] = useActionState<FormState, FormData>(markOutcome.bind(null, id, "no_show"), {});
  return (
    <div className="flex flex-col gap-2">
      <FormMessage state={done} />
      <FormMessage state={noShow} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <form action={complete}>
          <SubmitButton pendingLabel="Saving…" className="sm:w-auto">Mark completed</SubmitButton>
        </form>
        <form action={markNoShow}>
          <SubmitButton variant="secondary" pendingLabel="Saving…" className="sm:w-auto">Client didn&apos;t show</SubmitButton>
        </form>
      </div>
    </div>
  );
}

export function IssueControls({ id, side, choices }: { id: string; side: "customer" | "technician"; choices: readonly ReportCategory[] }) {
  const [state, action] = useActionState<FormState, FormData>(reportIssue.bind(null, id, side), {});
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState(state.values?.category ?? "");
  if (state.notice) return <FormMessage state={state} />;
  if (!open) {
    return (
      <Button variant="ghost" className="self-start text-ink-muted" onClick={() => setOpen(true)}>
        Report an issue
      </Button>
    );
  }
  return (
    <form action={action} onReset={keepChoice} className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
      <h3 className="font-semibold">Report an issue</h3>
      <FormMessage state={state} />
      <fieldset>
        <legend className="mb-2 text-sm font-medium">What went wrong?</legend>
        <div className="flex flex-col gap-2">
          {choices.map((c) => (
            <label key={c} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-line px-3 has-[:checked]:border-blush-strong">
              <input type="radio" name="category" value={c} checked={choice === c} onChange={() => setChoice(c)} className="size-4 accent-[var(--pp-blush-strong)]" />
              {REPORT_CATEGORY_LABEL[c]}
            </label>
          ))}
        </div>
        {state.fieldErrors?.category ? <p className="mt-1 text-sm text-danger">{state.fieldErrors.category}</p> : null}
      </fieldset>
      <TextAreaField label="What happened?" name="details" rows={3} maxLength={2000} defaultValue={state.values?.details} error={state.fieldErrors?.details} hint="Only Pretty Please admins see this." />
      <div className="flex flex-col gap-2 sm:flex-row">
        <SubmitButton pendingLabel="Sending…" className="sm:w-auto">Send report</SubmitButton>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Back</Button>
      </div>
    </form>
  );
}
