import { CalendarDays } from "lucide-react";
import { AdminTabs } from "@/components/admin/tabs";
import { BookingList } from "@/components/booking/booking-list";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { ROW_FIELDS, type BookingRow } from "@/lib/bookings";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Bookings" };

const UPCOMING = ["pending", "accepted_awaiting_payment", "confirmed", "cancellation_requested"];

export default async function BookingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const viewer = await requireViewer("/bookings");
  const tab = (await searchParams).tab === "past" ? "past" : "upcoming";
  const supabase = await createClient();
  const now = new Date().toISOString();
  let q = supabase.from("bookings").select(ROW_FIELDS).eq("customer_id", viewer.id);
  q = tab === "upcoming" ? q.in("status", UPCOMING).gt("ends_at", now).order("starts_at") : q.or(`status.not.in.(${UPCOMING.join(",")}),ends_at.lte.${now}`).order("starts_at", { ascending: false }).limit(50);
  const { data, error } = await q;
  const rows = (data ?? []) as BookingRow[];
  return (
    <>
      <PageTitle title="Bookings" />
      <AdminTabs
        label="Bookings"
        items={[
          { href: "/bookings", label: "Upcoming", active: tab === "upcoming" },
          { href: "/bookings?tab=past", label: "Past", active: tab === "past" },
        ]}
      />
      {error ? (
        <p role="alert" className="text-sm text-danger">Couldn&apos;t load your bookings. Refresh to try again.</p>
      ) : rows.length ? (
        <BookingList rows={rows} hrefBase="/bookings" who="technician" />
      ) : (
        <EmptyState
          icon={CalendarDays}
          title={tab === "upcoming" ? "No upcoming appointments" : "No past appointments yet"}
          body={tab === "upcoming" ? "Requests you send and bookings you confirm show up here." : "Finished, cancelled and expired bookings collect here."}
          action={tab === "upcoming" ? <ButtonLink href="/explore">Find a technician</ButtonLink> : undefined}
        />
      )}
    </>
  );
}
