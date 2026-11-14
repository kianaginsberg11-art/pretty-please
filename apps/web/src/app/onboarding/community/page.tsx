import { redirect } from "next/navigation";
import { OnboardingFrame } from "@/components/onboarding/frame";
import { CommunityForm } from "@/components/onboarding/forms";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Your college community" };

export default async function CommunityStep() {
  const viewer = await getViewer();
  if (!viewer) redirect("/login?next=/onboarding");
  const supabase = await createClient();
  const { data: colleges } = await supabase.from("colleges").select("id, name, city, state").eq("is_active", true).order("name");
  return (
    <OnboardingFrame step="community" roles={viewer.roles} title="Which college community are you part of?">
      <CommunityForm colleges={colleges ?? []} current={viewer.collegeId} />
    </OnboardingFrame>
  );
}
