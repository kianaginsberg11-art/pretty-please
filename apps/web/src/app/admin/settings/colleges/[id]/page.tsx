import { notFound } from "next/navigation";
import { CollegeForm } from "@/components/admin/college-form";
import { BackLink } from "@/components/pro/back-link";
import { PageTitle } from "@/components/ui/states";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Edit college" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditCollegePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();
  const { data: c } = await supabase.from("colleges").select("id, name, short_name, city, state, email_domains, lat, lng, is_active").eq("id", id).maybeSingle();
  if (!c) notFound();
  return (
    <div className="max-w-2xl">
      <BackLink href="/admin/settings/colleges">Colleges</BackLink>
      <PageTitle title={c.short_name ?? c.name} />
      <CollegeForm
        collegeId={c.id}
        initial={{
          name: c.name,
          shortName: c.short_name ?? "",
          city: c.city,
          state: c.state,
          domains: (c.email_domains as string[]).join(", "),
          lat: c.lat === null ? "" : String(c.lat),
          lng: c.lng === null ? "" : String(c.lng),
          isActive: c.is_active,
        }}
      />
    </div>
  );
}
