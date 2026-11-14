import { CommunityForm } from "@/components/onboarding/forms";
import { PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "College community" };

export default async function CommunitySettings() {
  const viewer = await requireViewer("/settings/community");
  const supabase = await createClient();
  const { data: colleges } = await supabase.from("colleges").select("id, name, city, state").eq("is_active", true).order("name");
  return (
    <div>
      <PageTitle title="College community" />
      <CommunityForm colleges={colleges ?? []} current={viewer.collegeId} returnTo="profile" />
    </div>
  );
}
