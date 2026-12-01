import { redirect } from "next/navigation";
import { OnboardingFrame } from "@/components/onboarding/frame";
import { ProStartForm } from "@/components/onboarding/forms";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Start your PROfile" };

export default async function ProStep() {
  const viewer = await getViewer();
  if (!viewer) redirect("/login?next=/onboarding");
  const supabase = await createClient();
  const { data: draft } = await supabase.from("technician_profiles").select("display_name, business_name").eq("user_id", viewer.id).maybeSingle();
  return (
    <OnboardingFrame step="pro" roles={viewer.roles} title={<span aria-label="Start your Pro profile">Start your <em className="font-semibold">PRO</em>file</span>} subtitle="This is how clients will find you.">
      <ProStartForm initial={{ displayName: draft?.display_name ?? "", businessName: draft?.business_name ?? "" }} />
    </OnboardingFrame>
  );
}
