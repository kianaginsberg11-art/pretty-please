import { notFound } from "next/navigation";
import { BookingDetail } from "@/components/booking/booking-detail";
import { BackLink } from "@/components/pro/back-link";
import { requireViewer } from "@/lib/auth";
import { getBooking } from "@/lib/bookings";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Booking" };

export default async function BookingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ requested?: string; done?: string; payment?: string }> }) {
  const { id } = await params;
  const viewer = await requireViewer(`/bookings/${id}`);
  const d = await getBooking(id, viewer.id);
  if (!d || d.side !== "customer") notFound();
  const { requested, done, payment } = await searchParams;
  const supabase = await createClient();
  const { data: review } = await supabase.from("reviews").select("id, created_at, status").eq("booking_id", id).maybeSingle();
  const canReview =
    d.status === "completed" &&
    (review ? review.status === "published" && Date.now() - Date.parse(review.created_at) < 30 * 86_400_000 : Date.now() - Date.parse(d.ends_at) < 30 * 86_400_000);
  return (
    <div>
      <BackLink href="/bookings">Bookings</BackLink>
      {requested && ["pending", "accepted_awaiting_payment", "confirmed"].includes(d.status) ? (
        <p role="status" className="mb-6 rounded-card border border-success/30 bg-[#E4F0E8] px-4 py-3 text-sm text-[#2C5A40]">
          {d.status === "pending"
            ? `Request sent to ${d.technician.name}. We'll let you know when they respond.`
            : d.status === "accepted_awaiting_payment"
              ? "Your time is held. Pay below to confirm it."
              : `You're booked with ${d.technician.name}!`}
        </p>
      ) : null}
      {payment === "cancelled" && d.status === "accepted_awaiting_payment" ? (
        <p role="status" className="mb-6 rounded-card border border-warning/40 bg-[#FBF0DC] px-4 py-3 text-sm text-[#7A4F12]">
          You didn&apos;t finish paying, so nothing was charged. Your time is still held until the deadline below.
        </p>
      ) : null}
      <BookingDetail d={d} reviewHref={canReview ? `/bookings/${id}/review` : null} reviewLabel={review ? "Edit your review" : "Leave a review"} done={done} />
    </div>
  );
}
