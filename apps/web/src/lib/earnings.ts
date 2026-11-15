import "server-only";
import type { PaymentKind, PaymentStatus, ServiceSnapshot } from "@pp/core";
import { createClient } from "@/lib/supabase/server";

export interface EarningsTotals {
  gross_cents: number;
  refunds_cents: number;
  fees_cents: number;
  net_cents: number;
  payments: number;
  completed_paid: number;
  pending_refunds_cents: number;
}

export interface EarningsRow {
  id: string;
  booking_id: string;
  kind: PaymentKind;
  status: PaymentStatus;
  amount_cents: number;
  application_fee_cents: number;
  succeeded_at: string;
  service: string;
  client: string;
  starts_at: string;
}

export async function loadEarnings(technicianId: string, from: string, to: string) {
  const supabase = await createClient();
  const [{ data: totals }, { data: rows }, { data: payouts }] = await Promise.all([
    supabase.rpc("my_earnings", { p_from: from, p_to: to }),
    supabase
      .from("payments")
      .select("id, booking_id, kind, status, amount_cents, application_fee_cents, succeeded_at, bookings!inner(service_snapshot, starts_at, users!bookings_customer_id_fkey(first_name, last_name))")
      .eq("technician_id", technicianId)
      .in("status", ["succeeded", "partially_refunded", "refunded"])
      .gte("succeeded_at", from)
      .lt("succeeded_at", to)
      .order("succeeded_at", { ascending: false })
      .limit(500),
    supabase.from("stripe_payouts").select("stripe_payout_id, amount_cents, status, arrival_date").eq("technician_id", technicianId).order("created_at", { ascending: false }).limit(10),
  ]);
  type Raw = Omit<EarningsRow, "service" | "client" | "starts_at"> & { bookings: { service_snapshot: ServiceSnapshot; starts_at: string; users: { first_name: string; last_name: string } | null } };
  return {
    totals: (totals ?? { gross_cents: 0, refunds_cents: 0, fees_cents: 0, net_cents: 0, payments: 0, completed_paid: 0, pending_refunds_cents: 0 }) as EarningsTotals,
    rows: ((rows ?? []) as unknown as Raw[]).map((r) => ({
      id: r.id,
      booking_id: r.booking_id,
      kind: r.kind,
      status: r.status,
      amount_cents: r.amount_cents,
      application_fee_cents: r.application_fee_cents,
      succeeded_at: r.succeeded_at,
      service: r.bookings.service_snapshot.title,
      client: r.bookings.users ? `${r.bookings.users.first_name} ${r.bookings.users.last_name.slice(0, 1)}.` : "Client",
      starts_at: r.bookings.starts_at,
    })) as EarningsRow[],
    payouts: (payouts ?? []) as { stripe_payout_id: string; amount_cents: number; status: string; arrival_date: string | null }[],
  };
}
