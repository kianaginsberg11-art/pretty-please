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

  const supabase = await createClient();
  let back: string;
  let name: string;
  let title: string;
  if (type === "technician") {
    const { data: tp } = await supabase.from("technician_profiles").select("id, user_id, display_name, slug").eq("id", id).maybeSingle();
    if (!tp || tp.user_id === viewer.id) notFound();
    back = `/t/${tp.slug}`;
    name = tp.display_name;
    title = `Report ${tp.display_name}`;
  } else if (type === "conversation") {
    const { data: c } = await supabase.from("conversations").select("id, customer_id, technician_profiles(display_name, user_id)").eq("id", id).maybeSingle();
    if (!c) notFound();
    const mineAsClient = c.customer_id === viewer.id;
    back = `${mineAsClient ? "/inbox" : "/pro/inbox"}/${c.id}`;
    name = "the conversation";
    title = "Report a conversation";
  } else if (type === "review") {
    const { data: r } = await supabase.from("public_reviews").select("id, technician_id").eq("id", id).maybeSingle();
    if (!r) notFound();
    const { data: tp } = await supabase.from("technician_profiles").select("slug, display_name").eq("id", r.technician_id).maybeSingle();
    back = tp ? `/t/${tp.slug}` : "/explore";
    name = tp?.display_name ?? "the profile";
    title = "Report a review";
  } else {
    notFound();
  }

  return (
    <div className="mx-auto w-full max-w-xl">
      <BackLink href={back}>Back</BackLink>
      <PageTitle title={title} subtitle="Reports are private. We review every one." />
      <ReportForm subjectType={type} subjectId={id} choices={choices} backHref={back} backLabel={`Back to ${name}`} />
    </div>
  );
}
