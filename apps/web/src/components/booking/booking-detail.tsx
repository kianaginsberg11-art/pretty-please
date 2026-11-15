import Link from "next/link";
import { CalendarClock, MapPin, MessageCircle } from "lucide-react";
import {
  BOOKING_ISSUE_CHOICES,
  formatCents,
  formatDuration,
  freeCancellationEnds,
  isLateCancellation,
  ISSUE_WINDOW_DAYS,
  PAYMENT_METHOD_LABEL,
  PILOT_DISCLOSURE,
  type BookingStatus,
} from "@pp/core";
import { StatusPill } from "@/components/ui/badges";
import { ButtonLink } from "@/components/ui/button";
import { CancelControls, IssueControls, NewTimeAnswer, OutcomeControls, RescheduleControls, RespondControls } from "@/components/booking/booking-controls";
import type { BookingDetailData } from "@/lib/bookings";
import { formatClock, formatDateTime, formatWhen } from "@/lib/format";

const EVENT_LABEL: Record<BookingStatus, string> = {
  pending: "Request sent",
  accepted_awaiting_payment: "Accepted, waiting for payment",
  confirmed: "Confirmed",
  declined: "Declined",
  expired: "Expired",
  cancellation_requested: "Cancellation started",
  cancelled: "Cancelled",
  completed: "Completed",
  no_show: "Marked as a no-show",
  disputed: "Issue reported",
};

function who(d: BookingDetailData, actor: string): string {
  if (actor === "system") return "Pretty Please";
  if (actor === "admin") return "A Pretty Please admin";
  const mine = actor === d.side;
  if (mine) return "You";
  return actor === "technician" ? d.technician.name : d.customer.firstName;
}

const DONE: Record<string, string> = {
  accepted: "Accepted. Your client has been told it's confirmed.",
  declined: "Declined. Your client has been told.",
  expired: "This request expired before you answered, so the time is free again.",
  cancelled: "Cancelled. We've let the other person know.",
  moved: "Moved to the new time.",
  kept: "Done. The booking keeps its original time.",
  completed: "Marked as completed.",
  no_show: "Marked as a no-show.",
  reported: "Thanks for telling us. A Pretty Please admin will look into it and may contact you both.",
  reviewed: "Thanks! Your review is live on their profile.",
  rated: "Thanks. Your feedback is private to Pretty Please.",
};

export function BookingDetail({
  d,
  reviewHref,
  reviewLabel = "Leave a review",
  done,
  extra,
}: {
  d: BookingDetailData;
  reviewHref?: string | null;
  reviewLabel?: string;
  done?: string;
  extra?: React.ReactNode;
}) {
  const now = Date.now();
  const started = Date.parse(d.starts_at) <= now;
  const future = !started;
  const tz = d.timezone;
  const other = d.side === "customer" ? d.technician.name : d.customer.firstName;
  const issueOpen = started && now <= Date.parse(d.ends_at) + ISSUE_WINDOW_DAYS * 86_400_000 && ["confirmed", "completed", "no_show", "disputed"].includes(d.status) && !d.hasOpenReport;
  const late = d.side === "customer" && d.status === "confirmed" && isLateCancellation(d.starts_at, d.policy.free_until_hours, now);
  const freeUntil = freeCancellationEnds(d.starts_at, d.policy.free_until_hours).toISOString();
  const messageHref = d.side === "customer" ? `/inbox/new?technician=${d.technician.id}&booking=${d.id}` : `/pro/inbox/new?customer=${d.customer.id}&booking=${d.id}`;

  const explainer: Partial<Record<BookingStatus, string>> = d.side === "customer"
    ? {
        pending: `Waiting for ${other} to respond.${d.expires_at ? ` The request expires ${formatDateTime(d.expires_at)} if they don't.` : ""}`,
        confirmed: future ? "You're booked. See you there!" : "Hope it went well.",
        declined: `${other} couldn't take this booking.`,
        expired: `${other} didn't respond in time, so the request expired. You weren't charged.`,
        cancelled: d.cancelledByMe ? "You cancelled this booking." : `${other} cancelled this booking.`,
        completed: "Completed.",
        no_show: `${other} marked this as a no-show. If that's wrong, report an issue.`,
        disputed: "An issue was reported. A Pretty Please admin is looking into it.",
      }
    : {
        pending: `${other} is waiting for your answer.${d.expires_at ? ` Respond by ${formatDateTime(d.expires_at)} or it expires.` : ""}`,
        confirmed: future ? "Confirmed. Your client has the address and your payment details." : "Mark how it went once you're done.",
        declined: "You declined this request.",
        expired: "This request expired before it was answered.",
        cancelled: d.cancelledByMe ? "You cancelled this booking." : `${other} cancelled this booking.`,
        completed: "Completed.",
        no_show: "You marked this as a no-show.",
        disputed: "An issue was reported. A Pretty Please admin is looking into it.",
      };

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
      <div className="flex min-w-0 flex-col gap-6">
        {done && DONE[done] ? (
          <p role="status" className={`rounded-card border px-4 py-3 text-sm ${done === "expired" ? "border-warning/40 bg-[#FBF0DC] text-[#7A4F12]" : "border-success/30 bg-[#E4F0E8] text-[#2C5A40]"}`}>
            {DONE[done]}
          </p>
        ) : null}
        <header className="flex flex-col gap-2">
          <StatusPill status={d.status} />
          <h1 className="font-display text-[28px] font-semibold leading-tight tracking-[-0.02em] md:text-[32px]">{d.service.title}</h1>
          <p className="text-ink">
            {d.side === "customer" ? (
              <>with {d.technician.slug ? <Link href={`/t/${d.technician.slug}`} className="font-medium underline-offset-4 hover:underline">{d.technician.name}</Link> : d.technician.name}</>
            ) : (
              <>for <span className="font-medium">{d.customer.name}</span></>
            )}
          </p>
          <p className="flex items-center gap-2 text-[17px] font-medium">
            <CalendarClock aria-hidden className="size-5 text-blush-strong" />
            {formatWhen(d.starts_at, tz)} · {formatDuration(Math.round((Date.parse(d.ends_at) - Date.parse(d.starts_at)) / 60000))}
          </p>
          {explainer[d.status] ? <p className="text-sm text-ink-muted">{explainer[d.status]}</p> : null}
          {d.cancel_reason && d.status === "cancelled" ? <p className="text-sm text-ink-muted">Reason: “{d.cancel_reason}”</p> : null}
          {d.status === "cancelled" && d.cancel_late ? <p className="text-sm text-ink-muted">Cancelled inside the free-cancellation window.</p> : null}
        </header>

        {d.proposed_starts_at && d.status === "confirmed" ? (
          <section className="flex flex-col gap-3 rounded-card border border-info/30 bg-[#E3ECF3] p-4 text-[#2D4F69]">
            <p className="font-medium">
              {d.proposedByMe ? `You suggested ${formatWhen(d.proposed_starts_at, tz)}. Waiting for ${other} to agree.` : `${other} suggested moving to ${formatWhen(d.proposed_starts_at, tz)}.`}
            </p>
            <NewTimeAnswer id={d.id} mine={d.proposedByMe} side={d.side} />
          </section>
        ) : null}

        <section aria-label="Actions" className="flex flex-col gap-3">
          {d.side === "technician" && d.status === "pending" ? <RespondControls id={d.id} clientName={d.customer.firstName} /> : null}
          {d.side === "technician" && d.status === "confirmed" && started ? <OutcomeControls id={d.id} /> : null}
          {reviewHref ? <ButtonLink href={reviewHref} variant={reviewLabel === "Leave a review" ? "primary" : "secondary"} className="self-start">{reviewLabel}</ButtonLink> : null}
          {extra}
          <div className="flex flex-wrap gap-2">
            {d.status === "confirmed" && future && !d.proposed_starts_at ? (
              <RescheduleControls id={d.id} serviceId={d.service_id} addonIds={d.addons.map((a) => a.id)} timezone={tz} />
            ) : null}
            {["pending", "confirmed", "completed"].includes(d.status) ? (
              <ButtonLink variant="secondary" href={messageHref}>
                <MessageCircle aria-hidden className="size-4" />
                Message {other}
              </ButtonLink>
            ) : null}
          </div>
          {(d.status === "pending" && d.side === "customer") || (d.status === "confirmed" && future) ? (
            <CancelControls
              id={d.id}
              side={d.side}
              pending={d.status === "pending"}
              warning={
                late
                  ? `Free cancellation ended ${formatDateTime(freeUntil)}. You can still cancel, but it'll show as a late cancellation.`
                  : d.side === "technician"
                    ? `${d.customer.firstName} will be told right away. Cancelling often can affect your listing.`
                    : null
              }
            />
          ) : null}
          {issueOpen ? <IssueControls id={d.id} side={d.side} choices={BOOKING_ISSUE_CHOICES[d.side]} /> : null}
          {d.hasOpenReport ? <p className="text-sm text-ink-muted">You reported an issue. A Pretty Please admin is looking into it.</p> : null}
        </section>

        <section aria-labelledby="timeline-title">
          <h2 id="timeline-title" className="mb-3 text-lg font-semibold">History</h2>
          <ol className="relative flex flex-col gap-4 border-l border-line pl-5">
            {d.events.map((e) => (
              <li key={e.id} className="relative">
                <span aria-hidden className="absolute top-1.5 -left-[25px] size-2.5 rounded-full bg-blush-strong" />
                <p className="text-sm font-medium">
                  {e.from_status === e.to_status ? e.reason : `${EVENT_LABEL[e.to_status]}${e.to_status === "pending" ? "" : ` · ${who(d, e.actor)}`}`}
                </p>
                {e.from_status !== e.to_status && e.reason && e.to_status !== "pending" ? <p className="text-sm text-ink-muted">“{e.reason}”</p> : null}
                {e.from_status === e.to_status ? <p className="text-xs text-ink-muted">{who(d, e.actor)}</p> : null}
                <p className="text-xs text-ink-muted">{formatDateTime(e.created_at)}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <aside className="flex flex-col gap-4">
        <div className="rounded-card border border-line bg-surface p-5 text-sm">
          <h2 className="mb-2 font-semibold">Where</h2>
          <p className="flex items-start gap-1.5">
            <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-ink-muted" />
            <span>
              {d.address ? (
                <>
                  {d.address.line1}
                  {d.address.line2 ? `, ${d.address.line2}` : ""}
                  <br />
                  {d.address.city} {d.address.postal_code}
                  {d.address.access_notes ? <span className="mt-1 block text-ink-muted">{d.address.access_notes}</span> : null}
                </>
              ) : (
                <>
                  {d.service.location_label ?? "Shared after confirmation"}
                  {d.side === "customer" ? <span className="mt-1 block text-xs text-ink-muted">The exact address appears here once the booking is confirmed.</span> : null}
                </>
              )}
            </span>
          </p>
        </div>
        <div className="rounded-card border border-line bg-surface p-5 text-sm">
          <h2 className="mb-2 font-semibold">Price</h2>
          <dl className="flex flex-col gap-1.5">
            <div className="flex justify-between gap-3"><dt>{d.service.title}</dt><dd>{formatCents(d.subtotal_cents)}{d.service.price_type === "starting_at" ? "+" : ""}</dd></div>
            {d.addons.map((a) => (
              <div key={a.id} className="flex justify-between gap-3 text-ink-muted"><dt>{a.name}</dt><dd>+{formatCents(a.price_cents)}</dd></div>
            ))}
            <div className="flex justify-between gap-3 border-t border-line pt-1.5 font-semibold"><dt>Total</dt><dd>{formatCents(d.total_cents)}{d.service.price_type === "fixed" ? "" : "+"}</dd></div>
            {d.deposit_cents ? <div className="flex justify-between gap-3 text-ink-muted"><dt>Deposit</dt><dd>{formatCents(d.deposit_cents)}</dd></div> : null}
          </dl>
          {d.payment_mode === "off_platform" ? (
            <>
              <h3 className="mt-4 mb-1 font-semibold">Payment</h3>
              <p className="text-ink-muted">{d.side === "customer" ? PILOT_DISCLOSURE.full : PILOT_DISCLOSURE.technician}</p>
              {d.side === "customer" && d.paymentMethods.length && ["confirmed", "completed"].includes(d.status) ? (
                <ul className="mt-3 flex flex-col gap-1">
                  {d.paymentMethods.map((m) => (
                    <li key={m.kind} className="flex justify-between gap-3"><span>{PAYMENT_METHOD_LABEL[m.kind]}</span><span className="font-medium">{m.handle ?? "Accepted"}</span></li>
                  ))}
                  <li className="mt-1 text-xs text-ink-muted">Provided by {d.technician.name}. Not processed or verified by Pretty Please.</li>
                </ul>
              ) : null}
            </>
          ) : null}
        </div>
        <div className="rounded-card border border-line bg-surface p-5 text-sm">
          <h2 className="mb-1 font-semibold">Cancellation policy</h2>
          <p className="text-ink-muted">
            Free cancellation until {d.policy.free_until_hours} hours before{["pending", "confirmed"].includes(d.status) && future ? ` (${formatDateTime(freeUntil)})` : ""}.
          </p>
        </div>
        {d.customer_notes ? (
          <div className="rounded-card border border-line bg-surface p-5 text-sm">
            <h2 className="mb-1 font-semibold">{d.side === "customer" ? "Your notes" : `Notes from ${d.customer.firstName}`}</h2>
            <p className="whitespace-pre-line">{d.customer_notes}</p>
          </div>
        ) : null}
        {d.service.prep_notes && d.side === "customer" ? (
          <div className="rounded-card border border-line bg-surface p-5 text-sm">
            <h2 className="mb-1 font-semibold">Before you come</h2>
            <p className="whitespace-pre-line text-ink-muted">{d.service.prep_notes}</p>
          </div>
        ) : null}
        <p className="text-xs text-ink-muted">Requested {formatDateTime(d.created_at)} · Ends {formatClock(d.ends_at, tz)}</p>
      </aside>
    </div>
  );
}
