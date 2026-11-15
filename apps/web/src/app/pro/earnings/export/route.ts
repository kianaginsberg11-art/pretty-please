import { NextResponse, type NextRequest } from "next/server";
import { PAYMENT_KIND_LABEL, PAYMENT_STATUS_LABEL } from "@pp/core";
import { loadEarnings } from "@/lib/earnings";
import { csvCell, dollars, periodRange } from "@/lib/periods";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const sign = (r: { kind: string }) => (r.kind === "refund" ? -1 : 1);

/** The technician's card payments for a period, as CSV. */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Log in first" }, { status: 401 });
  const { data: tp } = await supabase.from("technician_profiles").select("id, timezone").eq("user_id", auth.user.id).maybeSingle();
  if (!tp) return NextResponse.json({ error: "Technicians only" }, { status: 403 });
  const period = periodRange(request.nextUrl.searchParams.get("period") ?? undefined, tp.timezone);
  const { rows } = await loadEarnings(tp.id, period.from, period.to);
  const lines = [
    ["Paid at", "Client", "Service", "Appointment", "Type", "Status", "Amount", "Fee", "You receive", "Booking"].join(","),
    ...rows.map((r) =>
      [r.succeeded_at, r.client, r.service, r.starts_at, PAYMENT_KIND_LABEL[r.kind], PAYMENT_STATUS_LABEL[r.status], dollars(sign(r) * r.amount_cents), dollars(sign(r) * r.application_fee_cents), dollars(sign(r) * (r.amount_cents - r.application_fee_cents)), r.booking_id]
        .map(csvCell)
        .join(","),
    ),
  ];
  return new NextResponse(lines.join("\r\n") + "\r\n", {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="pretty-please-earnings-${period.key}.csv"`,
      "cache-control": "no-store",
    },
  });
}
