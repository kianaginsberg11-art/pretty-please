"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronRight, MessageCircle, Search, SquarePen } from "lucide-react";
import { clsx } from "clsx";
import { Avatar } from "@/components/pro/avatar";
import { EmptyState } from "@/components/ui/states";
import type { ConversationRow } from "@/lib/messages";

const TZ = "America/Los_Angeles";

/** iMessage-style stamp: time today, "Yesterday", weekday this week, else a short date. */
function stamp(iso: string): string {
  const d = new Date(iso);
  const day = (x: Date) => x.toLocaleDateString("en-CA", { timeZone: TZ });
  const now = new Date();
  if (day(d) === day(now)) return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: TZ });
  const y = new Date(now.getTime() - 864e5);
  if (day(d) === day(y)) return "Yesterday";
  if (now.getTime() - d.getTime() < 6 * 864e5) return d.toLocaleDateString("en-US", { weekday: "long", timeZone: TZ });
  return d.toLocaleDateString("en-US", { month: "numeric", day: "numeric", year: "2-digit", timeZone: TZ });
}

export function InboxList({
  rows,
  base,
  composeHref,
  empty,
}: {
  rows: ConversationRow[];
  base: string;
  composeHref: string;
  empty: { title: string; body: string; action?: React.ReactNode };
}) {
  const [q, setQ] = useState("");
  const term = q.trim().toLowerCase();
  const shown = term
    ? rows.filter((r) => (r.other_name ?? "").toLowerCase().includes(term) || (r.last_body ?? "").toLowerCase().includes(term))
    : rows;
  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-3 flex items-center justify-between">
        <h1 className="font-display text-[32px] font-semibold leading-tight tracking-[-0.02em]">Messages</h1>
        <Link href={composeHref} aria-label="New message" className="grid size-11 place-items-center text-blush-strong hover:bg-surface-muted">
          <SquarePen aria-hidden className="size-[22px]" strokeWidth={1.75} />
        </Link>
      </div>
      {rows.length ? (
        <label className="mb-2 flex h-10 items-center gap-2 rounded-[10px] bg-[#EEEEEF] px-3 text-ink-muted">
          <Search aria-hidden className="size-4" />
          <span className="sr-only">Search messages</span>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search"
            className="min-w-0 flex-1 bg-transparent text-[16px] text-ink placeholder:text-ink-muted focus:outline-none"
          />
        </label>
      ) : null}
      {!rows.length ? (
        <EmptyState icon={MessageCircle} title={empty.title} body={empty.body} action={empty.action} />
      ) : !shown.length ? (
        <p className="py-10 text-center text-ink-muted">No conversations match &ldquo;{q.trim()}&rdquo;.</p>
      ) : (
        <ul>
          {shown.map((r) => (
            <li key={r.id}>
              <Link href={`${base}/${r.id}`} className="group flex items-center gap-2 py-2.5 pr-1 hover:bg-surface-muted/60">
                <span aria-hidden className={clsx("size-2.5 shrink-0 rounded-full", r.unread ? "bg-blush-strong" : "bg-transparent")} />
                <Avatar path={r.other_photo ?? r.other_avatar} name={r.other_name ?? "?"} size={48} />
                <span className="ml-1 min-w-0 flex-1 border-b border-line pb-2.5 group-last:border-b-0">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className={clsx("truncate", r.unread ? "font-bold" : "font-semibold")}>{r.other_name ?? "Pretty Please member"}</span>
                    {r.last_message_at ? (
                      <span className="flex shrink-0 items-center gap-0.5 text-sm text-ink-muted">
                        {stamp(r.last_message_at)}
                        <ChevronRight aria-hidden className="size-4" />
                      </span>
                    ) : null}
                  </span>
                  <span className={clsx("line-clamp-2 text-[15px] leading-snug", r.unread ? "text-ink" : "text-ink-muted")}>
                    {r.last_body ? `${r.last_from_me ? "You: " : ""}${r.last_body}` : "No messages yet"}
                  </span>
                  {r.unread ? <span className="sr-only">, {r.unread} unread</span> : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-6 text-center text-xs text-ink-muted">Messages stay in Pretty Please. Never share passwords or card numbers.</p>
    </div>
  );
}
