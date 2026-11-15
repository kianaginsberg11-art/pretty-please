"use client";

import { useActionState, useState } from "react";
import { PAYMENT_METHOD_LABEL, PAYMENT_METHODS, PILOT_DISCLOSURE, type PaymentMethod } from "@pp/core";
import { savePaymentMethods } from "@/app/booking-actions";
import { FormMessage, SubmitButton, keepChoice, type FormState } from "@/components/forms/fields";

const PLACEHOLDER: Partial<Record<PaymentMethod, string>> = {
  venmo: "@your-name",
  zelle: "Phone or email you use for Zelle",
  cash_app: "$yourcashtag",
  paypal: "PayPal.me link or email",
  apple_cash: "Phone number",
  other: "How to pay you",
};

export function PaymentMethodsForm({ initial }: { initial: { kind: PaymentMethod; handle: string | null }[] }) {
  const [state, action] = useActionState<FormState, FormData>(savePaymentMethods, {});
  const [on, setOn] = useState<Record<string, boolean>>(Object.fromEntries(initial.map((m) => [m.kind, true])));
  return (
    <form action={action} onReset={keepChoice} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <ul className="flex flex-col gap-2">
        {PAYMENT_METHODS.map((kind) => {
          const current = initial.find((m) => m.kind === kind);
          return (
            <li key={kind} className="rounded-xl border border-line bg-surface p-3">
              <label className="flex min-h-9 cursor-pointer items-center gap-3 font-medium">
                <input type="checkbox" name={`on_${kind}`} checked={Boolean(on[kind])} onChange={(e) => setOn((o) => ({ ...o, [kind]: e.target.checked }))} className="size-5 accent-[var(--pp-blush-strong)]" />
                {PAYMENT_METHOD_LABEL[kind]}
              </label>
              {on[kind] && kind !== "cash" ? (
                <div className="mt-2 pl-8">
                  <label htmlFor={`handle_${kind}`} className="sr-only">{PAYMENT_METHOD_LABEL[kind]} details</label>
                  <input
                    id={`handle_${kind}`}
                    name={`handle_${kind}`}
                    maxLength={80}
                    defaultValue={state.values?.[`handle_${kind}`] ?? current?.handle ?? ""}
                    placeholder={PLACEHOLDER[kind]}
                    className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-[16px] focus:border-blush-strong focus:outline-none"
                  />
                  {state.fieldErrors?.[`handle_${kind}`] ? <p className="mt-1 text-sm text-danger">{state.fieldErrors[`handle_${kind}`]}</p> : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-ink-muted">{PILOT_DISCLOSURE.technician}</p>
      <SubmitButton pendingLabel="Saving…" className="sm:w-auto sm:self-start">Save</SubmitButton>
    </form>
  );
}
