import { PreferencesForm } from "@/components/onboarding/forms";
import { PageTitle } from "@/components/ui/states";
import { AddRolePrompt } from "@/components/account/add-role-prompt";
import { requireViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Services and notifications" };

export default async function PreferencesSettings() {
  const viewer = await requireViewer("/settings/preferences");
  if (!viewer.roles.includes("customer")) return <AddRolePrompt role="customer" />;
  const supabase = await createClient();
  const [{ data: categories }, { data: prefs }] = await Promise.all([
    supabase.from("service_categories").select("id, name").eq("is_active", true).order("sort_order"),
    supabase.from("customer_profiles").select("preferred_category_ids, search_city, notify_reminders, notify_promos").eq("user_id", viewer.id).maybeSingle(),
  ]);
  return (
    <div>
      <PageTitle title="Services and notifications" />
      <PreferencesForm
        returnTo="profile"
        categories={categories ?? []}
        initial={{
          categoryIds: prefs?.preferred_category_ids ?? [],
          area: prefs?.search_city ?? "",
          reminders: prefs?.notify_reminders ?? true,
          promos: prefs?.notify_promos ?? false,
        }}
      />
    </div>
  );
}
