import "server-only";
import type { BookingActor, BookingStatus, FeeSnapshot, PaymentKind, PaymentMethod, PaymentStatus, ServiceSnapshot } from "@pp/core";
import { createClient } from "@/lib/supabase/server";

export interface BookingDetailData {
  id: string;
  side: "customer" | "technician";
  status: BookingStatus;
  starts_at: string;
  ends_at: string;
  created_at: string;
  expires_at: string | null;
  service_id: string;
  service: ServiceSnapshot;
  addons: { id: string; name: string; price_cents: number; duration_min: number }[];
  policy: { name?: string; free_until_hours: number; description?: string | null };
  subtotal_cents: number;
  addons_cents: number;
  total_cents: number;
  deposit_cents: number;
  customer_notes: string | null;
  payment_mode: "off_platform" | "stripe";
  proposed_starts_at: string | null;
  proposedByMe: boolean;
  cancel_reason: string | null;
  cancel_late: boolean | null;
  cancelledByMe: boolean;
  customer: { id: string; name: string; firstName: string };
  technician: { id: string; name: string; slug: string | null; userId: string | null };
  address: { line1: string; line2: string | null; city: string; postal_code: string; access_notes: string | null } | null;
  paymentMethods: { kind: PaymentMethod; handle: string | null }[];
  events: { id: string; from_status: BookingStatus | null; to_status: BookingStatus; actor: BookingActor; reason: string | null; created_at: string }[];
  hasOpenReport: boolean;
  timezone: string;
  money: {
    amount_due_cents: number;
    paid_cents: number;
    refunded_cents: number;
    refund_due_cents: number | null;
    balance_settled_at: string | null;
    fee_snapshot: FeeSnapshot | null;
    payments: { id: string; kind: PaymentKind; status: PaymentStatus; amount_cents: number; application_fee_cents: number; succeeded_at: string | null; created_at: string; reason: string | null }[];
  };
}

export async function getBooking(id: string, viewerId: string): Promise<BookingDetailData | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const { data: b } = await supabase
    .from("bookings")
    .select(
      "id, status, starts_at, ends_at, created_at, expires_at, service_id, location_id, service_snapshot, addons_snapshot, policy_snapshot, subtotal_cents, addons_cents, total_cents, deposit_cents, customer_notes, payment_mode, proposed_starts_at, proposed_by, cancel_reason, cancel_late, cancelled_by, customer_id, technician_id, amount_due_cents, paid_cents, refunded_cents, refund_due_cents, balance_settled_at, fee_snapshot",
    )
    .eq("id", id)
    .maybeSingle();
  if (!b) return null;
  const side = b.customer_id === viewerId ? "customer" : "technician";
  const [{ data: customer }, { data: tp }, { data: events }, address, payments, { data: reports }, { data: cardPayments }] = await Promise.all([
    supabase.from("users").select("first_name, last_name").eq("id", b.customer_id).maybeSingle(),
    supabase.from("technician_profiles").select("display_name, slug, user_id").eq("id", b.technician_id).maybeSingle(),
    supabase.from("booking_events").select("id, from_status, to_status, actor, reason, created_at").eq("booking_id", id).order("created_at"),
    b.location_id ? supabase.from("private_addresses").select("line1, line2, city, postal_code, access_notes").eq("location_id", b.location_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("technician_payment_methods").select("kind, handle").eq("technician_id", b.technician_id),
    supabase.from("reports").select("id").eq("subject_type", "booking").eq("subject_id", id).eq("reporter_id", viewerId).in("status", ["open", "investigating"]),
    b.payment_mode === "stripe"
      ? supabase.from("payments").select("id, kind, status, amount_cents, application_fee_cents, succeeded_at, created_at, reason").eq("booking_id", id).neq("status", "cancelled").order("created_at")
      : Promise.resolve({ data: [] }),
  ]);
  const snap = b.service_snapshot as ServiceSnapshot;
  const showAddress = side === "technician" || ["confirmed", "cancellation_requested"].includes(b.status);
  return {
    id: b.id,
    side,
    status: b.status as BookingStatus,
    starts_at: b.starts_at,
    ends_at: b.ends_at,
    created_at: b.created_at,
    expires_at: b.expires_at,
    service_id: b.service_id,
    service: snap,
    addons: (b.addons_snapshot ?? []) as BookingDetailData["addons"],
    policy: b.policy_snapshot as BookingDetailData["policy"],
    subtotal_cents: b.subtotal_cents,
    addons_cents: b.addons_cents,
    total_cents: b.total_cents,
    deposit_cents: b.deposit_cents,
    customer_notes: b.customer_notes,
    payment_mode: b.payment_mode as "off_platform" | "stripe",
    proposed_starts_at: b.proposed_starts_at,
    proposedByMe: b.proposed_by === viewerId,
    cancel_reason: b.cancel_reason,
    cancel_late: b.cancel_late,
    cancelledByMe: b.cancelled_by === viewerId,
    customer: {
      id: b.customer_id,
      name: customer ? `${customer.first_name} ${customer.last_name}`.trim() : "Client",
      firstName: customer?.first_name || "Your client",
    },
    technician: { id: b.technician_id, name: tp?.display_name ?? snap.technician_name ?? "Technician", slug: tp?.slug ?? snap.technician_slug ?? null, userId: tp?.user_id ?? null },
    address: showAddress ? ((address.data as BookingDetailData["address"]) ?? null) : null,
    paymentMethods: ((payments.data ?? []) as BookingDetailData["paymentMethods"]),
    events: (events ?? []) as BookingDetailData["events"],
    hasOpenReport: Boolean(reports?.length),
    timezone: snap.timezone ?? "America/Los_Angeles",
    money: {
      amount_due_cents: b.amount_due_cents,
      paid_cents: b.paid_cents,
      refunded_cents: b.refunded_cents,
      refund_due_cents: b.refund_due_cents,
      balance_settled_at: b.balance_settled_at,
      fee_snapshot: side === "technician" ? (b.fee_snapshot as FeeSnapshot | null) : null,
      payments: (cardPayments ?? []) as BookingDetailData["money"]["payments"],
    },
  };
}

export interface BookingRow {
  id: string;
  status: BookingStatus;
  starts_at: string;
  ends_at: string;
  expires_at: string | null;
  proposed_starts_at: string | null;
  service_snapshot: ServiceSnapshot;
  total_cents: number;
  customer_id: string;
  technician_id: string;
}

export const ROW_FIELDS = "id, status, starts_at, ends_at, expires_at, proposed_starts_at, service_snapshot, total_cents, customer_id, technician_id";
