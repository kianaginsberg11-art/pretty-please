import { notFound } from "next/navigation";
import { archiveService } from "@/app/pro/actions";
import { InlineSubmit } from "@/components/forms/fields";
import { BackLink } from "@/components/pro/back-link";
import { ServiceForm } from "@/components/pro/service-form";
import { PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { getMyTechnician } from "@/lib/pro";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Edit service" };

const dollars = (cents: number) => (cents % 100 ? (cents / 100).toFixed(2) : String(cents / 100));

export default async function EditServicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await requireViewer(`/pro/services/${id}`);
  const tech = (await getMyTechnician(viewer.id))!;
  const supabase = await createClient();
  const [{ data: s }, { data: categories }] = await Promise.all([
    supabase
      .from("services")
      .select("*, service_addons(id, name, price_cents, duration_min)")
      .eq("id", id)
      .eq("technician_id", tech.id)
      .is("archived_at", null)
      .maybeSingle(),
    supabase.from("service_categories").select("id, name, is_active").order("sort_order"),
  ]);
  if (!s) notFound();
  const addons = (s.service_addons as { id: string; name: string; price_cents: number; duration_min: number }[]) ?? [];
  return (
    <div className="mx-auto max-w-2xl">
      <BackLink href="/pro/services">Services</BackLink>
      <PageTitle title="Edit service" />
      <ServiceForm
        serviceId={s.id}
        // A category hidden after this service was made stays selectable here.
        categories={(categories ?? []).filter((c) => c.is_active || c.id === s.category_id)}
        initial={{
          categoryId: s.category_id,
          title: s.title,
          description: s.description ?? "",
          price: dollars(s.price_cents),
          priceType: s.price_type,
          durationMin: String(s.duration_min),
          bufferMin: String(s.buffer_min),
          deposit: s.deposit_cents ? dollars(s.deposit_cents) : "",
          prepNotes: s.prep_notes ?? "",
          isActive: s.is_active,
          addons: addons.map((a) => ({ id: a.id, name: a.name, price: dollars(a.price_cents), minutes: String(a.duration_min) })),
        }}
      />
      <form action={archiveService.bind(null, s.id)} className="mt-8 border-t border-line pt-6 text-center">
        <InlineSubmit className="text-danger hover:bg-[#FBEDEF]" pendingLabel="Removing…">
          Remove this service
        </InlineSubmit>
        <p className="mt-1 text-xs text-ink-muted">Past bookings keep their details. Use Pause instead to hide it for a while.</p>
      </form>
    </div>
  );
}
