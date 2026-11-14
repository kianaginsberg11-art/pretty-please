import { CircleUserRound } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, PageTitle } from "@/components/ui/states";

export const metadata = { title: "Profile" };

export default function ProfilePage() {
  // TODO(milestone 2): account, community, student verification, notification
  // preferences, privacy, help, add technician role, delete account, log out.
  return (
    <>
      <PageTitle title="Profile" />
      <EmptyState
        icon={CircleUserRound}
        title="Log in to see your profile"
        body="Manage your account, college community and notification settings."
        action={<ButtonLink href="/login">Log in</ButtonLink>}
      />
    </>
  );
}
