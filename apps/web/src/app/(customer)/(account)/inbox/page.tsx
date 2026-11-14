import { MessageCircle } from "lucide-react";
import { EmptyState, PageTitle } from "@/components/ui/states";

export const metadata = { title: "Inbox" };

export default function InboxPage() {
  return (
    <>
      <PageTitle title="Inbox" />
      <EmptyState
        icon={MessageCircle}
        title="No messages yet"
        body="Message a technician from their profile to ask about designs, timing or prices."
      />
    </>
  );
}
