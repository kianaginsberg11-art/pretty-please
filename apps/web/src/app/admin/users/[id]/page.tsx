import Link from "next/link";
import { notFound } from "next/navigation";
import { auditActionLabel, REPORT_CATEGORY_LABEL, REPORT_STATUS_LABEL, type ReportCategory, type ReportStatus } from "@pp/core";
import { AuditChanges } from "@/components/admin/audit-changes";
import { SuspendForm } from "@/components/admin/suspend-form";
import { Pill } from "@/components/admin/tabs";
import { BackLink } from "@/components/pro/back-link";
import { PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { formatDate, formatDateTime, fullName } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Account" };

const ROLE_LABEL: Record<string, string> = { customer: "Client", technician: "Technician", admin: "Admin", moderator: "Moderator" };
const APPROVAL_LABEL: Record<string, string> = {
  draft: "Draft", submitted: "Submitted", under_review: "In review", approved: "Approved", rejected: "Changes requested", suspended: "Profile suspended",
};

interface Detail {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  email_verified_at: string | null;
  created_at: string;
  active_role: string;
  onboarding_done_at: string | null;
  suspended_at: string | null;
  suspended_reason: string | null;
  deleted_at: string | null;
  college: string | null;
  roles: string[];
  student_verified: boolean;
  technician: { id: string; display_name: string; slug: string | null; approval_status: string; submitted_at: string | null; approved_at: string | null } | null;
  reports_filed: number;
  reports_about: { id: string; category: ReportCategory; status: ReportStatus; details: string | null; created_at: string }[];
  history: { id: string; action: string; created_at: string; admin: string | null; before: Record<string, unknown> | null; after: Record<string, unknown> | null }[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AdminUserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const viewer = await requireViewer("/admin");
  const supabase = await createClient();
  const { data } = await supabase.rpc("admin_user_detail", { p_user_id: id });
  const u = data as Detail | null;
  if (!u) notFound();
  const name = u.deleted_at ? "Deleted account" : fullName(u.first_name, u.last_name);
  const isStaff = u.roles.includes("admin") || u.roles.includes("moderator");
  const blocked = u.deleted_at
    ? "This account was deleted."
    : u.id === viewer.id
      ? "This is your account."
      : isStaff && !u.suspended_at
        ? "Staff accounts can't be suspended. Remove their admin access in Supabase first."
        : undefined;

  const facts: [string, React.ReactNode][] = [
    ["Email", u.deleted_at ? "Removed" : <>{u.email} {u.email_verified_at ? <Pill tone="success">Verified</Pill> : <Pill tone="warning">Not verified</Pill>}</>],
    ["Roles", u.roles.length ? u.roles.map((r) => ROLE_LABEL[r] ?? r).join(", ") : "None"],
    ["College", <>{u.college ?? "Not affiliated"} {u.student_verified ? <Pill tone="success">Student verified</Pill> : null}</>],
    ["Joined", formatDate(u.created_at)],
    ["Onboarding", u.onboarding_done_at ? "Finished" : "Not finished"],
    ["Reports they filed", String(u.reports_filed)],
  ];

  return (
    <div className="flex flex-col gap-8">
      <div>
        <BackLink href="/admin/users">Users</BackLink>
        <PageTitle title={name} subtitle={u.suspended_at ? `Suspended ${formatDateTime(u.suspended_at)}` : u.deleted_at ? `Deleted ${formatDate(u.deleted_at)}` : "Active account"} />
      </div>

      {u.suspended_at ? (
        <div role="status" className="rounded-card border border-danger/30 bg-[#FBEDEF] px-4 py-3 text-sm text-[#8A2635]">
          <p className="font-medium">Suspended. Their profile is hidden and they can&apos;t book, message or report.</p>
          {u.suspended_reason ? <p className="mt-1">Reason they see: {u.suspended_reason}</p> : null}
        </div>
      ) : null}

      <div className="grid gap-8 xl:grid-cols-[1fr_360px]">
        <div className="flex min-w-0 flex-col gap-6">
          <section className="rounded-card border border-line bg-surface p-5">
            <h2 className="mb-3 font-semibold">Account</h2>
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[160px_1fr]">
              {facts.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-ink-muted">{k}</dt>
                  <dd className="flex min-w-0 flex-wrap items-center gap-2 break-words">{v}</dd>
                </div>
              ))}
            </dl>
          </section>

          {u.technician ? (
            <section className="rounded-card border border-line bg-surface p-5">
              <h2 className="mb-1 font-semibold">Technician profile</h2>
              <p className="text-sm text-ink-muted">
                {u.technician.display_name} · {APPROVAL_LABEL[u.technician.approval_status] ?? u.technician.approval_status}
                {u.technician.approved_at ? ` · approved ${formatDate(u.technician.approved_at)}` : ""}
              </p>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium">
                <Link href={`/admin/applications/${u.technician.id}`} className="text-blush-strong underline underline-offset-4">
                  Open application
                </Link>
                {u.technician.slug ? (
                  <Link href={`/t/${u.technician.slug}`} className="text-blush-strong underline underline-offset-4">
                    View profile page
                  </Link>
                ) : null}
              </div>
            </section>
          ) : null}

          <section>
            <h2 className="mb-3 font-semibold">Reports about this account</h2>
            {u.reports_about.length ? (
              <ul className="divide-y divide-line rounded-card border border-line bg-surface">
                {u.reports_about.map((r) => (
                  <li key={r.id} className="px-4 py-3 text-sm md:px-5">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{REPORT_CATEGORY_LABEL[r.category]}</span>
                      <Pill tone={r.status === "open" || r.status === "investigating" ? "warning" : "neutral"}>{REPORT_STATUS_LABEL[r.status]}</Pill>
                      <span className="text-ink-muted">{formatDate(r.created_at)}</span>
                    </p>
                    {r.details ? <p className="mt-1 text-ink-muted">{r.details}</p> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-muted">None.</p>
            )}
            {u.reports_about.length ? (
              <Link href="/admin/reports" className="mt-2 inline-block text-sm font-medium text-blush-strong underline underline-offset-4">
                Go to reports
              </Link>
            ) : null}
          </section>

          <section>
            <h2 className="mb-3 font-semibold">Admin history</h2>
            {u.history.length ? (
              <ol className="flex flex-col gap-3">
                {u.history.map((h) => (
                  <li key={h.id} className="rounded-card border border-line bg-surface px-4 py-3 text-sm">
                    <p>
                      <span className="font-medium">{auditActionLabel(h.action)}</span>
                      <span className="text-ink-muted"> · {h.admin ?? "System"} · {formatDateTime(h.created_at)}</span>
                    </p>
                    <AuditChanges before={h.before} after={h.after} />
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-ink-muted">No admin actions yet.</p>
            )}
          </section>
        </div>

        <aside className="flex flex-col gap-4 xl:sticky xl:top-6 xl:self-start">
          <div className="rounded-card border border-line bg-surface p-5">
            <h2 className="mb-3 font-semibold">{u.suspended_at ? "Restore" : "Suspend"}</h2>
            <SuspendForm userId={u.id} suspended={Boolean(u.suspended_at)} blockedReason={blocked} />
          </div>
        </aside>
      </div>
    </div>
  );
}
