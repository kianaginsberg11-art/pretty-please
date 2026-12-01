import { InboxList } from "@/components/messages/inbox-list";
import { requireViewer } from "@/lib/auth";
import { getInbox } from "@/lib/messages";

export const metadata = { title: "Inbox" };

export default async function ProInboxPage({ searchParams }: { searchParams: Promise<{ sent?: string; failed?: string }> }) {
  await requireViewer("/pro/inbox");
  const { rows, error } = await getInbox("technician");
  const sp = await searchParams;
  const sent = Number(sp.sent ?? 0);
  const failed = Number(sp.failed ?? 0);
  return (
    <>
      {sent > 0 ? (
        <p role="status" className="mx-auto mb-4 max-w-2xl bg-[#e6f0ea] px-4 py-3 text-sm text-[#2f6146]">
          Sent privately to {sent === 1 ? "1 person" : `${sent} people`}.{failed > 0 ? ` ${failed} couldn't get it (they may have blocked messages).` : ""}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-danger">Couldn&apos;t load your messages. Refresh to try again.</p>
      ) : (
        <InboxList rows={rows} base="/pro/inbox" composeHref="/pro/inbox/compose" empty={{ title: "No client messages yet", body: "Questions from clients and messages about bookings will appear here." }} />
      )}
    </>
  );
}
