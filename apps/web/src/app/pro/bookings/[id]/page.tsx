import { notFound } from "next/navigation";
import { BookingDetail } from "@/components/booking/booking-detail";
import { BackLink } from "@/components/pro/back-link";
import { requireViewer } from "@/lib/auth";
import { getBooking } from "@/lib/bookings";
import { RateClientForm } from "@/components/reviews/rate-client-form";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Booking" };

export default async function ProBookingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string }> }) {
  const { id } = await params;
  const viewer = await requireViewer(`/pro/bookings/${id}`);
  const d = await getBooking(id, viewer.id);
  if (!d || d.side !== "technician") notFound();
  const supabase = await createClient();
  const { data: rated } = ["completed", "no_show"].includes(d.status) ? await supabase.rpc("my_customer_rating_exists", { p_booking_id: d.id }) : { data: true };
  const canRate = !rated;
  return (
    <div>
      <BackLink href="/pro/bookings">Bookings</BackLink>
      <BookingDetail
        d={d}
        done={(await searchParams).done}
        extra={
          canRate ? (
            <section className="rounded-card border border-line bg-surface p-4">
              <RateClientForm bookingId={d.id} clientName={d.customer.firstName} />
            </section>
          ) : null
        }
      />
    </div>
  );
}
