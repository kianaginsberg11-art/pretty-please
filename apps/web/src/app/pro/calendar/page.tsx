import Link from "next/link";
import { CalendarRange } from "lucide-react";
import { formatTime, WEEKDAYS } from "@pp/core";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { getMyTechnician } from "@/lib/pro";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Calendar" };

export default async function CalendarPage() {
  const viewer = await requireViewer("/pro/calendar");
  const tech = (await getMyTechnician(viewer.id))!;
  const supabase = await createClient();
  const { data: rules } = await supabase
    .from("availability_rules")
    .select("weekday, start_time, end_time")
    .eq("technician_id", tech.id)
    .order("weekday")
    .order("start_time");
  const byDay = [1, 2, 3, 4, 5, 6, 0].map((d) => ({
    day: d,
    blocks: (rules ?? []).filter((r) => r.weekday === d).map((r) => `${formatTime(r.start_time.slice(0, 5))}–${formatTime(r.end_time.slice(0, 5))}`),
  }));
  return (
    <div className="flex flex-col gap-8">
      <PageTitle title="Calendar" subtitle="Your appointments will show here by day, week and month." />
      <section aria-labelledby="hours-title" className="rounded-card border border-line bg-surface p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="hours-title" className="text-lg font-semibold">
            Weekly hours
          </h2>
          <Link href="/pro/calendar/hours" className="py-2 text-sm font-medium text-blush-strong underline-offset-4 hover:underline">
            Edit
          </Link>
        </div>
        {rules?.length ? (
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[8rem_1fr]">
            {byDay.map(({ day, blocks }) => (
              <div key={day} className="contents">
                <dt className="font-medium">{WEEKDAYS[day]}</dt>
                <dd className={blocks.length ? "text-ink" : "text-ink-muted"}>{blocks.length ? blocks.join(", ") : "Unavailable"}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <EmptyState
            icon={CalendarRange}
            title="Set your weekly hours"
            body="Clients can only request times inside your hours."
            action={<ButtonLink href="/pro/calendar/hours">Set hours</ButtonLink>}
            className="border-none p-4"
          />
        )}
      </section>
    </div>
  );
}
