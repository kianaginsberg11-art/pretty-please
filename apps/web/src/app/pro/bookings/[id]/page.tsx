import { notFound } from "next/navigation";
import { BookingDetail } from "@/components/booking/booking-detail";
import { BackLink } from "@/components/pro/back-link";
import { requireViewer } from "@/lib/auth";
import { getBooking } from "@/lib/bookings";

export const metadata = { title: "Booking" };

export default async function ProBookingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string }> }) {
  const { id } = await params;
  const viewer = await requireViewer(`/pro/bookings/${id}`);
  const d = await getBooking(id, viewer.id);
  if (!d || d.side !== "technician") notFound();
  return (
    <div>
      <BackLink href="/pro/bookings">Bookings</BackLink>
      <BookingDetail d={d} done={(await searchParams).done} />
    </div>
  );
}
