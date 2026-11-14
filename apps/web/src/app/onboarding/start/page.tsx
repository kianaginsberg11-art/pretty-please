import { redirect } from "next/navigation";
import { OnboardingFrame } from "@/components/onboarding/frame";
import { StartForm } from "@/components/onboarding/forms";
import { getViewer } from "@/lib/auth";

export const metadata = { title: "Welcome" };

export default async function StartStep() {
  const viewer = await getViewer();
  if (!viewer) redirect("/login?next=/onboarding");
  return (
    <OnboardingFrame step="start" roles={viewer.roles} title="Welcome to Pretty Please" subtitle="A few details before you start.">
      <StartForm firstName={viewer.firstName} lastName={viewer.lastName} />
    </OnboardingFrame>
  );
}
