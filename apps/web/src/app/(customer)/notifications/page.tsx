import { Bell } from "lucide-react";
import { EmptyState, PageTitle } from "@/components/ui/states";

export const metadata = { title: "Notifications" };

export default function NotificationsPage() {
  return (
    <>
      <PageTitle title="Notifications" />
      <EmptyState
        icon={Bell}
        title="You're all caught up"
        body="Booking updates, messages and review invitations will show up here."
      />
    </>
  );
}
