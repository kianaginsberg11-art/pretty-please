import Link from "next/link";
import { Flag } from "lucide-react";
import { REPORT_CATEGORY_LABEL, REPORT_STATUS_LABEL, type ReportCategory, type ReportStatus } from "@pp/core";
import { FormMessage } from "@/components/forms/fields";
import { ReportForm } from "@/components/admin/report-form";
import { AdminTabs, Pager, Pill } from "@/components/admin/tabs";
import { EmptyState, PageTitle } from "@/components/ui/states";
import { formatDateTime, timeAgo } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Reports" };

const PAGE_SIZE = 20;
const VIEWS = [
  { key: "open", label: "Open" },
  { key: "closed", label: "Closed" },
  { key: "all", label: "All" },
] as const;
const SUBJECT_LABEL: Record<string, string> = {
  technician: "Technician profile", user: "Account", review: "Review", message: "Message",
  conversation: "Conversation", booking: "Booking", portfolio_item: "Portfolio photo",
};

interface Row {
  id: string;
  created_at: string;
  status: ReportStatus;
  category: ReportCategory;
  details: string | null;
  resolution: string | null;
  resolved_at: string | null;
  resolver_name: string | null;
  subject_type: string;
  subject_id: string;
  subject_label: string | null;
  subject_user_id: string | null;
  subject_slug: string | null;
  subject_suspended: boolean;
  reports_on_subject: number;
  reporter_id: string;
  reporter_name: string | null;
  total: number;
}

export default async function AdminReportsPage({ searchParams }: { searchParams: Promise<{ view?: string; page?: string; done?: string }> }) {
  const sp = await searchParams;
  const view = VIEWS.find((v) => v.key === sp.view)?.key ?? "open";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const supabase = await createClient();
  const { data } = await supabase.rpc("admin_reports", { p_view: view, p_limit: PAGE_SIZE, p_offset: (page - 1) * PAGE_SIZE });
  const rows = (data ?? []) as Row[];
  const total = rows[0]?.total ?? 0;

  return (
    <>
      <PageTitle title="Reports" subtitle={view === "open" ? "Oldest first, so nothing waits too long." : "Most recently closed first."} />
      {sp.done === "resolved" || sp.done === "dismissed" ? (
        <div className="mb-4">
          <FormMessage state={{ notice: `Report ${sp.done}. You'll find it under Closed.` }} />
        </div>
      ) : null}
      <AdminTabs
        label="Report status"
        items={VIEWS.map((v) => ({ href: v.key === "open" ? "/admin/reports" : `/admin/reports?view=${v.key}`, label: v.label, active: v.key === view, count: v.key === view && v.key === "open" ? total : undefined }))}
      />
      {rows.length ? (
        <ul className="flex flex-col gap-4">
          {rows.map((r) => {
            const open = r.status === "open" || r.status === "investigating";
            return (
              <li key={r.id} className="rounded-card border border-line bg-surface p-4 md:p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-semibold">{REPORT_CATEGORY_LABEL[r.category]}</h2>
                  <Pill tone={r.status === "open" ? "warning" : r.status === "investigating" ? "info" : "neutral"}>{REPORT_STATUS_LABEL[r.status]}</Pill>
                  {r.reports_on_subject > 1 ? <Pill tone="danger">{r.reports_on_subject} open reports on this</Pill> : null}
                </div>
                <p className="mt-1 text-sm text-ink-muted">
                  {SUBJECT_LABEL[r.subject_type] ?? r.subject_type}:{" "}
                  {r.subject_user_id ? (
                    <Link href={`/admin/users/${r.subject_user_id}`} className="font-medium text-ink underline underline-offset-4">
                      {r.subject_label ?? "Unnamed"}
                    </Link>
                  ) : (
                    <span className="font-medium text-ink">{r.subject_label ?? "Removed"}</span>
                  )}
                  {r.subject_suspended ? " (suspended)" : ""}
                  {r.subject_slug ? (
                    <>
                      {" · "}
                      <Link href={`/t/${r.subject_slug}`} className="underline underline-offset-4">
                        profile page
                      </Link>
                    </>
                  ) : null}
                  {r.subject_type === "conversation" ? (
                    <>
                      {" · "}
                      <Link href={`/admin/conversations/${r.subject_id}`} className="underline underline-offset-4">
                        read conversation
                      </Link>
                    </>
                  ) : null}
                  {r.subject_type === "review" ? (
                    <>
                      {" · "}
                      <Link href={`/admin/reviews?focus=${r.subject_id}`} className="underline underline-offset-4">
                        see review
                      </Link>
                    </>
                  ) : null}
                  {r.subject_type === "booking" ? (
                    <>
                      {" · "}
                      <Link href={`/admin/bookings/${r.subject_id}`} className="underline underline-offset-4">
                        booking details
                      </Link>
                    </>
                  ) : null}
                </p>
                <p className="mt-0.5 text-sm text-ink-muted">
                  From{" "}
                  <Link href={`/admin/users/${r.reporter_id}`} className="underline underline-offset-4">
                    {r.reporter_name ?? "a member"}
                  </Link>{" "}
                  · <time dateTime={r.created_at} title={formatDateTime(r.created_at)}>{timeAgo(r.created_at)}</time>
                </p>
                {r.details ? <p className="mt-3 whitespace-pre-line rounded-lg bg-surface-muted px-3 py-2 text-[15px] leading-relaxed">{r.details}</p> : null}
                {r.resolution ? (
                  <p className="mt-3 text-sm">
                    <span className="font-medium">Staff note:</span> {r.resolution}
                    {r.resolved_at ? <span className="text-ink-muted"> · {r.resolver_name ?? "Staff"}, {formatDateTime(r.resolved_at)}</span> : null}
                  </p>
                ) : null}
                {open ? (
                  <div className="mt-4 border-t border-line pt-4">
                    <ReportForm reportId={r.id} status={r.status} />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState
          icon={Flag}
          title={view === "open" ? "No open reports" : "Nothing here yet"}
          body={view === "open" ? "When someone reports a profile or account, it lands here." : "Closed reports are kept here for reference."}
        />
      )}
      <Pager page={page} pageSize={PAGE_SIZE} total={total} hrefFor={(p) => `/admin/reports?view=${view}&page=${p}`} />
    </>
  );
}
