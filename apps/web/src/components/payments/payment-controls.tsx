"use client";

import { useActionState } from "react";
import { CreditCard } from "lucide-react";
import { markBalancePaid, payForBooking } from "@/app/payment-actions";
import { FormMessage, SubmitButton, type FormState } from "@/components/forms/fields";

/** Opens Stripe Checkout for what's due. */
export function PayButton({ bookingId, label }: { bookingId: string; label: string }) {
  const [state, action] = useActionState<FormState>(payForBooking.bind(null, bookingId), {});
  return (
    <form action={action} className="flex flex-col gap-2">
      <FormMessage state={state} />
      <SubmitButton pendingLabel="Opening secure checkout…" className="sm:w-auto sm:self-start">
        <CreditCard aria-hidden className="size-5" />
        {label}
      </SubmitButton>
    </form>
  );
}

export function MarkBalancePaid({ bookingId, amount }: { bookingId: string; amount: string }) {
  const [state, action] = useActionState<FormState>(markBalancePaid.bind(null, bookingId), {});
  return (
    <form action={action} className="flex flex-col gap-2">
      <FormMessage state={state} />
      <SubmitButton variant="secondary" pendingLabel="Saving…" className="sm:w-auto sm:self-start">
        Mark {amount} paid in person
      </SubmitButton>
    </form>
  );
}

/** A single-button form for a bound server action (subscriptions, payouts, admin). */
export function ActionButton({
  action: serverAction,
  children,
  pendingLabel,
  variant = "primary",
}: {
  action: (prev: FormState) => Promise<FormState>;
  children: React.ReactNode;
  pendingLabel?: string;
  variant?: "primary" | "secondary" | "danger";
}) {
  const [state, action] = useActionState<FormState>(serverAction, {});
  return (
    <form action={action} className="flex flex-col gap-2">
      <FormMessage state={state} />
      <SubmitButton variant={variant} pendingLabel={pendingLabel} className="sm:w-auto sm:self-start">
        {children}
      </SubmitButton>
    </form>
  );
}
