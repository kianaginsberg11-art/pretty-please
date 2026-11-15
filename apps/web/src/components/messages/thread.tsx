"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Flag, MoreHorizontal, Send } from "lucide-react";
import { clsx } from "clsx";
import { fetchMessages, sendMessage, setBlocked, type ThreadMessage } from "@/app/message-actions";
import { createClient } from "@/lib/supabase/client";

const TZ = "America/Los_Angeles";
const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: TZ });
const clockOf = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: TZ });

export function Thread({
  conversationId,
  me,
  otherName,
  otherUserId,
  initial,
  blockedByMe,
  blockedMe,
  path,
}: {
  conversationId: string;
  me: string;
  otherName: string;
  otherUserId: string;
  initial: ThreadMessage[];
  blockedByMe: boolean;
  blockedMe: boolean;
  path: string;
}) {
  const [messages, setMessages] = useState(initial);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlockedState] = useState(blockedByMe);
  const [menu, setMenu] = useState(false);
  const [pending, start] = useTransition();
  const end = useRef<HTMLDivElement>(null);
  const last = messages.at(-1)?.created_at ?? null;
  const lastRef = useRef(last);
  lastRef.current = last;

  const merge = useCallback((incoming: ThreadMessage[]) => {
    if (!incoming.length) return;
    setMessages((cur) => {
      const seen = new Set(cur.map((m) => m.id));
      return [...cur, ...incoming.filter((m) => !seen.has(m.id))].sort((a, b) => a.created_at.localeCompare(b.created_at));
    });
  }, []);

  // Live updates through Supabase Realtime, with a slow poll as a fallback.
  useEffect(() => {
    let channel: ReturnType<ReturnType<typeof createClient>["channel"]> | null = null;
    try {
      const supabase = createClient();
      channel = supabase
        .channel(`conversation:${conversationId}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${conversationId}` }, (payload) => {
          merge([payload.new as ThreadMessage]);
        })
        .subscribe();
    } catch {
      channel = null;
    }
    const poll = setInterval(() => {
      if (document.visibilityState === "visible") fetchMessages(conversationId, lastRef.current).then(merge);
    }, 8000);
    return () => {
      clearInterval(poll);
      channel?.unsubscribe();
    };
  }, [conversationId, merge]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  const send = () => {
    const body = draft.trim();
    if (!body) return;
    setError(null);
    start(async () => {
      const r = await sendMessage(conversationId, body);
      if (r.error) setError(r.error);
      if (r.message) {
        merge([r.message]);
        setDraft("");
      }
    });
  };

  const closed = blocked || blockedMe;
  let lastDay = "";
  return (
    <div className="flex min-h-[60dvh] flex-col">
      <div className="relative mb-3 flex justify-end">
        <button type="button" aria-expanded={menu} aria-label="Conversation options" onClick={() => setMenu((m) => !m)} className="grid size-11 place-items-center rounded-full hover:bg-surface-muted">
          <MoreHorizontal aria-hidden className="size-5" />
        </button>
        {menu ? (
          <div className="absolute top-12 right-0 z-20 flex w-56 flex-col rounded-card border border-line bg-surface p-1 shadow-lg">
            <button
              type="button"
              className="min-h-11 rounded-lg px-3 text-left text-sm hover:bg-surface-muted"
              onClick={() =>
                start(async () => {
                  const r = await setBlocked(otherUserId, !blocked, path);
                  if (!r.error) setBlockedState(!blocked);
                  setMenu(false);
                })
              }
            >
              {blocked ? `Unblock ${otherName}` : `Block ${otherName}`}
            </button>
            <Link href={`/report?type=conversation&id=${conversationId}`} className="flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm text-danger hover:bg-surface-muted">
              <Flag aria-hidden className="size-4" />
              Report conversation
            </Link>
          </div>
        ) : null}
      </div>

      <ol className="flex flex-1 flex-col gap-1.5" aria-label={`Messages with ${otherName}`} aria-live="polite">
        {messages.length === 0 ? <li className="py-10 text-center text-sm text-ink-muted">Say hi to {otherName}. Ask about designs, timing or prices.</li> : null}
        {messages.map((m) => {
          const mine = m.sender_id === me;
          const day = dayOf(m.created_at);
          const showDay = day !== lastDay;
          lastDay = day;
          return (
            <li key={m.id} className="flex flex-col">
              {showDay ? <span className="my-3 self-center text-xs font-medium text-ink-muted">{day}</span> : null}
              <div className={clsx("max-w-[80%] rounded-2xl px-3.5 py-2 text-[15px] leading-snug whitespace-pre-wrap break-words", mine ? "self-end rounded-br-md bg-blush-strong text-white" : "self-start rounded-bl-md border border-line bg-surface")}>
                <span className="sr-only">{mine ? "You" : otherName}: </span>
                {m.body}
              </div>
              <span className={clsx("mt-0.5 text-[11px] text-ink-muted", mine ? "self-end" : "self-start")}>{clockOf(m.created_at)}</span>
            </li>
          );
        })}
        <div ref={end} />
      </ol>

      <div className="sticky bottom-[calc(64px+env(safe-area-inset-bottom))] mt-4 border-t border-line bg-bg pt-3 pb-2 lg:bottom-0">
        {closed ? (
          <p className="rounded-card bg-surface-muted px-4 py-3 text-sm text-ink-muted">
            {blocked ? `You blocked ${otherName}. Unblock them to send messages.` : "Messaging isn't available in this conversation."}
          </p>
        ) : (
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <label htmlFor="message" className="sr-only">Message {otherName}</label>
            <textarea
              id="message"
              rows={1}
              value={draft}
              maxLength={4000}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send();
                }
              }}
              placeholder={`Message ${otherName}`}
              className="max-h-40 min-h-12 flex-1 resize-none rounded-2xl border border-line bg-surface px-4 py-3 text-[16px] focus:border-blush-strong focus:outline-none"
            />
            <button type="submit" disabled={pending || !draft.trim()} aria-label="Send" className="grid size-12 shrink-0 place-items-center rounded-full bg-blush-strong text-white disabled:opacity-40">
              <Send aria-hidden className="size-5" />
            </button>
          </form>
        )}
        {error ? <p role="alert" className="mt-2 text-sm text-danger">{error}</p> : null}
        <p className="mt-2 text-xs text-ink-muted">Keep payments and personal details for confirmed bookings. Never share passwords or card numbers.</p>
      </div>
    </div>
  );
}
