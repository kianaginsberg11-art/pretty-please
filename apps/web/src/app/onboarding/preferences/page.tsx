import { redirect } from "next/navigation";
import { OnboardingFrame } from "@/components/onboarding/frame";
import { PreferencesForm } from "@/components/onboarding/forms";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Your preferences" };

export default async function PreferencesStep() {
  const viewer = await getViewer();
  if (!viewer) redirect("/login?next=/onboarding");
  const supabase = await createClient();
  const [{ data: categories }, { data: prefs }] = await Promise.all([
    supabase.from("service_categories").select("id, name").eq("is_active", true).order("sort_order"),
    supabase.from("customer_profiles").select("preferred_category_ids, search_city, notify_reminders, notify_promos").eq("user_id", viewer.id).maybeSingle(),
  ]);
  return (
    <OnboardingFrame step="preferences" roles={viewer.roles} title="What are you looking for?" subtitle="All optional. It helps us show you the right technicians first.">
      <PreferencesForm
        categories={categories ?? []}
        initial={{
          categoryIds: prefs?.preferred_category_ids ?? [],
          area: prefs?.search_city ?? "",
          reminders: prefs?.notify_reminders ?? true,
          promos: prefs?.notify_promos ?? false,
        }}
      />
    </OnboardingFrame>
  );
}
