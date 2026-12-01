import Link from "next/link";
import { CalendarOff, CalendarRange, ChevronLeft, ChevronRight, Clock } from "lucide-react";
import { clsx } from "clsx";
import { formatTime, localDate, WEEKDAYS, zonedTime, type BookingStatus } from "@pp/core";
import { StatusPill } from "@/components/ui/badges";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { formatClock, formatDay, formatRange } from "@/lib/format";
import { getMyTechnician } from "@/lib/pro";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Calendar" };

type View = "day" | "week" | "month";
const SHOWN: BookingStatus[] = ["pending", "accepted_awaiting_payment", "confirmed", "cancellation_requested", "completed", "no_show", "disputed"];

function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
function weekday(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}
function monthLabel(date: string) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}
function shortLabel(date: string) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

interface Item {
  id: string;
  kind: "booking" | "off" | "extra";
  starts_at: string;
  ends_at: string;
  title: string;
  sub?: string;
  status?: BookingStatus;
}

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ view?: string; date?: string }> }) {
  const viewer = await requireViewer("/pro/calendar");
  const tech = (await getMyTechnician(viewer.id))!;
  const tz = tech.timezone;
  const sp = await searchParams;
  const view: View = sp.view === "day" || sp.view === "month" ? sp.view : "week";
  const today = localDate(Date.now(), tz);
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : today;

  let first: string;
  let days: number;
  if (view === "day") {
    first = anchor;
    days = 1;
  } else if (view === "week") {
    first = addDays(anchor, -((weekday(anchor) + 6) % 7));
    days = 7;
  } else {
    const monthStart = `${anchor.slice(0, 7)}-01`;
    first = addDays(monthStart, -((weekday(monthStart) + 6) % 7));
    const nextMonth = new Date(`${monthStart}T12:00:00Z`);
    nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
    const lastOfMonth = addDays(nextMonth.toISOString().slice(0, 10), -1);
    const end = addDays(lastOfMonth, 6 - ((weekday(lastOfMonth) + 6) % 7));
    days = Math.round((Date.parse(end) - Date.parse(first)) / 86_400_000) + 1;
  }
  const dates = Array.from({ length: days }, (_, i) => addDays(first, i));
  const fromIso = new Date(zonedTime(first, "00:00", tz)).toISOString();
  const toIso = new Date(zonedTime(addDays(first, days), "00:00", tz)).toISOString();

  const supabase = await createClient();
  const [{ data: bookings }, { data: exceptions }, { data: rules }, { data: upcoming }, { count: pending }] = await Promise.all([
    supabase
      .from("bookings")
      .select("id, status, starts_at, ends_at, service_snapshot, users!bookings_customer_id_fkey(first_name, last_name)")
      .eq("technician_id", tech.id)
      .in("status", SHOWN)
      .lt("starts_at", toIso)
      .gt("ends_at", fromIso)
      .order("starts_at"),
    supabase.from("availability_exceptions").select("id, kind, starts_at, ends_at, note").eq("technician_id", tech.id).lt("starts_at", toIso).gt("ends_at", fromIso),
    supabase.from("availability_rules").select("weekday, start_time, end_time").eq("technician_id", tech.id).order("weekday").order("start_time"),
    supabase
      .from("bookings")
      .select("id, status, starts_at, ends_at, service_snapshot, users!bookings_customer_id_fkey(first_name, last_name)")
      .eq("technician_id", tech.id)
      .in("status", ["confirmed", "pending"])
      .gt("starts_at", new Date().toISOString())
      .order("starts_at")
      .limit(5),
    supabase.from("bookings").select("id", { count: "exact", head: true }).eq("technician_id", tech.id).eq("status", "pending"),
  ]);

  const toItem = (b: NonNullable<typeof bookings>[number]): Item => {
    const u = b.users as unknown as { first_name: string; last_name: string } | null;
    return {
      id: b.id,
      kind: "booking",
      starts_at: b.starts_at,
      ends_at: b.ends_at,
      title: (b.service_snapshot as { title?: string })?.title ?? "Appointment",
      sub: u ? `${u.first_name} ${u.last_name.slice(0, 1)}.` : undefined,
      status: b.status as BookingStatus,
    };
  };
  const items: Item[] = [
    ...(bookings ?? []).map(toItem),
    ...(exceptions ?? []).map((e): Item => ({ id: e.id, kind: e.kind === "blocked" ? "off" : "extra", starts_at: e.starts_at, ends_at: e.ends_at, title: e.kind === "blocked" ? "Time off" : "Extra hours", sub: e.note ?? undefined })),
  ];
  const onDay = (date: string) =>
    items
      .filter((it) => localDate(Date.parse(it.starts_at), tz) <= date && localDate(Date.parse(it.ends_at) - 1, tz) >= date)
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at));

  const step = view === "day" ? 1 : view === "week" ? 7 : 0;
  const prev = view === "month" ? (() => { const d = new Date(`${anchor.slice(0, 7)}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 10); })() : addDays(anchor, -step);
  const next = view === "month" ? (() => { const d = new Date(`${anchor.slice(0, 7)}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 10); })() : addDays(anchor, step);
  const href = (v: View, d: string) => `/pro/calendar?view=${v}&date=${d}`;
  const title = view === "day" ? shortLabel(anchor) : view === "week" ? `${shortLabel(dates[0]!)} – ${shortLabel(dates[6]!)}` : monthLabel(anchor);
  const byDay = [1, 2, 3, 4, 5, 6, 0].map((d) => ({
    day: d,
    blocks: (rules ?? []).filter((r) => r.weekday === d).map((r) => `${formatTime(r.start_time.slice(0, 5))}–${formatTime(r.end_time.slice(0, 5))}`),
  }));

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_300px]">
      <section aria-labelledby="cal-title" className="min-w-0">
        <PageTitle title="Calendar" />
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Calendar view" className="inline-flex rounded-none border border-line bg-surface p-1">
            {(["day", "week", "month"] as const).map((v) => (
              <Link key={v} href={href(v, anchor)} aria-current={v === view ? "page" : undefined} className={clsx("min-h-9 content-center rounded-none px-4 text-sm font-medium capitalize", v === view ? "bg-ink text-bg" : "text-ink-muted hover:text-ink")}>
                {v}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-1">
            <Link href={href(view, prev)} aria-label={`Previous ${view}`} className="grid size-11 place-items-center rounded-full hover:bg-surface-muted"><ChevronLeft aria-hidden className="size-5" /></Link>
            <h2 id="cal-title" className="min-w-0 px-1 text-center font-semibold">{title}</h2>
            <Link href={href(view, next)} aria-label={`Next ${view}`} className="grid size-11 place-items-center rounded-full hover:bg-surface-muted"><ChevronRight aria-hidden className="size-5" /></Link>
            {anchor !== today ? <Link href={href(view, today)} className="ml-1 min-h-9 content-center rounded-none border border-line px-3 text-sm font-medium">Today</Link> : null}
          </div>
        </div>

        {view === "month" ? (
          <div className="overflow-hidden rounded-card border border-line bg-surface">
            <div className="grid grid-cols-7 border-b border-line text-center text-xs font-medium text-ink-muted">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="py-2">{d}</div>)}
            </div>
            <ol className="grid grid-cols-7">
              {dates.map((d) => {
                const list = onDay(d);
                const appts = list.filter((i) => i.kind === "booking");
                const inMonth = d.slice(0, 7) === anchor.slice(0, 7);
                return (
                  <li key={d} className="min-h-20 border-b border-r border-line [&:nth-child(7n)]:border-r-0">
                    <Link href={href("day", d)} className={clsx("flex h-full flex-col gap-1 p-1.5 hover:bg-surface-muted sm:p-2", !inMonth && "bg-bg/60 text-ink-muted")}>
                      <span className={clsx("grid size-7 place-items-center rounded-full text-sm", d === today && "bg-blush-strong font-semibold text-white")}>{Number(d.slice(8))}</span>
                      {appts.length ? <span aria-hidden className="truncate rounded bg-blush-tint px-1 text-[11px] font-medium text-ink">{appts.length}<span className="hidden sm:inline"> {appts.length === 1 ? "booking" : "bookings"}</span></span> : null}
                      {list.some((i) => i.kind === "off") ? <span className="truncate text-[11px] text-ink-muted">Off</span> : null}
                      <span className="sr-only">{appts.length ? `${appts.length} ${appts.length === 1 ? "booking" : "bookings"}` : "No bookings"}</span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          </div>
        ) : (
          <ol className="flex flex-col gap-4">
            {dates.map((d) => {
              const list = onDay(d);
              return (
                <li key={d}>
                  <h3 className={clsx("mb-2 text-sm font-semibold", d === today ? "text-blush-strong" : "text-ink-muted")}>
                    {d === today ? "Today · " : ""}{shortLabel(d)}
                  </h3>
                  {list.length ? (
                    <ul className="flex flex-col gap-2">
                      {list.map((it) =>
                        it.kind === "booking" ? (
                          <li key={it.id}>
                            <Link href={`/pro/bookings/${it.id}`} className="flex items-center gap-3 rounded-card border border-line bg-surface p-3 hover:bg-surface-muted">
                              <span className="w-20 shrink-0 text-sm font-medium tabular-nums">{formatClock(it.starts_at, tz)}<span className="block text-xs font-normal text-ink-muted">{formatClock(it.ends_at, tz)}</span></span>
                              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{it.title}</span><span className="block truncate text-sm text-ink-muted">{it.sub}</span></span>
                              <StatusPill status={it.status!} />
                            </Link>
                          </li>
                        ) : (
                          <li key={it.id} className={clsx("flex items-center gap-3 rounded-card border border-dashed p-3 text-sm", it.kind === "off" ? "border-line bg-bg text-ink-muted" : "border-success/40 text-ink")}>
                            {it.kind === "off" ? <CalendarOff aria-hidden className="size-4" /> : <Clock aria-hidden className="size-4 text-success" />}
                            <span>{it.title} · {formatRange(it.starts_at, it.ends_at, tz)}{it.sub ? ` · ${it.sub}` : ""}</span>
                          </li>
                        ),
                      )}
                    </ul>
                  ) : (
                    <p className="rounded-card border border-dashed border-line px-3 py-3 text-sm text-ink-muted">Nothing booked</p>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <aside className="flex flex-col gap-4 lg:pt-[68px]">
        {pending ? (
          <Link href="/pro" className="rounded-card border border-blush bg-blush-tint/40 p-4 font-medium hover:bg-blush-tint">
            {pending} booking {pending === 1 ? "request" : "requests"} waiting →
          </Link>
        ) : null}
        <section aria-labelledby="next-title" className="rounded-card border border-line bg-surface p-4">
          <h2 id="next-title" className="mb-2 font-semibold">Next up</h2>
          {upcoming?.length ? (
            <ul className="flex flex-col gap-2 text-sm">
              {upcoming.map((b) => {
                const it = toItem(b);
                return (
                  <li key={b.id}>
                    <Link href={`/pro/bookings/${b.id}`} className="block rounded-lg p-1 hover:bg-surface-muted">
                      <span className="block font-medium">{formatDay(b.starts_at, tz)}, {formatClock(b.starts_at, tz)}</span>
                      <span className="block text-ink-muted">{it.title}{it.sub ? ` · ${it.sub}` : ""}{b.status === "pending" ? " · Request" : ""}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-ink-muted">No upcoming appointments.</p>
          )}
        </section>
        <section aria-labelledby="hours-title" className="rounded-card border border-line bg-surface p-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 id="hours-title" className="font-semibold">Weekly hours</h2>
            <Link href="/pro/calendar/hours" className="py-2 text-sm font-medium text-blush-strong underline-offset-4 hover:underline">Edit</Link>
          </div>
          {rules?.length ? (
            <dl className="grid grid-cols-[5.5rem_1fr] gap-x-3 gap-y-1 text-sm">
              {byDay.map(({ day, blocks }) => (
                <div key={day} className="contents">
                  <dt className="font-medium">{WEEKDAYS[day]!.slice(0, 3)}</dt>
                  <dd className={blocks.length ? "text-ink" : "text-ink-muted"}>{blocks.length ? blocks.join(", ") : "Off"}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <EmptyState icon={CalendarRange} title="Set your weekly hours" body="Clients can only request times inside your hours." action={<ButtonLink href="/pro/calendar/hours">Set hours</ButtonLink>} className="border-none p-2" />
          )}
          <Link href="/pro/calendar/time-off" className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-blush-strong underline-offset-4 hover:underline">
            Time off and extra hours
          </Link>
        </section>
      </aside>
    </div>
  );
}
