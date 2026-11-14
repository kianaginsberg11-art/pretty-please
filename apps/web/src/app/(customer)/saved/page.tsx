import { Heart } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, PageTitle } from "@/components/ui/states";

export const metadata = { title: "Saved" };

export default function SavedPage() {
  return (
    <>
      <PageTitle title="Saved" />
      <EmptyState
        icon={Heart}
        title="Nothing saved yet"
        body="Tap the heart on a technician to keep them here for quick booking."
        action={<ButtonLink href="/explore">Explore technicians</ButtonLink>}
      />
    </>
  );
}
