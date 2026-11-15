"use client";

import { useActionState } from "react";
import { savePlatformSettings, setDefaultCancellationPolicy } from "@/app/admin/actions";
import { FormMessage, SubmitButton, TextField, type FormState } from "@/components/forms/fields";

export interface PlatformValues {
  subscriptionEnforced: boolean;
  subscriptionPrice: string;
  trialMonths: string;
  reminderDays: string;
  requestTtlHours: string;
  paymentTtlHours: string;
  minNoticeMinutes: string;
  cardPaymentsEnabled: boolean;
  platformFeePercent: string;
  processingFeePercent: string;
  processingFeeFixed: string;
  graceDays: string;
}

function Switch({ name, label, body, defaultChecked }: { name: string; label: string; body: string; defaultChecked: boolean }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 py-1">
      <span>
        <span className="block font-medium">{label}</span>
        <span className="block text-sm text-ink-muted">{body}</span>
      </span>
      <input
        type="checkbox"
        role="switch"
        name={name}
        defaultChecked={defaultChecked}
        className="relative mt-1 h-7 w-12 shrink-0 cursor-pointer appearance-none rounded-full bg-line transition-colors before:absolute before:top-1 before:left-1 before:size-5 before:rounded-full before:bg-white before:shadow before:transition-transform checked:bg-blush-strong checked:before:translate-x-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blush-strong"
      />
    </label>
  );
}

export function PlatformSettingsForm({ initial, stripeReady }: { initial: PlatformValues; stripeReady: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(savePlatformSettings, {});
  const v = state.values;
  const e = state.fieldErrors ?? {};
  const val = (k: keyof PlatformValues) => (v?.[k] ?? String(initial[k]));
  const bool = (k: "subscriptionEnforced" | "cardPaymentsEnabled") => (v ? v[k] === "true" : initial[k]);
  // React resets the form after the action; keying on saved values keeps switches in sync.
  const formKey = v ? JSON.stringify(v) : "initial";
  return (
    <form key={formKey} action={action} className="flex flex-col gap-8">
      <FormMessage state={state} />
      <section className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5">
        <h2 className="font-semibold">Technician subscription</h2>
        <Switch
          name="subscriptionEnforced"
          label="Require a subscription to take bookings"
          body="Off during the pilot. When on, technicians whose free trial has ended need an active subscription to appear bookable."
          defaultChecked={bool("subscriptionEnforced")}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Monthly price" name="subscriptionPrice" inputMode="decimal" defaultValue={val("subscriptionPrice")} error={e.subscriptionPrice} hint="In dollars. Applies to new subscriptions." />
          <TextField label="Free trial (months)" name="trialMonths" inputMode="numeric" defaultValue={val("trialMonths")} error={e.trialMonths} hint="Starts when a profile is first approved." />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Trial reminder days" name="reminderDays" defaultValue={val("reminderDays")} error={e.reminderDays} hint="Days before the trial ends to send a reminder, like 7, 3, 1." />
          <TextField label="Grace period after a failed payment (days)" name="graceDays" inputMode="numeric" defaultValue={val("graceDays")} error={e.graceDays} hint="Technicians stay bookable while Stripe retries." />
        </div>
      </section>

      <section className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5">
        <h2 className="font-semibold">Booking defaults</h2>
        <p className="-mt-2 text-sm text-ink-muted">Used for new technicians. Each technician can change their own.</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label="Request expires after (hours)" name="requestTtlHours" inputMode="numeric" defaultValue={val("requestTtlHours")} error={e.requestTtlHours} />
          <TextField label="Payment hold (hours)" name="paymentTtlHours" inputMode="numeric" defaultValue={val("paymentTtlHours")} error={e.paymentTtlHours} />
          <TextField label="Minimum notice (minutes)" name="minNoticeMinutes" inputMode="numeric" defaultValue={val("minNoticeMinutes")} error={e.minNoticeMinutes} />
        </div>
      </section>

      <section className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5">
        <h2 className="font-semibold">Payments</h2>
        <Switch
          name="cardPaymentsEnabled"
          label="Card payments in the app"
          body={stripeReady
            ? "When on, technicians who finish Stripe setup can take deposits and payments by card. Everyone else keeps the pilot setup, where clients pay technicians directly."
            : "Stripe keys aren't set on this site yet (see docs/setup.md). Until they are, every booking uses the pilot setup."}
          defaultChecked={bool("cardPaymentsEnabled")}
        />
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label="Pretty Please fee (%)" name="platformFeePercent" inputMode="decimal" defaultValue={val("platformFeePercent")} error={e.platformFeePercent} hint="Taken from each card payment. 0 for no fee." />
          <TextField label="Card processing (%)" name="processingFeePercent" inputMode="decimal" defaultValue={val("processingFeePercent")} error={e.processingFeePercent} hint="Stripe's rate, passed on to technicians." />
          <TextField label="Card processing (fixed, $)" name="processingFeeFixed" inputMode="decimal" defaultValue={val("processingFeeFixed")} error={e.processingFeeFixed} />
        </div>
        <p className="text-sm text-ink-muted">Fee changes apply to bookings requested afterwards. Clients never pay a booking fee.</p>
      </section>

      <SubmitButton pendingLabel="Saving…" className="sm:w-auto sm:self-start">
        Save settings
      </SubmitButton>
    </form>
  );
}

export function CancellationDefaultForm({ policies, current }: { policies: { id: string; name: string; description: string }[]; current: string | null }) {
  const [state, action] = useActionState<FormState, FormData>(setDefaultCancellationPolicy, {});
  const selected = state.values?.policyId ?? current;
  return (
    <form key={selected ?? "none"} action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">Default cancellation policy</legend>
        {policies.map((p) => (
          <label key={p.id} className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-surface px-4 py-3 has-[:checked]:border-blush-strong has-[:checked]:bg-blush-tint/50">
            <input type="radio" name="policyId" value={p.id} defaultChecked={p.id === selected} className="mt-1 size-4 accent-[var(--pp-blush-strong)]" />
            <span>
              <span className="block font-medium">{p.name}</span>
              <span className="block text-sm text-ink-muted">{p.description}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <SubmitButton variant="secondary" pendingLabel="Saving…" className="sm:w-auto sm:self-start">
        Save default
      </SubmitButton>
    </form>
  );
}
