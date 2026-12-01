"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ArrowUp, ChevronRight, Users } from "lucide-react";
import { sendGroupMessage } from "@/app/message-actions";
import { Avatar } from "@/components/pro/avatar";
import type { Contact } from "@/lib/messages";

/** New message: pick one person, or message everyone you've booked with at once. */
export function Compose({
  side,
  contacts,
  inboxHref,
  newHref,
}: {
  side: "customer" | "technician";
  contacts: Contact[];
  inboxHref: string;
  /** Prefix that opens a one-to-one conversation; the contact id is appended. */
  newHref: string;
}) {
  const router = useRouter();
  const [to, setTo] = useState("");
  const [group, setGroup] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const term = to.trim().toLowerCase();
  const list = contacts.filter((c) => !term || c.name.toLowerCase().includes(term));
  const groupCount = contacts.filter((c) => c.booked).length;
  const groupName = side === "customer" ? "Everyone you've booked with" : "All your clients";

  const sendGroup = () => {
    setError(null);
    start(async () => {
      const r = await sendGroupMessage(side, draft);
      if (r.error) return setError(r.error);
      router.push(`${inboxHref}?sent=${r.sent ?? 0}${r.failed ? `&failed=${r.failed}` : ""}`);
    });
  };

  return (
    <div className="mx-auto flex max-w-2xl flex-col">
      <div className="mb-2 flex items-center justify-between">
        <Link href={inboxHref} className="inline-flex min-h-11 items-center text-[17px] text-blush-strong">Cancel</Link>
        <h1 className="text-[17px] font-semibold">New message</h1>
        <span className="w-14" />
      </div>

      {group ? (
        <>
          <div className="flex items-center gap-2 border-y border-line py-3 text-[16px]">
            <span className="text-ink-muted">To:</span>
            <span className="bg-blush-tint px-2 py-0.5 font-medium">{groupName}</span>
            <button type="button" onClick={() => setGroup(false)} className="ml-auto min-h-11 px-2 text-sm text-ink-muted hover:text-ink">Change</button>
          </div>
          <p className="mx-auto my-6 max-w-xs text-center text-[13px] text-ink-muted">
            {groupCount === 1 ? "1 person" : `${groupCount} people`} each get this as a private message. Their replies come back to you one by one.
          </p>
          <form
            className="flex items-end gap-2 rounded-[22px] border border-[#D9D9DE] bg-surface py-1 pr-1 pl-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (draft.trim()) sendGroup();
            }}
          >
            <label htmlFor="group-message" className="sr-only">Message to {groupName}</label>
            <textarea
              id="group-message"
              rows={2}
              value={draft}
              maxLength={4000}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Pretty Please Message"
              className="max-h-48 min-h-10 flex-1 resize-none bg-transparent py-2 text-[16px] focus:outline-none"
            />
            <button type="submit" disabled={pending || !draft.trim()} aria-label="Send to everyone" className="mb-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-blush-strong text-white disabled:bg-[#C9C9CE]">
              <ArrowUp aria-hidden className="size-4" strokeWidth={2.6} />
            </button>
          </form>
          {error ? <p role="alert" className="mt-2 text-sm text-danger">{error}</p> : null}
        </>
      ) : (
        <>
          <label className="flex items-center gap-2 border-y border-line py-3 text-[16px]">
            <span className="text-ink-muted">To:</span>
            <input
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder={side === "customer" ? "Search your technicians" : "Search your clients"}
              autoFocus
              className="min-w-0 flex-1 bg-transparent focus:outline-none"
            />
          </label>

          {!term && groupCount > 0 ? (
            <button type="button" onClick={() => setGroup(true)} className="flex items-center gap-3 border-b border-line py-3 text-left hover:bg-surface-muted/60">
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-blush-strong text-white">
                <Users aria-hidden className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{groupName}</span>
                <span className="block text-sm text-ink-muted">Send one message to {groupCount === 1 ? "1 person" : `${groupCount} people`}, privately</span>
              </span>
              <ChevronRight aria-hidden className="size-4 text-ink-muted" />
            </button>
          ) : null}

          <p className="mt-4 mb-1 text-[13px] font-semibold text-ink-muted">{term ? "Results" : side === "customer" ? "Your technicians" : "Your clients"}</p>
          {list.length ? (
            <ul>
              {list.map((c) => (
                <li key={c.id}>
                  <Link href={`${newHref}${c.id}`} className="flex items-center gap-3 border-b border-line py-2.5 hover:bg-surface-muted/60">
                    <Avatar path={c.photo} name={c.name} size={40} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{c.name}</span>
                      <span className="block truncate text-sm text-ink-muted">{c.sub}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-[15px] text-ink-muted">
              {term ? "No one by that name. Check the spelling." : side === "customer" ? "Book or save a technician and they'll show up here." : "Clients show up here once they've booked you."}
            </p>
          )}
          {side === "customer" ? (
            <p className="mt-6 text-sm text-ink-muted">
              Looking for someone else? <Link href="/explore" className="font-medium text-blush-strong underline-offset-4 hover:underline">Find them on Explore</Link> and tap Message on their profile.
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
