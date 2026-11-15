"use client";

import { useActionState, useEffect, useState } from "react";
import { clsx } from "clsx";
import { Clock } from "lucide-react";
import { amountDueUpFront, CARD_DISCLOSURE, formatCents, formatDuration, formatPrice, LOCATION_KIND_LABEL, MIN_CARD_PAYMENT_CENTS, PILOT_DISCLOSURE, refundTerms, type PriceType } from "@pp/core";
import { loadSlots, requestBooking } from "@/app/booking-actions";
import { CheckboxField, FormMessage, SubmitButton, TextAreaField, keepChoice, type FormState } from "@/components/forms/fields";
import { SlotPicker } from "@/components/booking/slot-picker";

export interface FlowService {
  id: string;
  title: string;
  description: string | null;
  price_cents: number;
  price_type: PriceType;
  duration_min: number;
  deposit_cents: number;
  prep_notes: string | null;
  addons: { id: string; name: string; price_cents: number; duration_min: number }[];
}

export function BookingFlow({
  technicianName,
  services,
  locations,
  timezone,
  policy,
  takesCards,
  instant,
  initialServiceId,
  ttlHours,
  payHours,
}: {
  technicianName: string;
  services: FlowService[];
  locations: { id: string; label: string; kind: string }[];
  timezone: string;
  policy: { hours: number; description: string | null };
  /** The technician takes card payments in the app. */
  takesCards: boolean;
  /** Instant booking: no waiting for the technician to accept. */
  instant: boolean;
  initialServiceId: string | null;
  ttlHours: number;
  payHours: number;
}) {
  const [state, action] = useActionState<FormState, FormData>(requestBooking, {});
  const v = state.values ?? {};
  const [serviceId, setServiceId] = useState(v.serviceId || initialServiceId || (services.length === 1 ? services[0]!.id : ""));
  const [addonIds, setAddonIds] = useState<string[]>(v.addons ? v.addons.split(",") : []);
  const [startsAt, setStartsAt] = useState(v.startsAt ?? "");
  const [slots, setSlots] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [slotError, setSlotError] = useState<string | undefined>();
  const service = services.find((s) => s.id === serviceId) ?? null;
  const addonKey = addonIds.join(",");

  useEffect(() => {
    if (!serviceId) return;
    let live = true;
    setLoading(true);
    loadSlots(serviceId, addonKey ? addonKey.split(",") : []).then((r) => {
      if (!live) return;
      setSlots(r.slots);
      setSlotError(r.error);
      setLoading(false);
      setStartsAt((cur) => (r.slots.includes(cur) ? cur : ""));
    });
    return () => {
      live = false;
    };
  }, [serviceId, addonKey, state]);

  const chosenAddons = service?.addons.filter((a) => addonIds.includes(a.id)) ?? [];
  const total = (service?.price_cents ?? 0) + chosenAddons.reduce((n, a) => n + a.price_cents, 0);
  const minutes = (service?.duration_min ?? 0) + chosenAddons.reduce((n, a) => n + a.duration_min, 0);
  const dueNow = service ? amountDueUpFront(total, service.deposit_cents) : 0;
  // Mirrors request_booking: card payments need at least $1 to charge.
  const card = takesCards && dueNow >= MIN_CARD_PAYMENT_CENTS;
  const e = state.fieldErrors ?? {};
  const when = startsAt
    ? `${new Date(startsAt).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: timezone })} at ${new Date(startsAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: timezone })}`
    : null;

  return (
    <form action={action} onReset={keepChoice} className="grid gap-8 lg:grid-cols-[1fr_360px]">
      <div className="flex min-w-0 flex-col gap-8">
        <FormMessage state={state} />
        <input type="hidden" name="serviceId" value={serviceId} />
        <section aria-labelledby="svc-title">
          <h2 id="svc-title" className="mb-3 text-lg font-semibold">Service</h2>
          <div className="flex flex-col gap-2">
            {services.map((s) => (
              <label key={s.id} className={clsx("flex cursor-pointer items-start gap-3 rounded-card border bg-surface p-4", serviceId === s.id ? "border-blush-strong bg-blush-tint/40" : "border-line hover:border-blush")}>
                <input type="radio" name="service-choice" value={s.id} checked={serviceId === s.id} onChange={() => { setServiceId(s.id); setAddonIds([]); }} className="mt-1 size-4 accent-[var(--pp-blush-strong)]" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-start justify-between gap-3">
                    <span className="font-medium">{s.title}</span>
                    <span className="shrink-0 font-semibold">{formatPrice(s.price_cents, s.price_type)}</span>
                  </span>
                  <span className="mt-0.5 inline-flex items-center gap-1 text-sm text-ink-muted"><Clock aria-hidden className="size-3.5" />{formatDuration(s.duration_min)}</span>
                  {s.description ? <span className="mt-1 block text-sm text-ink">{s.description}</span> : null}
                </span>
              </label>
            ))}
          </div>
          {e.serviceId ? <p className="mt-1 text-sm text-danger">{e.serviceId}</p> : null}
        </section>

        {service?.addons.length ? (
          <section aria-labelledby="addon-title">
            <h2 id="addon-title" className="mb-3 text-lg font-semibold">Add-ons <span className="text-sm font-normal text-ink-muted">(optional)</span></h2>
            <div className="flex flex-col gap-2">
              {service.addons.map((a) => (
                <label key={a.id} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface px-4 has-[:checked]:border-blush-strong">
                  <input
                    type="checkbox"
                    name="addon"
                    value={a.id}
                    checked={addonIds.includes(a.id)}
                    onChange={(ev) => setAddonIds((ids) => (ev.target.checked ? [...ids, a.id] : ids.filter((x) => x !== a.id)))}
                    className="size-5 accent-[var(--pp-blush-strong)]"
                  />
                  <span className="flex-1">{a.name}{a.duration_min ? <span className="text-sm text-ink-muted"> · +{formatDuration(a.duration_min)}</span> : null}</span>
                  <span className="font-medium">+{formatCents(a.price_cents)}</span>
                </label>
              ))}
            </div>
          </section>
        ) : null}

        <section aria-labelledby="time-title">
          <h2 id="time-title" className="mb-1 text-lg font-semibold">Date and time</h2>
          <p className="mb-3 text-sm text-ink-muted">Pacific time. {technicianName} confirms each request.</p>
          {service ? (
            <SlotPicker slots={slots} timezone={timezone} value={startsAt} onChange={setStartsAt} loading={loading} error={e.startsAt ?? slotError} />
          ) : (
            <p className="rounded-card border border-dashed border-line p-4 text-sm text-ink-muted">Choose a service to see open times.</p>
          )}
        </section>

        {locations.length > 1 ? (
          <section aria-labelledby="loc-title">
            <h2 id="loc-title" className="mb-3 text-lg font-semibold">Where</h2>
            <div className="flex flex-col gap-2">
              {locations.map((l, i) => (
                <label key={l.id} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface px-4 has-[:checked]:border-blush-strong">
                  <input type="radio" name="locationId" value={l.id} defaultChecked={v.locationId ? v.locationId === l.id : i === 0} className="size-4 accent-[var(--pp-blush-strong)]" />
                  {l.label} <span className="text-sm text-ink-muted">· {LOCATION_KIND_LABEL[l.kind as keyof typeof LOCATION_KIND_LABEL] ?? l.kind}</span>
                </label>
              ))}
            </div>
          </section>
        ) : locations[0] ? (
          <input type="hidden" name="locationId" value={locations[0].id} />
        ) : null}

        <TextAreaField
          label="Notes for your technician (optional)"
          name="notes"
          rows={3}
          maxLength={1000}
          defaultValue={v.notes}
          error={e.notes}
          hint="Inspiration, allergies, anything they should know. Don't share passwords or card numbers."
        />
      </div>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
        <div className="rounded-card border border-line bg-surface p-5">
          <h2 className="mb-3 font-semibold">Your request</h2>
          {service ? (
            <dl className="flex flex-col gap-2 text-sm">
              <div className="flex justify-between gap-3"><dt>{service.title}</dt><dd className="font-medium">{formatPrice(service.price_cents, service.price_type)}</dd></div>
              {chosenAddons.map((a) => (
                <div key={a.id} className="flex justify-between gap-3 text-ink-muted"><dt>{a.name}</dt><dd>+{formatCents(a.price_cents)}</dd></div>
              ))}
              <div className="flex justify-between gap-3 border-t border-line pt-2 text-base"><dt className="font-semibold">Total</dt><dd className="font-semibold">{service.price_type === "fixed" ? formatCents(total) : `${formatCents(total)}+`}</dd></div>
              <div className="flex justify-between gap-3 text-ink-muted"><dt>Length</dt><dd>{formatDuration(minutes)}</dd></div>
              <div className="flex justify-between gap-3 text-ink-muted"><dt>When</dt><dd className="text-right text-ink">{when ?? "Choose a time"}</dd></div>
            </dl>
          ) : (
            <p className="text-sm text-ink-muted">Choose a service.</p>
          )}
          {service && service.price_type !== "fixed" ? <p className="mt-3 text-xs text-ink-muted">The final price is confirmed with your technician.</p> : null}
          {service && card ? (
            <div className="mt-3 flex flex-col gap-1 border-t border-line pt-3 text-sm">
              <p className="flex justify-between gap-3 font-medium"><span>{dueNow < total ? "Deposit by card" : "Pay by card"}</span><span>{formatCents(dueNow)}</span></p>
              {dueNow < total ? <p className="flex justify-between gap-3 text-ink-muted"><span>Rest, at or after your appointment</span><span>{formatCents(total - dueNow)}{service.price_type === "fixed" ? "" : "+"}</span></p> : null}
              <p className="text-xs text-ink-muted">{instant ? `Pay within ${payHours} ${payHours === 1 ? "hour" : "hours"} of booking to confirm.` : `You pay after ${technicianName} accepts.`}</p>
            </div>
          ) : service?.deposit_cents ? (
            <p className="mt-2 text-xs text-ink-muted">{technicianName} asks for a {formatCents(Math.min(service.deposit_cents, total))} deposit, paid to them directly.</p>
          ) : null}
          {service?.prep_notes ? <p className="mt-2 text-xs text-ink-muted">Before you come: {service.prep_notes}</p> : null}
        </div>
        <div className="rounded-card border border-line bg-surface p-5 text-sm">
          <h2 className="mb-1 font-semibold">{card ? "Cancellations and refunds" : "Cancellation"}</h2>
          <p className="text-ink-muted">
            {card && service ? refundTerms({ freeUntilHours: policy.hours, depositCents: service.deposit_cents, totalCents: total }) : `Free cancellation until ${policy.hours} hours before your appointment.`}
          </p>
          <h2 className="mt-3 mb-1 font-semibold">Payment</h2>
          <p className="text-ink-muted">{card ? CARD_DISCLOSURE.customer : PILOT_DISCLOSURE.short}</p>
          <div className="mt-3">
            <CheckboxField name="agree" defaultChecked={v.agree === "on"} error={e.agree}>
              {card ? "I understand the cancellation and refund policy." : "I understand the cancellation policy and that I pay my technician directly."}
            </CheckboxField>
          </div>
        </div>
        <SubmitButton pendingLabel={instant ? "Booking…" : "Sending request…"} disabled={!service || !startsAt}>
          {instant ? "Book now" : "Request booking"}
        </SubmitButton>
        <p className="text-center text-xs text-ink-muted">
          {instant
            ? card
              ? `You won't be charged yet. Next you'll pay ${service ? formatCents(dueNow) : "the amount due"} by card to confirm.`
              : `${technicianName} takes instant bookings, so you're confirmed right away.`
            : `You won't be charged yet. ${technicianName} has ${ttlHours} ${ttlHours === 1 ? "hour" : "hours"} to respond.`}
        </p>
      </aside>
    </form>
  );
}
