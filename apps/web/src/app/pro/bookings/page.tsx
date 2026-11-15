import { CalendarDays } from "lucide-react";
import { AdminTabs } from "@/components/admin/tabs";
import { BookingList } from "@/components/booking/booking-list";
import { EmptyState, PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { ROW_FIELDS, type BookingRow } from "@/lib/bookings";
import { getMyTechnician } from "@/lib/pro";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Bookings" };

const TABS = [
  { key: "requests", label: "Requests" },
  { key: "upcoming", label: "Upcoming" },
  { key: "past", label: "Past" },
] as const;

export default async function ProBookingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const viewer = await requireViewer("/pro/bookings");
  const tech = (await getMyTechnician(viewer.id))!;
  const sp = await searchParams;
  const tab = TABS.find((t) => t.key === sp.tab)?.key ?? "requests";
  const supabase = await createClient();
  const now = new Date().toISOString();
  let q = supabase.from("bookings").select(`${ROW_FIELDS}, users!bookings_customer_id_fkey(first_name, last_name)`).eq("technician_id", tech.id);
  if (tab === "requests") q = q.eq("status", "pending").gt("expires_at", now).order("starts_at");
  else if (tab === "upcoming") q = q.in("status", ["confirmed", "cancellation_requested"]).gt("ends_at", now).order("starts_at");
  else q = q.or(`status.in.(declined,expired,cancelled,completed,no_show,disputed),and(status.eq.confirmed,ends_at.lte.${now})`).order("starts_at", { ascending: false }).limit(50);
  const { data, error } = await q;
  const rows = (data ?? []).map((b) => {
    const u = (b as unknown as { users: { first_name: string; last_name: string } | null }).users;
    return { ...(b as unknown as BookingRow), who: u ? `${u.first_name} ${u.last_name.slice(0, 1)}.` : "Client" };
  });
  return (
    <>
      <PageTitle title="Bookings" />
      <AdminTabs label="Bookings" items={TABS.map((t) => ({ href: `/pro/bookings${t.key === "requests" ? "" : `?tab=${t.key}`}`, label: t.label, active: t.key === tab }))} />
      {error ? (
        <p role="alert" className="text-sm text-danger">Couldn&apos;t load bookings. Refresh to try again.</p>
      ) : rows.length ? (
        <BookingList rows={rows} hrefBase="/pro/bookings" who="customer" />
      ) : (
        <EmptyState
          icon={CalendarDays}
          title={tab === "requests" ? "No requests waiting" : tab === "upcoming" ? "No upcoming appointments" : "No past appointments yet"}
          body={tab === "requests" ? "New booking requests appear here. You have 24 hours to answer each one." : "Bookings show up here once they're confirmed."}
        />
      )}
    </>
  );
}
