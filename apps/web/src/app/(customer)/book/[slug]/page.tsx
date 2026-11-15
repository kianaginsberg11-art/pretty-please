import { notFound, redirect } from "next/navigation";
import { track } from "@/lib/analytics";
import type { PriceType } from "@pp/core";
import { BookingFlow, type FlowService } from "@/components/booking/booking-flow";
import { BackLink } from "@/components/pro/back-link";
import { EmptyState, PageTitle } from "@/components/ui/states";
import { CalendarX } from "lucide-react";
import { requireViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Book", robots: { index: false } };

export default async function BookPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ service?: string }> }) {
  const { slug } = await params;
  const { service } = await searchParams;
  const viewer = await requireViewer(`/book/${slug}${service ? `?service=${service}` : ""}`);
  const supabase = await createClient();
  const { data: tp } = await supabase
    .from("technician_profiles")
    .select("id, user_id, display_name, timezone, request_ttl_hours, payment_ttl_hours, booking_mode, approval_status")
    .eq("slug", slug)
    .maybeSingle();
  if (!tp || tp.approval_status !== "approved") notFound();
  if (tp.user_id === viewer.id) redirect(`/t/${slug}`);

  const [{ data: services }, { data: locations }, { data: policy }, { data: bookable }, { data: takesCards }] = await Promise.all([
    supabase
      .from("services")
      .select("id, title, description, price_cents, price_type, duration_min, deposit_cents, prep_notes, service_addons(id, name, price_cents, duration_min, is_active)")
      .eq("technician_id", tp.id)
      .eq("is_active", true)
      .is("archived_at", null)
      .order("price_cents"),
    supabase.from("service_locations").select("id, public_label, kind").eq("technician_id", tp.id).eq("is_active", true).order("created_at"),
    supabase.rpc("effective_cancellation_policy", { p_technician_id: tp.id }).maybeSingle(),
    supabase.rpc("is_technician_bookable", { p_technician_id: tp.id }),
    supabase.rpc("technician_takes_cards", { p_technician_id: tp.id }),
  ]);
  const flow: FlowService[] = (services ?? []).map((s) => ({
    id: s.id,
    title: s.title,
    description: s.description,
    price_cents: s.price_cents,
    price_type: s.price_type as PriceType,
    duration_min: s.duration_min,
    deposit_cents: s.deposit_cents,
    prep_notes: s.prep_notes,
    addons: ((s.service_addons ?? []) as { id: string; name: string; price_cents: number; duration_min: number; is_active: boolean }[]).filter((a) => a.is_active),
  }));
  if (flow.length) await track("booking_started", { technician_id: tp.id }, viewer.id);
  const pol = policy as { free_until_hours: number; description: string | null } | null;

  return (
    <div>
      <BackLink href={`/t/${slug}`}>{tp.display_name}</BackLink>
      <PageTitle title={`Book with ${tp.display_name}`} />
      {viewer.suspended ? null : !bookable || !flow.length ? (
        <EmptyState icon={CalendarX} title="Not taking bookings right now" body={`${tp.display_name} isn't taking new requests at the moment. Save their profile to check back later.`} />
      ) : (
        <BookingFlow
          technicianName={tp.display_name}
          services={flow}
          locations={(locations ?? []).map((l) => ({ id: l.id, label: l.public_label, kind: l.kind }))}
          timezone={tp.timezone}
          policy={{ hours: pol?.free_until_hours ?? 24, description: pol?.description ?? null }}
          takesCards={takesCards === true}
          instant={tp.booking_mode === "instant"}
          payHours={tp.payment_ttl_hours}
          initialServiceId={flow.some((s) => s.id === service) ? service! : null}
          ttlHours={tp.request_ttl_hours}
        />
      )}
    </div>
  );
}
