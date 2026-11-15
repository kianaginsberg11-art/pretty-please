import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { clsx } from "clsx";
import { Avatar } from "@/components/pro/avatar";
import { EmptyState } from "@/components/ui/states";
import { timeAgo } from "@/lib/format";
import type { ConversationRow } from "@/lib/messages";

export function InboxList({ rows, base, empty }: { rows: ConversationRow[]; base: string; empty: { title: string; body: string; action?: React.ReactNode } }) {
  if (!rows.length) return <EmptyState icon={MessageCircle} title={empty.title} body={empty.body} action={empty.action} />;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
      {rows.map((r) => (
        <li key={r.id}>
          <Link href={`${base}/${r.id}`} className="flex items-center gap-3 px-4 py-3.5 hover:bg-surface-muted md:px-5">
            <Avatar path={r.other_photo ?? r.other_avatar} name={r.other_name ?? "?"} size={48} />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-3">
                <span className={clsx("truncate", r.unread ? "font-semibold" : "font-medium")}>{r.other_name ?? "Pretty Please member"}</span>
                {r.last_message_at ? <span className="shrink-0 text-xs text-ink-muted">{timeAgo(r.last_message_at)}</span> : null}
              </span>
              <span className={clsx("block truncate text-sm", r.unread ? "text-ink" : "text-ink-muted")}>
                {r.last_body ? `${r.last_from_me ? "You: " : ""}${r.last_body}` : "No messages yet"}
              </span>
            </span>
            {r.unread ? (
              <span className="grid min-w-6 place-items-center rounded-full bg-blush-strong px-1.5 text-xs font-semibold text-white">
                {r.unread}
                <span className="sr-only"> unread</span>
              </span>
            ) : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}
