import { Bell, CalendarCheck, CalendarX, MessageCircle, Sparkles, Star } from "lucide-react";
import { clsx } from "clsx";
import { describeNotification } from "@pp/core";
import { markAllRead } from "@/app/notification-actions";
import { InlineSubmit } from "@/components/forms/fields";
import { EmptyState, PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { timeAgo } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

function iconFor(type: string) {
  if (type.startsWith("message.")) return MessageCircle;
  if (type.startsWith("review.") || type === "booking.review_invite") return Star;
  if (["booking.cancelled", "booking.declined", "booking.expired", "booking.no_show"].includes(type)) return CalendarX;
  if (type.startsWith("booking.")) return CalendarCheck;
  if (type.startsWith("application.") || type.startsWith("trial.")) return Sparkles;
  return Bell;
}

export async function NotificationList({ path }: { path: string }) {
  const viewer = await requireViewer(path);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notifications")
    .select("id, type, payload, read_at, created_at, updated_at")
    .eq("user_id", viewer.id)
    .order("updated_at", { ascending: false })
    .limit(60);
  const rows = data ?? [];
  const unread = rows.filter((r) => !r.read_at).length;
  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle
        title="Notifications"
        subtitle={unread ? `${unread} unread` : undefined}
        action={
          unread ? (
            <form action={markAllRead}>
              <InlineSubmit pendingLabel="…" className="text-blush-strong hover:bg-blush-tint/50">Mark all read</InlineSubmit>
            </form>
          ) : undefined
        }
      />
      {error ? (
        <p role="alert" className="text-sm text-danger">Couldn&apos;t load notifications. Refresh to try again.</p>
      ) : rows.length ? (
        <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
          {rows.map((n) => {
            const c = describeNotification({ type: n.type, payload: n.payload as Record<string, unknown> });
            const Icon = iconFor(n.type);
            return (
              <li key={n.id}>
                <a href={`/notifications/open/${n.id}`} className={clsx("flex gap-3 px-4 py-4 hover:bg-surface-muted md:px-5", !n.read_at && "bg-blush-tint/30")}>
                  <span className={clsx("grid size-10 shrink-0 place-items-center rounded-full", n.read_at ? "bg-surface-muted text-ink-muted" : "bg-blush-tint text-blush-strong")}>
                    <Icon aria-hidden className="size-5" strokeWidth={1.75} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={clsx("block", n.read_at ? "font-medium" : "font-semibold")}>
                      {c.title}
                      {!n.read_at ? <span className="sr-only"> (unread)</span> : null}
                    </span>
                    {c.body ? <span className="mt-0.5 block text-sm text-ink-muted">{c.body}</span> : null}
                    <span className="mt-1 block text-xs text-ink-muted">{timeAgo(n.updated_at ?? n.created_at)}</span>
                  </span>
                  {!n.read_at ? <span aria-hidden className="mt-2 size-2.5 shrink-0 rounded-full bg-blush-strong" /> : null}
                </a>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon={Bell} title="You're all caught up" body="Booking updates, messages and review invitations will show up here." />
      )}
    </div>
  );
}
