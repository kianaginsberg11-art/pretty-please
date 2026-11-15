import { InboxList } from "@/components/messages/inbox-list";
import { ButtonLink } from "@/components/ui/button";
import { PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { getInbox } from "@/lib/messages";

export const metadata = { title: "Inbox" };

export default async function InboxPage() {
  await requireViewer("/inbox");
  const { rows, error } = await getInbox("customer");
  return (
    <>
      <PageTitle title="Inbox" />
      {error ? (
        <p role="alert" className="text-sm text-danger">Couldn&apos;t load your messages. Refresh to try again.</p>
      ) : (
        <InboxList rows={rows} base="/inbox" empty={{ title: "No messages yet", body: "Message a technician from their profile to ask about designs, timing or prices.", action: <ButtonLink href="/explore">Explore technicians</ButtonLink> }} />
      )}
    </>
  );
}
