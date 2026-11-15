import { BackLink } from "@/components/pro/back-link";
import { HoursEditor } from "@/components/pro/hours-editor";
import { PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { getMyTechnician } from "@/lib/pro";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Weekly hours" };

export default async function HoursPage() {
  const viewer = await requireViewer("/pro/calendar/hours");
  const tech = (await getMyTechnician(viewer.id))!;
  const supabase = await createClient();
  const [{ data: rules }, { data: policies }] = await Promise.all([
    supabase.from("availability_rules").select("weekday, start_time, end_time").eq("technician_id", tech.id),
    supabase.from("cancellation_policies").select("id, free_until_hours, is_default").order("free_until_hours"),
  ]);
  return (
    <div className="mx-auto max-w-2xl">
      <BackLink href="/pro/calendar">Calendar</BackLink>
      <PageTitle title="Weekly hours" subtitle="Add one or more blocks per day. Leave a day empty if you're unavailable." />
      <HoursEditor
        initial={(rules ?? []).map((r) => ({ weekday: r.weekday, start: r.start_time.slice(0, 5), end: r.end_time.slice(0, 5) === "23:59" ? "23:59" : r.end_time.slice(0, 5) }))}
        settings={{ minNotice: tech.minNoticeMinutes, maxAdvance: tech.maxAdvanceDays, buffer: tech.bufferMinutes, policyId: tech.cancellationPolicyId ?? "", bookingMode: tech.bookingMode }}
        policies={[
          { value: "", label: `Pretty Please default (${policies?.find((p) => p.is_default)?.free_until_hours ?? 24} hours before)` },
          ...(policies ?? []).map((p) => ({ value: p.id, label: `${p.free_until_hours} hours before` })),
        ]}
      />
    </div>
  );
}
