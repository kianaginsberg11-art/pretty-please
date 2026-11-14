import { MessageCircle } from "lucide-react";
import { EmptyState, PageTitle } from "@/components/ui/states";

export const metadata = { title: "Inbox" };

export default function ProInboxPage() {
  return (
    <>
      <PageTitle title="Inbox" />
      <EmptyState
        icon={MessageCircle}
        title="No client messages yet"
        body="Questions from clients and messages about bookings will appear here."
      />
    </>
  );
}
