import { notFound } from "next/navigation";
import { BackLink } from "@/components/pro/back-link";
import { ReviewForm } from "@/components/reviews/review-form";
import { ErrorBanner, PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { getBooking } from "@/lib/bookings";
import { formatWhen } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Review", robots: { index: false } };

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await requireViewer(`/bookings/${id}/review`);
  const d = await getBooking(id, viewer.id);
  if (!d || d.side !== "customer") notFound();
  const supabase = await createClient();
  const { data: r } = await supabase.from("reviews").select("id, rating, body, display_mode, status, created_at").eq("booking_id", id).maybeSingle();
  const open = d.status === "completed" && (r ? Date.now() - Date.parse(r.created_at) < 30 * 86_400_000 && r.status === "published" : Date.now() - Date.parse(d.ends_at) < 30 * 86_400_000);
  return (
    <div className="mx-auto max-w-xl">
      <BackLink href={`/bookings/${id}`}>Booking</BackLink>
      <PageTitle title={r ? "Edit your review" : "Leave a review"} subtitle={`${d.service.title} with ${d.technician.name} · ${formatWhen(d.starts_at, d.timezone)}`} />
      {open ? (
        <ReviewForm bookingId={id} technicianName={d.technician.name} existing={r ? { id: r.id, rating: r.rating, body: r.body, anonymous: r.display_mode === "anonymous" } : null} />
      ) : (
        <ErrorBanner title="Reviews are closed for this booking" body="Reviews open after a completed appointment and can be left or edited for 30 days." />
      )}
      <p className="mt-6 text-xs text-ink-muted">Reviews come only from completed Pretty Please bookings and carry a Verified booking badge. {d.technician.name} can&apos;t edit or remove them.</p>
    </div>
  );
}
