import { CalendarOff, Trash2 } from "lucide-react";
import { localDate } from "@pp/core";
import { removeTimeOff } from "@/app/pro/actions";
import { InlineSubmit } from "@/components/forms/fields";
import { BackLink } from "@/components/pro/back-link";
import { TimeOffForm } from "@/components/pro/time-off-form";
import { EmptyState, PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { formatRange } from "@/lib/format";
import { getMyTechnician } from "@/lib/pro";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Time off and extra hours" };

export default async function TimeOffPage() {
  const viewer = await requireViewer("/pro/calendar/time-off");
  const tech = (await getMyTechnician(viewer.id))!;
  const supabase = await createClient();
  const { data } = await supabase
    .from("availability_exceptions")
    .select("id, kind, starts_at, ends_at, note")
    .eq("technician_id", tech.id)
    .gt("ends_at", new Date().toISOString())
    .order("starts_at");
  const rows = data ?? [];
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-8">
      <div>
        <BackLink href="/pro/calendar">Calendar</BackLink>
        <PageTitle title="Time off and extra hours" subtitle="Changes to your weekly hours for specific days." />
      </div>
      <section aria-labelledby="upcoming-off" className="flex flex-col gap-3">
        <h2 id="upcoming-off" className="text-lg font-semibold">Coming up</h2>
        {rows.length ? (
          <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
            {rows.map((r) => (
              <li key={r.id} className="flex items-center gap-3 px-4 py-3">
                <span className={`h-10 w-1 shrink-0 rounded-full ${r.kind === "blocked" ? "bg-ink-muted/40" : "bg-success"}`} aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{r.kind === "blocked" ? "Time off" : "Extra hours"}</p>
                  <p className="text-sm text-ink-muted">
                    {formatRange(r.starts_at, r.ends_at, tech.timezone)}
                    {r.note ? ` · ${r.note}` : ""}
                  </p>
                </div>
                <form action={removeTimeOff.bind(null, r.id)}>
                  <InlineSubmit pendingLabel="Removing…" className="inline-flex items-center gap-1.5 text-danger hover:bg-[#FBEDEF]">
                    <Trash2 aria-hidden className="size-4" />
                    Remove
                  </InlineSubmit>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={CalendarOff} title="No changes coming up" body="Add time off for a vacation or exam week, or extra hours for a busy weekend." />
        )}
      </section>
      <section aria-labelledby="add-off" className="rounded-card border border-line bg-surface p-5">
        <h2 id="add-off" className="mb-4 text-lg font-semibold">Add</h2>
        <TimeOffForm today={localDate(Date.now(), tech.timezone)} />
        <p className="mt-3 text-xs text-ink-muted">Bookings you&apos;ve already accepted stay on your calendar. Cancel them from the booking if you need to.</p>
      </section>
    </div>
  );
}
