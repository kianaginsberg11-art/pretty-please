import { InboxList } from "@/components/messages/inbox-list";
import { PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { getInbox } from "@/lib/messages";

export const metadata = { title: "Inbox" };

export default async function ProInboxPage() {
  await requireViewer("/pro/inbox");
  const { rows, error } = await getInbox("technician");
  return (
    <>
      <PageTitle title="Inbox" />
      {error ? (
        <p role="alert" className="text-sm text-danger">Couldn&apos;t load your messages. Refresh to try again.</p>
      ) : (
        <InboxList rows={rows} base="/pro/inbox" empty={{ title: "No client messages yet", body: "Questions from clients and messages about bookings will appear here." }} />
      )}
    </>
  );
}
