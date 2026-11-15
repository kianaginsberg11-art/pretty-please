import { formatCents } from "@pp/core";
import { RangeFilter } from "@/components/admin/range-filter";
import { parseRange } from "@/lib/admin-range";
import { DailyBars } from "@/components/admin/daily-bars";
import { PageTitle } from "@/components/ui/states";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Analytics" };

type K = Record<string, number | string | null>;

const pct = (a: number, b: number) => (b && a <= b ? `${Math.round((a / b) * 100)}%` : "—");

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string; college?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { today, custom, days, fromIso, toIso } = parseRange(sp);
  const { data: colleges } = await supabase.from("colleges").select("id, name, short_name").order("name");
  const college = colleges?.find((c) => c.id === sp.college)?.id ?? null;
  const args = { p_from: fromIso, p_to: toIso, p_college: college };
  const [{ data: kpis, error }, { data: series }] = await Promise.all([supabase.rpc("admin_kpis", args), supabase.rpc("admin_daily_series", args)]);
  const k = (kpis ?? {}) as K;
  const n = (key: string) => Number(k[key] ?? 0);
  const s = (series ?? []) as { day: string; requests: number; completed: number; searches: number }[];

  const groups: { title: string; items: { label: string; value: string; note?: string }[] }[] = [
    {
      title: "People",
      items: [
        { label: "New clients", value: String(n("new_clients")) },
        { label: "New technician sign-ups", value: String(n("new_technicians")) },
        { label: "Technicians approved", value: String(n("approved_technicians")) },
        { label: "Technicians live now", value: String(n("live_technicians")), note: "Not limited to the dates" },
        { label: "Published services", value: String(n("published_services")), note: "Right now" },
      ],
    },
    {
      title: "Discovery",
      items: [
        { label: "Searches", value: String(n("searches")) },
        { label: "Profile views", value: String(n("profile_views")) },
        { label: "Started booking", value: String(n("booking_starts")), note: `${pct(n("booking_starts"), n("profile_views"))} of profile views` },
        { label: "Saved technicians", value: String(n("favorites")) },
      ],
    },
    {
      title: "Bookings",
      items: [
        { label: "Requests", value: String(n("requests")), note: `${pct(n("requests"), n("booking_starts"))} of started` },
        { label: "Accepted", value: String(n("accepted")), note: `${pct(n("accepted"), n("requests"))} of requests` },
        { label: "Confirmed", value: String(n("confirmed")), note: `${pct(n("confirmed"), n("requests"))} of requests${n("unpaid_expired") ? ` · ${n("unpaid_expired")} not paid in time` : ""}` },
        { label: "Declined or expired", value: String(n("declined") + n("expired")), note: `${n("expired")} expired` },
        { label: "Median time to answer", value: k.median_response_minutes == null ? "—" : n("median_response_minutes") < 120 ? `${n("median_response_minutes")} min` : `${(n("median_response_minutes") / 60).toFixed(1)} h` },
        { label: "Completed", value: String(n("completed")), note: `${formatCents(n("completed_value_cents"))} booking value` },
        { label: "Gross booking volume", value: formatCents(n("gross_booking_volume_cents")), note: "Confirmed and completed bookings" },
        { label: "Repeat client bookings", value: String(n("repeat_customer_bookings")), note: `${pct(n("repeat_customer_bookings"), n("requests"))} of requests` },
        { label: "Cancelled", value: String(n("cancelled")) },
        { label: "Cancelled after confirming", value: String(n("cancelled_after_confirm")), note: `${n("late_cancellations")} late · ${pct(n("cancelled_after_confirm"), n("confirmed"))} of confirmed` },
        { label: "No-shows", value: String(n("no_shows")) },
      ],
    },
    {
      title: "Subscriptions",
      items: [
        { label: "Paying or subscribed", value: String(n("paid_subscriptions")), note: `${pct(n("paid_subscriptions"), n("subscription_technicians"))} of technicians with a plan · right now` },
      ],
    },
    {
      title: "Trust",
      items: [
        { label: "Reviews", value: String(n("reviews")), note: k.avg_rating ? `${Number(k.avg_rating).toFixed(2)}★ average` : "No reviews yet" },
        { label: "Messages sent", value: String(n("messages")) },
        { label: "Open reports", value: String(n("open_reports")), note: "Right now" },
      ],
    },
  ];

  return (
    <>
      <PageTitle title="Analytics" subtitle="Demo accounts and test data are left out. Times are Pacific." />
      <RangeFilter action="/admin/analytics" today={today} custom={custom} days={days} from={sp.from} to={sp.to} college={college} colleges={colleges ?? []} />
      {error ? (
        <p role="alert" className="text-sm text-danger">Couldn&apos;t load analytics.</p>
      ) : (
        <div className="flex flex-col gap-8">
          {groups.map((g) => (
            <section key={g.title} aria-labelledby={`g-${g.title}`}>
              <h2 id={`g-${g.title}`} className="mb-3 text-sm font-semibold text-ink-muted">{g.title}</h2>
              <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {g.items.map((i) => (
                  <div key={i.label} className="rounded-card border border-line bg-surface p-4">
                    <dt className="text-sm text-ink-muted">{i.label}</dt>
                    <dd className="mt-1 font-display text-3xl font-semibold tabular-nums">{i.value}</dd>
                    {i.note ? <dd className="text-xs text-ink-muted">{i.note}</dd> : null}
                  </div>
                ))}
              </dl>
            </section>
          ))}
          <section aria-label="By day" className="grid gap-4 lg:grid-cols-3">
            <DailyBars title="Booking requests" unit="requests" rows={s.map((r) => ({ day: r.day, value: Number(r.requests) }))} />
            <DailyBars title="Completed appointments" unit="completed" rows={s.map((r) => ({ day: r.day, value: Number(r.completed) }))} />
            <DailyBars title="Searches" unit="searches" rows={s.map((r) => ({ day: r.day, value: Number(r.searches) }))} />
          </section>
        </div>
      )}
    </>
  );
}
