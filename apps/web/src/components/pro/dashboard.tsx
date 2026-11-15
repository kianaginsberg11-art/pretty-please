import Link from "next/link";
import { CalendarClock, ChevronRight, Clock, MessageCircle, Repeat2, Star } from "lucide-react";
import { formatCents, localDate, zonedTime, type ServiceSnapshot } from "@pp/core";
import { StatusBanner } from "@/components/pro/status-banner";
import { EmptyState, PageTitle } from "@/components/ui/states";
import { formatClock, formatDay, formatDateTime } from "@/lib/format";
import type { MyTechnician } from "@/lib/pro";
import { createClient } from "@/lib/supabase/server";

type Row = { id: string; status: string; starts_at: string; ends_at: string; expires_at: string | null; proposed_starts_at: string | null; proposed_by: string | null; total_cents: number; service_snapshot: ServiceSnapshot; users: { first_name: string; last_name: string } | null };

const FIELDS = "id, status, starts_at, ends_at, expires_at, proposed_starts_at, proposed_by, total_cents, service_snapshot, users!bookings_customer_id_fkey(first_name, last_name)";

export async function ApprovedDashboard({ firstName, tech }: { firstName: string; tech: MyTechnician }) {
  const supabase = await createClient();
  const now = new Date();
  const tz = tech.timezone;
  const monthStart = new Date(zonedTime(`${localDate(now.getTime(), tz).slice(0, 7)}-01`, "00:00", tz)).toISOString();
  const weekEnd = new Date(now.getTime() + 7 * 86_400_000).toISOString();
  const [{ data: pending }, { data: upcoming }, { data: toMark }, { data: completed }, { data: stats }, { data: unread }, { data: sub }, { data: { user } }, { data: awaiting }, { data: monthEarnings }] = await Promise.all([
    supabase.from("bookings").select(FIELDS).eq("technician_id", tech.id).eq("status", "pending").gt("expires_at", now.toISOString()).order("expires_at"),
    supabase.from("bookings").select(FIELDS).eq("technician_id", tech.id).eq("status", "confirmed").gt("starts_at", now.toISOString()).order("starts_at").limit(20),
    supabase.from("bookings").select(FIELDS).eq("technician_id", tech.id).eq("status", "confirmed").lt("starts_at", now.toISOString()).order("starts_at"),
    supabase.from("bookings").select("total_cents").eq("technician_id", tech.id).eq("status", "completed").gte("starts_at", monthStart),
    supabase.from("technician_stats").select("review_count, avg_rating").eq("technician_id", tech.id).maybeSingle(),
    supabase.rpc("my_unread_messages", { p_side: "technician" }),
    supabase.from("subscriptions").select("status, trial_ends_at, stripe_subscription_id").eq("technician_id", tech.id).maybeSingle(),
    supabase.auth.getUser(),
    supabase.from("bookings").select(FIELDS).eq("technician_id", tech.id).eq("status", "accepted_awaiting_payment").order("expires_at"),
    supabase.rpc("my_earnings", { p_from: monthStart, p_to: new Date(now.getTime() + 60_000).toISOString() }),
  ]);
  const p = (pending ?? []) as unknown as Row[];
  const up = (upcoming ?? []) as unknown as Row[];
  const mark = (toMark ?? []) as unknown as Row[];
  const proposals = up.filter((b) => b.proposed_starts_at && b.proposed_by !== user?.id);
  const thisWeek = up.filter((b) => b.starts_at < weekEnd).length;
  const earned = (completed ?? []).reduce((n, b) => n + b.total_cents, 0);
  const reviews = Number(stats?.review_count ?? 0);
  const name = (b: Row) => (b.users ? `${b.users.first_name} ${b.users.last_name.slice(0, 1)}.` : "Client");
  const unreadCount = Number(unread ?? 0);
  const trialDaysLeft = sub?.status === "trialing" && sub.trial_ends_at ? Math.ceil((Date.parse(sub.trial_ends_at) - now.getTime()) / 86_400_000) : null;
  const unpaid = (awaiting ?? []) as unknown as Row[];
  const cardNet = Number((monthEarnings as { net_cents?: number } | null)?.net_cents ?? 0);

  const tiles = [
    { label: "Requests waiting", value: String(p.length), href: "/pro/bookings" },
    { label: "Appointments this week", value: String(thisWeek), href: "/pro/calendar" },
    cardNet > 0
      ? { label: "Card earnings this month", value: formatCents(cardNet), href: "/pro/earnings", note: earned ? `${formatCents(earned)} in completed bookings` : "After card fees" }
      : { label: "Completed this month", value: formatCents(earned), href: "/pro/bookings?tab=past", note: tech.cardPayments ? "Booking value" : "Paid to you directly" },
    { label: "Rating", value: reviews ? `${Number(stats!.avg_rating).toFixed(1)}★` : "New", href: `/t/${tech.slug}`, note: reviews ? `${reviews} ${reviews === 1 ? "review" : "reviews"}` : "No reviews yet" },
  ];
  const attention: { key: string; icon: typeof Clock; title: string; body: string; href: string; urgent?: boolean }[] = [
    ...p.map((b) => ({
      key: `p${b.id}`,
      icon: CalendarClock,
      title: `${name(b)} requested ${b.service_snapshot.title}`,
      body: `${formatDay(b.starts_at, tz)}, ${formatClock(b.starts_at, tz)} · ${formatCents(b.total_cents)} · answer by ${formatDateTime(b.expires_at)}`,
      href: `/pro/bookings/${b.id}`,
      urgent: Boolean(b.expires_at && Date.parse(b.expires_at) - now.getTime() < 3 * 3_600_000),
    })),
    ...unpaid.map((b) => ({ key: `u${b.id}`, icon: CalendarClock, title: `Waiting for ${name(b)} to pay`, body: `${b.service_snapshot.title} · ${formatDay(b.starts_at, tz)}. The time opens up again if they haven't paid by ${formatDateTime(b.expires_at)}.`, href: `/pro/bookings/${b.id}` })),
    ...proposals.map((b) => ({ key: `r${b.id}`, icon: Repeat2, title: `${name(b)} suggested a new time`, body: `${b.service_snapshot.title}: move to ${formatDay(b.proposed_starts_at!, tz)}, ${formatClock(b.proposed_starts_at!, tz)}?`, href: `/pro/bookings/${b.id}` })),
    ...mark.map((b) => ({ key: `m${b.id}`, icon: Clock, title: `How did ${name(b)}'s appointment go?`, body: `${b.service_snapshot.title} · ${formatDay(b.starts_at, tz)}. Mark it completed or a no-show.`, href: `/pro/bookings/${b.id}` })),
    ...(unreadCount ? [{ key: "msg", icon: MessageCircle, title: `${unreadCount} unread ${unreadCount === 1 ? "message" : "messages"}`, body: "Clients are waiting to hear back.", href: "/pro/inbox" }] : []),
  ];

  return (
    <div className="flex flex-col gap-8">
      <div>
        <PageTitle title={`Hi, ${firstName}`} subtitle={tech.displayName} />
        <StatusBanner status={tech.status} reason={tech.statusReason} slug={tech.slug} />
        {trialDaysLeft !== null && trialDaysLeft <= 7 ? (
          <p className="mt-3 rounded-card border border-line bg-surface px-4 py-3 text-sm">
            Your free trial ends in {trialDaysLeft} {trialDaysLeft === 1 ? "day" : "days"}.{" "}
            {sub?.stripe_subscription_id ? "Your subscription starts then." : "Add a card to keep your plan going."}{" "}
            <Link href="/pro/subscription" className="font-medium text-blush-strong underline-offset-4 hover:underline">Manage subscription</Link>
          </p>
        ) : sub && ["grace", "past_due"].includes(sub.status) ? (
          <p className="mt-3 rounded-card border border-warning/40 bg-[#FBF0DC] px-4 py-3 text-sm text-[#7A4F12]">
            Your subscription payment didn&apos;t go through. <Link href="/pro/subscription" className="font-medium underline underline-offset-4">Update your card</Link>
          </p>
        ) : null}
      </div>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <Link key={t.label} href={t.href} className="rounded-card border border-line bg-surface p-4 hover:bg-surface-muted">
            <dt className="text-sm text-ink-muted">{t.label}</dt>
            <dd className="mt-1 font-display text-3xl font-semibold tabular-nums">{t.value}</dd>
            {t.note ? <dd className="text-xs text-ink-muted">{t.note}</dd> : null}
          </Link>
        ))}
      </dl>
      <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
        <section aria-labelledby="attention-title">
          <h2 id="attention-title" className="mb-3 text-lg font-semibold">Needs your attention</h2>
          {attention.length ? (
            <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
              {attention.map((a) => (
                <li key={a.key}>
                  <Link href={a.href} className="flex items-center gap-3 px-4 py-4 hover:bg-surface-muted md:px-5">
                    <span className={`grid size-10 shrink-0 place-items-center rounded-full ${a.urgent ? "bg-[#FBF0DC] text-[#7A4F12]" : "bg-blush-tint text-blush-strong"}`}>
                      <a.icon aria-hidden className="size-5" strokeWidth={1.75} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{a.title}</span>
                      <span className="block text-sm text-ink-muted">{a.body}</span>
                    </span>
                    <ChevronRight aria-hidden className="size-5 shrink-0 text-ink-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={Star} title="Nothing waiting" body="New booking requests, messages and appointments to wrap up will collect here." />
          )}
        </section>
        <section aria-labelledby="next-title">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 id="next-title" className="text-lg font-semibold">Coming up</h2>
            <Link href="/pro/calendar" className="py-2 text-sm font-medium text-blush-strong underline-offset-4 hover:underline">Calendar</Link>
          </div>
          {up.length ? (
            <ul className="flex flex-col gap-2">
              {up.slice(0, 4).map((b) => (
                <li key={b.id}>
                  <Link href={`/pro/bookings/${b.id}`} className="flex items-center gap-3 rounded-card border border-line bg-surface p-3 hover:bg-surface-muted">
                    <span className="w-24 shrink-0 text-sm font-medium">{formatDay(b.starts_at, tz)}<span className="block text-xs font-normal text-ink-muted">{formatClock(b.starts_at, tz)}</span></span>
                    <span className="min-w-0 flex-1"><span className="block truncate font-medium">{b.service_snapshot.title}</span><span className="block truncate text-sm text-ink-muted">{name(b)}</span></span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-card border border-dashed border-line p-4 text-sm text-ink-muted">No confirmed appointments yet. Share your profile link to get your first booking.</p>
          )}
          <p className="mt-4 text-sm">
            <Link href="/pro/bookings" className="font-medium text-blush-strong underline-offset-4 hover:underline">All bookings</Link>
            {" · "}
            <Link href={`/t/${tech.slug}`} className="font-medium text-blush-strong underline-offset-4 hover:underline">View your profile</Link>
          </p>
        </section>
      </div>
    </div>
  );
}
