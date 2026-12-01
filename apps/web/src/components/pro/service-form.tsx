"use client";

import { useActionState, useState } from "react";
import { Plus, X } from "lucide-react";
import { formatCents, formatDuration, dollarsToCents } from "@pp/core";
import { saveService } from "@/app/pro/actions";
import { CheckboxField, FormMessage, SelectField, SubmitButton, TextAreaField, TextField, type FormState } from "@/components/forms/fields";

export interface ServiceFormInitial {
  categoryId: string;
  title: string;
  description: string;
  price: string;
  priceType: "fixed" | "starting_at" | "consult";
  durationMin: string;
  bufferMin: string;
  deposit: string;
  prepNotes: string;
  isActive: boolean;
  addons: { id?: string; name: string; price: string; minutes: string }[];
}

const DURATIONS = Array.from({ length: 24 }, (_, i) => (i + 1) * 15);
const BUFFERS = [0, 5, 10, 15, 20, 30, 45, 60];
const PRICE_TYPE_LABEL = {
  fixed: "Fixed price",
  starting_at: "Starting at",
  consult: "Price after consultation",
} as const;

export function ServiceForm({
  serviceId,
  initial,
  categories,
}: {
  serviceId: string | null;
  initial: ServiceFormInitial;
  categories: { id: string; name: string }[];
}) {
  const [state, action] = useActionState<FormState, FormData>(saveService.bind(null, serviceId), {});
  const [addons, setAddons] = useState(initial.addons);
  const [price, setPrice] = useState(initial.price);
  const [duration, setDuration] = useState(initial.durationMin);
  const v = { ...initial, ...(state.values ?? {}) };
  const e = state.fieldErrors ?? {};
  const base = dollarsToCents(price);

  return (
    <form action={action} noValidate className="flex flex-col gap-6">
      <FormMessage state={state} />
      <SelectField
        label="Category"
        name="categoryId"
        defaultValue={v.categoryId}
        error={e.categoryId}
        options={[{ value: "", label: "Choose a category" }, ...categories.map((c) => ({ value: c.id, label: c.name }))]}
      />
      <TextField label="Service name" name="title" defaultValue={v.title} error={e.title} placeholder="Builder Gel Manicure" />
      <TextAreaField label="Description (optional)" name="description" rows={3} defaultValue={v.description} error={e.description} />

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-sm font-medium">Pricing</legend>
        <div className="flex flex-col gap-2 sm:flex-row">
          {(Object.keys(PRICE_TYPE_LABEL) as (keyof typeof PRICE_TYPE_LABEL)[]).map((t) => (
            <label
              key={t}
              className="flex flex-1 cursor-pointer items-center gap-2.5 rounded-xl border border-line bg-surface px-4 py-3 text-sm has-[:checked]:border-blush-strong has-[:checked]:bg-blush-tint/50"
            >
              <input type="radio" name="priceType" value={t} defaultChecked={v.priceType === t} className="size-4 accent-[var(--pp-blush-strong)]" />
              {PRICE_TYPE_LABEL[t]}
            </label>
          ))}
        </div>
        <p className="text-xs text-ink-muted">
          Starting-at and consultation prices need your approval of the final price before a client pays.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <TextField
            label="Price ($)"
            name="price"
            inputMode="decimal"
            value={price}
            onChange={(ev) => setPrice(ev.target.value)}
            error={e.price}
            placeholder="40"
          />
          <TextField label="Deposit ($, optional)" name="deposit" inputMode="decimal" defaultValue={v.deposit} error={e.deposit} placeholder="0" />
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-3">
        <SelectField
          label="Length"
          name="durationMin"
          defaultValue={v.durationMin}
          onChange={(ev) => setDuration(ev.target.value)}
          error={e.durationMin}
          options={DURATIONS.map((m) => ({ value: String(m), label: formatDuration(m) }))}
        />
        <SelectField
          label="Clean-up time after"
          name="bufferMin"
          defaultValue={v.bufferMin}
          options={BUFFERS.map((m) => ({ value: String(m), label: m ? `${m} min` : "None" }))}
          hint="Blocks your calendar, not shown to clients."
        />
      </div>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-sm font-medium">Add-ons (optional)</legend>
        {addons.map((a, i) => (
          <div key={a.id ?? `new-${i}`} className="grid grid-cols-[minmax(0,1fr)_4.5rem_4.5rem_auto] items-end gap-2">
            <TextField
              label="Add-on"
              name={`addon-name-${i}`}
              value={a.name}
              onChange={(ev) => setAddons((xs) => xs.map((x, j) => (j === i ? { ...x, name: ev.target.value } : x)))}
              placeholder="Nail art"
            />
            <TextField
              label="+ $"
              name={`addon-price-${i}`}
              inputMode="decimal"
              value={a.price}
              onChange={(ev) => setAddons((xs) => xs.map((x, j) => (j === i ? { ...x, price: ev.target.value } : x)))}
            />
            <TextField
              label="+ min"
              name={`addon-min-${i}`}
              inputMode="numeric"
              value={a.minutes}
              onChange={(ev) => setAddons((xs) => xs.map((x, j) => (j === i ? { ...x, minutes: ev.target.value } : x)))}
            />
            <button
              type="button"
              aria-label={`Remove ${a.name || "add-on"}`}
              onClick={() => setAddons((xs) => xs.filter((_, j) => j !== i))}
              className="grid size-12 place-items-center rounded-full text-ink-muted hover:bg-surface-muted hover:text-ink"
            >
              <X aria-hidden className="size-5" />
            </button>
          </div>
        ))}
        {e.addons ? <p className="text-sm text-danger">{e.addons}</p> : null}
        <button
          type="button"
          onClick={() => setAddons((xs) => [...xs, { name: "", price: "", minutes: "0" }])}
          className="inline-flex min-h-11 items-center gap-1.5 self-start rounded-none px-3 text-sm font-medium text-blush-strong hover:bg-blush-tint/50"
        >
          <Plus aria-hidden className="size-4" />
          Add an add-on
        </button>
        <input
          type="hidden"
          name="addons"
          value={JSON.stringify(addons.map((a) => ({ ...(a.id ? { id: a.id } : {}), name: a.name, price: a.price, minutes: a.minutes || "0" })))}
        />
      </fieldset>

      <TextAreaField
        label="How to prepare (optional)"
        name="prepNotes"
        rows={2}
        defaultValue={v.prepNotes}
        placeholder="Come with bare nails, or add removal."
      />
      <CheckboxField name="isActive" defaultChecked={state.values?.isActive ? state.values.isActive === "on" : initial.isActive}>
        Available to book
      </CheckboxField>

      {base !== null && !Number.isNaN(base) ? (
        <p className="rounded-xl bg-surface-muted px-4 py-3 text-sm text-ink">
          Clients see: <span className="font-semibold">{formatCents(base)}</span> · {formatDuration(Number(duration))}
        </p>
      ) : null}
      <SubmitButton pendingLabel="Saving…">{serviceId ? "Save changes" : "Add service"}</SubmitButton>
    </form>
  );
}
