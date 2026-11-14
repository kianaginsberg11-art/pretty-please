import { notFound } from "next/navigation";
import { REPORT_CHOICES, type ReportSubject } from "@pp/core";
import { BackLink } from "@/components/pro/back-link";
import { ReportForm } from "@/components/report/report-form";
import { PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Report", robots: { index: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ReportPage({ searchParams }: { searchParams: Promise<{ type?: string; id?: string }> }) {
  const { type = "", id = "" } = await searchParams;
  const viewer = await requireViewer(`/report?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`);
  const choices = REPORT_CHOICES[type as ReportSubject];
  if (!choices || !UUID.test(id)) notFound();

  // Profiles are the only thing people can report from the app so far; accounts,
  // reviews and messages get report links as those features arrive.
  if (type !== "technician") notFound();
  const supabase = await createClient();
  const { data: tp } = await supabase.from("technician_profiles").select("id, user_id, display_name, slug").eq("id", id).maybeSingle();
  if (!tp || tp.user_id === viewer.id) notFound();
  const back = `/t/${tp.slug}`;

  return (
    <div className="mx-auto w-full max-w-xl">
      <BackLink href={back}>{tp.display_name}</BackLink>
      <PageTitle title={`Report ${tp.display_name}`} subtitle="Reports are private. We review every one." />
      <ReportForm subjectType="technician" subjectId={tp.id} choices={choices} backHref={back} backLabel={`Back to ${tp.display_name}`} />
    </div>
  );
}
