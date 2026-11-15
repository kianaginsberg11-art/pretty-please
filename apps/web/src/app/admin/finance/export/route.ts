import { NextResponse, type NextRequest } from "next/server";
import { PAYMENT_KIND_LABEL, PAYMENT_STATUS_LABEL, type PaymentKind, type PaymentStatus } from "@pp/core";
import { parseRange } from "@/lib/admin-range";
import { csvCell, dollars } from "@/lib/periods";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Every payment and refund in the chosen dates, for bookkeeping. Admins only (checked by the database). */
export async function GET(request: NextRequest) {
  const sp = Object.fromEntries(request.nextUrl.searchParams);
  const { fromIso, toIso } = parseRange(sp);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_payments_export", { p_from: fromIso, p_to: toIso, p_college: sp.college || null });
  if (error) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  type Row = { created_at: string; succeeded_at: string | null; kind: PaymentKind; status: PaymentStatus; amount_cents: number; fee_cents: number; refunded_cents: number; booking_id: string; service: string; technician: string; customer: string; reason: string | null; stripe_payment_intent_id: string | null; stripe_refund_id: string | null };
  const sign = (r: Row) => (r.kind === "refund" ? -1 : 1);
  const lines = [
    ["Created", "Completed", "Type", "Status", "Amount", "Fee", "Refunded", "Technician", "Client", "Service", "Reason", "Booking", "Stripe payment", "Stripe refund"].join(","),
    ...((data ?? []) as Row[]).map((r) =>
      [r.created_at, r.succeeded_at, PAYMENT_KIND_LABEL[r.kind], PAYMENT_STATUS_LABEL[r.status], dollars(sign(r) * r.amount_cents), dollars(sign(r) * r.fee_cents), dollars(r.refunded_cents), r.technician, r.customer, r.service, r.reason, r.booking_id, r.stripe_payment_intent_id, r.stripe_refund_id]
        .map(csvCell)
        .join(","),
    ),
  ];
  return new NextResponse(lines.join("\r\n") + "\r\n", {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="pretty-please-payments.csv"', "cache-control": "no-store" },
  });
}
