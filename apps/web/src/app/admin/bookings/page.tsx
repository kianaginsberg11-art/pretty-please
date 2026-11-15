import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { BOOKING_STATUS_LABEL, BOOKING_STATUSES, formatCents, type BookingStatus } from "@pp/core";
import { AdminTabs, Pager } from "@/components/admin/tabs";
import { StatusPill } from "@/components/ui/badges";
import { EmptyState, PageTitle } from "@/components/ui/states";
import { formatDateTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Bookings" };
const PAGE = 25;
const FILTERS: (BookingStatus | "all")[] = ["all", "disputed", "pending", "confirmed", "completed", "cancelled", "no_show", "declined", "expired"];

export default async function AdminBookingsPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  const sp = await searchParams;
  const status = (BOOKING_STATUSES as readonly string[]).includes(sp.status ?? "") ? (sp.status as BookingStatus) : null;
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_bookings", { p_status: status, p_limit: PAGE, p_offset: (page - 1) * PAGE });
  const rows = (data ?? []) as { id: string; status: BookingStatus; starts_at: string; service_title: string; total_cents: number; customer_name: string; technician_name: string; total: number }[];
  const total = Number(rows[0]?.total ?? 0);
  const href = (s: string | null, p = 1) => `/admin/bookings${s || p > 1 ? "?" : ""}${s ? `status=${s}` : ""}${s && p > 1 ? "&" : ""}${p > 1 ? `page=${p}` : ""}`;
  return (
    <>
      <PageTitle title="Bookings" subtitle={error ? undefined : `${total} ${total === 1 ? "booking" : "bookings"}`} />
      <AdminTabs label="Status" items={FILTERS.map((f) => ({ href: href(f === "all" ? null : f), label: f === "all" ? "All" : BOOKING_STATUS_LABEL[f], active: (status ?? "all") === f }))} />
      {error ? (
        <p role="alert" className="text-sm text-danger">Couldn&apos;t load bookings.</p>
      ) : rows.length ? (
        <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/admin/bookings/${r.id}`} className="flex flex-col gap-1 px-4 py-3 hover:bg-surface-muted sm:flex-row sm:items-center sm:gap-4 md:px-5">
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2"><span className="font-medium">{r.service_title}</span><StatusPill status={r.status} /></span>
                  <span className="block truncate text-sm text-ink-muted">{r.customer_name} with {r.technician_name} · {formatCents(r.total_cents)}</span>
                </span>
                <span className="text-sm text-ink-muted">{formatDateTime(r.starts_at)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={CalendarDays} title="No bookings here" body="Bookings appear as clients request appointments." />
      )}
      <Pager page={page} pageSize={PAGE} total={total} hrefFor={(p) => href(status, p)} />
    </>
  );
}
