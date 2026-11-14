import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { HOME_BY_ROLE } from "@/lib/nav";

/** Sends each person to the first onboarding step they haven't done. */
export default async function OnboardingIndex() {
  const viewer = await getViewer();
  if (!viewer) redirect("/login?next=/onboarding");
  const hasSelfRole = viewer.roles.includes("customer") || viewer.roles.includes("technician");
  if (!hasSelfRole || !viewer.adultConfirmed || !viewer.termsAccepted) redirect("/onboarding/start");
  if (viewer.onboardingDone) redirect(HOME_BY_ROLE[viewer.activeRole]);
  redirect("/onboarding/community");
}
