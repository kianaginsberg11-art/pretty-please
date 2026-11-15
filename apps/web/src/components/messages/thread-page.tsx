import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/pro/avatar";
import { BackLink } from "@/components/pro/back-link";
import { Thread } from "@/components/messages/thread";
import { requireViewer } from "@/lib/auth";
import { getThread, type InboxSide } from "@/lib/messages";

export async function ThreadPage({ id, side }: { id: string; side: InboxSide }) {
  const base = side === "customer" ? "/inbox" : "/pro/inbox";
  const viewer = await requireViewer(`${base}/${id}`);
  const t = await getThread(id, side);
  if (!t) notFound();
  const name = t.conv.other_name ?? "Pretty Please member";
  const bookingHref = t.conv.booking_id ? `${side === "customer" ? "/bookings" : "/pro/bookings"}/${t.conv.booking_id}` : null;
  return (
    <div className="mx-auto max-w-2xl">
      <BackLink href={base}>Inbox</BackLink>
      <header className="flex items-center gap-3 border-b border-line pb-3">
        <Avatar path={t.conv.other_photo ?? t.conv.other_avatar} name={name} size={44} />
        <div className="min-w-0">
          <h1 className="truncate text-lg font-semibold">{name}</h1>
          <p className="flex gap-3 text-sm">
            {t.conv.other_slug ? <Link href={`/t/${t.conv.other_slug}`} className="text-blush-strong underline-offset-4 hover:underline">View profile</Link> : null}
            {bookingHref ? <Link href={bookingHref} className="text-blush-strong underline-offset-4 hover:underline">View booking</Link> : null}
          </p>
        </div>
      </header>
      <Thread
        conversationId={id}
        me={viewer.id}
        otherName={name.split(" ")[0] ?? name}
        otherUserId={t.conv.other_user_id}
        initial={t.messages}
        blockedByMe={t.conv.blocked_by_me}
        blockedMe={t.conv.blocked_me}
        path={`${base}/${id}`}
      />
    </div>
  );
}
