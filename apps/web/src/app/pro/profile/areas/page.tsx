import { MapPin } from "lucide-react";
import { LOCATION_KIND_LABEL } from "@pp/core";
import { removeLocation } from "@/app/pro/actions";
import { InlineSubmit } from "@/components/forms/fields";
import { BackLink } from "@/components/pro/back-link";
import { LocationForm } from "@/components/pro/location-form";
import { PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { getMyTechnician } from "@/lib/pro";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Where you work" };

export default async function AreasPage() {
  const viewer = await requireViewer("/pro/profile/areas");
  const tech = (await getMyTechnician(viewer.id))!;
  const supabase = await createClient();
  const [{ data: locations }, { data: colleges }] = await Promise.all([
    supabase
      .from("service_locations")
      .select("id, kind, public_label, colleges(short_name, name), private_addresses(line1, city)")
      .eq("technician_id", tech.id)
      .eq("is_active", true)
      .order("created_at"),
    supabase.from("colleges").select("id, name").eq("is_active", true).order("name"),
  ]);
  return (
    <div className="mx-auto max-w-2xl">
      <BackLink href="/pro/profile">Profile</BackLink>
      <PageTitle title="Where you work" subtitle="Clients see the area. Your exact address stays private until you confirm a booking." />
      {locations?.length ? (
        <ul className="mb-8 divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
          {locations.map((l) => {
            const college = l.colleges as unknown as { short_name: string | null; name: string } | null;
            const addr = (l.private_addresses as unknown as { line1: string; city: string }[] | { line1: string; city: string } | null);
            const a = Array.isArray(addr) ? addr[0] : addr;
            return (
              <li key={l.id} className="flex items-start gap-3 px-4 py-4 md:px-5">
                <MapPin aria-hidden className="mt-0.5 size-5 shrink-0 text-blush-strong" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{l.public_label}</p>
                  <p className="text-sm text-ink-muted">
                    {LOCATION_KIND_LABEL[l.kind as keyof typeof LOCATION_KIND_LABEL]}
                    {college ? ` · ${college.short_name ?? college.name}` : ""}
                  </p>
                  {a ? <p className="mt-1 text-sm text-ink-muted">Private address: {a.line1}, {a.city}</p> : null}
                </div>
                <form action={removeLocation.bind(null, l.id)}>
                  <InlineSubmit className="text-danger hover:bg-[#FBEDEF]" pendingLabel="Removing…">
                    Remove
                  </InlineSubmit>
                </form>
              </li>
            );
          })}
        </ul>
      ) : null}
      <section aria-labelledby="add-area" className="rounded-card border border-line bg-surface p-5">
        <h2 id="add-area" className="mb-4 text-lg font-semibold">
          {locations?.length ? "Add another area" : "Add your first area"}
        </h2>
        <LocationForm colleges={colleges ?? []} defaultCollegeId={tech.collegeId ?? viewer.collegeId} />
      </section>
    </div>
  );
}
