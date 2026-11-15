import Link from "next/link";
import { notFound } from "next/navigation";
import { BOOKING_STATUS_LABEL, formatCents, type BookingStatus, type ServiceSnapshot } from "@pp/core";
import { DisputeForm } from "@/components/admin/dispute-form";
import { RefundForm } from "@/components/admin/trial-form";
import { ActionButton } from "@/components/payments/payment-controls";
import { adminRetryRefund } from "@/app/payment-actions";
import { PAYMENT_KIND_LABEL, PAYMENT_STATUS_LABEL, type PaymentKind, type PaymentStatus } from "@pp/core";
import { BackLink } from "@/components/pro/back-link";
import { StatusPill } from "@/components/ui/badges";
import { PageTitle } from "@/components/ui/states";
import { formatDateTime, formatWhen } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Booking" };

export default async function AdminBookingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string }> }) {
  const { id } = await params;
  const { done } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: b } = await supabase
    .from("bookings")
    .select("id, status, starts_at, ends_at, service_snapshot, total_cents, customer_notes, dispute_reason, cancel_reason, cancel_late, customer_id, technician_id, payment_mode, paid_cents, refunded_cents, deposit_cents, technician_profiles(display_name, user_id)")
    .eq("id", id)
    .maybeSingle();
  if (!b) notFound();
  const [{ data: events }, { data: customer }, { data: reports }, { data: payments }] = await Promise.all([
    supabase.from("booking_events").select("id, from_status, to_status, actor, reason, created_at").eq("booking_id", id).order("created_at"),
    supabase.from("users").select("first_name, last_name").eq("id", b.customer_id).maybeSingle(),
    supabase.from("reports").select("id, category, details, status, created_at").eq("subject_type", "booking").eq("subject_id", id),
    supabase.from("payments").select("id, kind, status, amount_cents, application_fee_cents, refunded_cents, reason, failure_message, succeeded_at, created_at").eq("booking_id", id).neq("status", "cancelled").order("created_at"),
  ]);
  const pendingRefunds = (payments ?? []).filter((p) => p.kind === "refund" && p.status === "pending").reduce((n, p) => n + p.amount_cents, 0);
  const refundable = Math.max(0, b.paid_cents - b.refunded_cents - pendingRefunds);
  const snap = b.service_snapshot as ServiceSnapshot;
  const tp = b.technician_profiles as unknown as { display_name: string; user_id: string } | null;
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <BackLink href="/admin/bookings">Bookings</BackLink>
        <PageTitle title={snap.title} subtitle={formatWhen(b.starts_at)} />
        <StatusPill status={b.status as BookingStatus} />
      </div>
      {done === "refunded" || done === "retried" ? (
        <p role="status" className="rounded-card border border-success/30 bg-[#E4F0E8] px-4 py-3 text-sm text-[#2C5A40]">
          {done === "refunded" ? "Refund started. The client is told when Stripe confirms it." : "Refund sent again."}
        </p>
      ) : null}
      {done === "settled" ? (
        <p role="status" className="rounded-card border border-success/30 bg-[#E4F0E8] px-4 py-3 text-sm text-[#2C5A40]">
          Dispute settled. Both people can see the outcome on the booking.
        </p>
      ) : null}
      <dl className="grid gap-3 rounded-card border border-line bg-surface p-5 text-sm sm:grid-cols-2">
        <div><dt className="text-ink-muted">Client</dt><dd><Link className="font-medium underline underline-offset-4" href={`/admin/users/${b.customer_id}`}>{customer ? `${customer.first_name} ${customer.last_name}` : "Client"}</Link></dd></div>
        <div><dt className="text-ink-muted">Technician</dt><dd>{tp ? <Link className="font-medium underline underline-offset-4" href={`/admin/users/${tp.user_id}`}>{tp.display_name}</Link> : "—"}</dd></div>
        <div><dt className="text-ink-muted">Total</dt><dd>{formatCents(b.total_cents)} · {b.payment_mode === "stripe" ? `card (${formatCents(b.paid_cents)} paid${b.refunded_cents ? `, ${formatCents(b.refunded_cents)} refunded` : ""})` : "paid directly"}</dd></div>
        <div><dt className="text-ink-muted">Where</dt><dd>{snap.location_label ?? "—"}</dd></div>
        {b.customer_notes ? <div className="sm:col-span-2"><dt className="text-ink-muted">Client notes</dt><dd className="whitespace-pre-line">{b.customer_notes}</dd></div> : null}
        {b.cancel_reason ? <div className="sm:col-span-2"><dt className="text-ink-muted">Cancellation reason</dt><dd>{b.cancel_reason}{b.cancel_late ? " (late)" : ""}</dd></div> : null}
      </dl>
      {reports?.length ? (
        <section className="rounded-card border border-line bg-surface p-5 text-sm">
          <h2 className="mb-2 font-semibold">Reported issues</h2>
          <ul className="flex flex-col gap-3">
            {reports.map((r) => (
              <li key={r.id}><p className="font-medium">{r.category.replace(/_/g, " ")} · {r.status}</p><p className="whitespace-pre-line">{r.details}</p><p className="text-xs text-ink-muted">{formatDateTime(r.created_at)} · <Link href="/admin/reports" className="underline">reports queue</Link></p></li>
            ))}
          </ul>
        </section>
      ) : null}
      {b.status === "disputed" ? (
        <section className="rounded-card border border-blush bg-surface p-5">
          <h2 className="mb-3 text-lg font-semibold">Settle the dispute</h2>
          <DisputeForm id={b.id} refundableCents={refundable} />
        </section>
      ) : null}
      {payments?.length ? (
        <section className="rounded-card border border-line bg-surface p-5 text-sm">
          <h2 className="mb-3 text-lg font-semibold">Card payments</h2>
          <ul className="flex flex-col divide-y divide-line">
            {payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <span>
                  <span className="font-medium">{PAYMENT_KIND_LABEL[p.kind as PaymentKind]} · {PAYMENT_STATUS_LABEL[p.status as PaymentStatus]}</span>
                  <span className="block text-ink-muted">{formatDateTime(p.succeeded_at ?? p.created_at)}{p.reason ? ` · ${p.reason}` : ""}{p.failure_message ? ` · ${p.failure_message}` : ""}</span>
                </span>
                <span className="flex items-center gap-3">
                  <span className="tabular-nums">{p.kind === "refund" ? "−" : ""}{formatCents(p.amount_cents)}<span className="block text-xs text-ink-muted">fee {formatCents(p.application_fee_cents)}</span></span>
                  {p.kind === "refund" && p.status === "failed" ? <ActionButton action={adminRetryRefund.bind(null, p.id, b.id)} variant="secondary" pendingLabel="Retrying…">Try again</ActionButton> : null}
                </span>
              </li>
            ))}
          </ul>
          {refundable > 0 && b.status !== "disputed" ? (
            <div className="mt-4 border-t border-line pt-4">
              <h3 className="mb-2 font-semibold">Refund</h3>
              <RefundForm bookingId={b.id} maxLabel={formatCents(refundable)} />
            </div>
          ) : null}
        </section>
      ) : null}
      <section>
        <h2 className="mb-2 text-lg font-semibold">History</h2>
        <ol className="flex flex-col gap-2 text-sm">
          {(events ?? []).map((e) => (
            <li key={e.id} className="rounded-lg border border-line bg-surface px-3 py-2">
              <span className="font-medium">{e.from_status === e.to_status ? e.reason : `${e.from_status ? `${BOOKING_STATUS_LABEL[e.from_status as BookingStatus]} → ` : ""}${BOOKING_STATUS_LABEL[e.to_status as BookingStatus]}`}</span>
              <span className="text-ink-muted"> · {e.actor} · {formatDateTime(e.created_at)}</span>
              {e.reason && e.from_status !== e.to_status ? <span className="block text-ink-muted">“{e.reason}”</span> : null}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
