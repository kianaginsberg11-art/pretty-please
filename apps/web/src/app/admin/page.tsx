import Link from "next/link";
import { clsx } from "clsx";
import { PageTitle } from "@/components/ui/states";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Overview" };

type Counts = Record<
  | "customers"
  | "technicians"
  | "live_technicians"
  | "applications_waiting"
  | "open_reports"
  | "suspended_accounts"
  | "disputed_bookings"
  | "booking_requests"
  | "confirmed_bookings"
  | "completed_bookings",
  number
>;

export default async function AdminOverview() {
  const supabase = await createClient();
  const { data } = await supabase.rpc("admin_overview");
  const c = (data ?? {}) as Partial<Counts>;
  const n = (k: keyof Counts) => Number(c[k] ?? 0);

  const attention = [
    { label: "Applications waiting", value: n("applications_waiting"), href: "/admin/applications" },
    { label: "Open reports", value: n("open_reports"), href: "/admin/reports" },
    { label: "Suspended accounts", value: n("suspended_accounts"), href: "/admin/users?filter=suspended" },
    { label: "Disputed bookings", value: n("disputed_bookings"), href: "/admin/bookings?status=disputed" },
  ];
  const totals = [
    { label: "Clients", value: n("customers") },
    { label: "Technicians signed up", value: n("technicians") },
    { label: "Technicians live", value: n("live_technicians") },
    { label: "Booking requests", value: n("booking_requests") },
    { label: "Confirmed bookings", value: n("confirmed_bookings") },
    { label: "Completed bookings", value: n("completed_bookings") },
  ];

  return (
    <>
      <PageTitle title="Overview" subtitle="All-time totals, without demo accounts. Use Analytics for dates and colleges." />
      <h2 className="mb-3 text-sm font-semibold text-ink-muted">Needs attention</h2>
      <ul className="mb-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {attention.map((a) => (
          <li key={a.label}>
            <Link
              href={a.href}
              className={clsx(
                "flex items-center justify-between gap-3 rounded-card border p-4 hover:bg-surface-muted",
                a.value ? "border-blush bg-blush-tint/40" : "border-line bg-surface",
              )}
            >
              <span className="text-sm font-medium">{a.label}</span>
              <span className={clsx("font-display text-3xl font-semibold tabular-nums", a.value ? "text-blush-strong" : "text-ink-muted/60")}>
                {a.value}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <h2 className="mb-3 text-sm font-semibold text-ink-muted">Totals</h2>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {totals.map((m) => (
          <div key={m.label} className="rounded-card border border-line bg-surface p-4">
            <dt className="text-sm text-ink-muted">{m.label}</dt>
            <dd className="mt-2 font-display text-3xl font-semibold tabular-nums">{m.value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
