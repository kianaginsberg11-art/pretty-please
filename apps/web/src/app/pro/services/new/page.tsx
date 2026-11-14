import { BackLink } from "@/components/pro/back-link";
import { ServiceForm } from "@/components/pro/service-form";
import { PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Add a service" };

export default async function NewServicePage() {
  await requireViewer("/pro/services/new");
  const supabase = await createClient();
  const { data: categories } = await supabase.from("service_categories").select("id, name").eq("is_active", true).order("sort_order");
  return (
    <div className="mx-auto max-w-2xl">
      <BackLink href="/pro/services">Services</BackLink>
      <PageTitle title="Add a service" />
      <ServiceForm
        serviceId={null}
        categories={categories ?? []}
        initial={{
          categoryId: "",
          title: "",
          description: "",
          price: "",
          priceType: "fixed",
          durationMin: "60",
          bufferMin: "0",
          deposit: "",
          prepNotes: "",
          isActive: true,
          addons: [],
        }}
      />
    </div>
  );
}
