import Link from "next/link";
import { ScrollText } from "lucide-react";
import { auditActionLabel } from "@pp/core";
import { AuditChanges } from "@/components/admin/audit-changes";
import { AdminTabs, Pager } from "@/components/admin/tabs";
import { EmptyState, PageTitle } from "@/components/ui/states";
import { formatDateTime, fullName } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Audit log" };

const PAGE_SIZE = 30;
const KINDS = [
  { key: "all", label: "Everything", prefixes: [] as string[] },
  { key: "accounts", label: "Accounts", prefixes: ["account."] },
  { key: "applications", label: "Applications", prefixes: ["technician.", "credential."] },
  { key: "reports", label: "Reports", prefixes: ["report."] },
  { key: "settings", label: "Settings", prefixes: ["setting.", "cancellation_policy.", "colleges.", "service_categories."] },
] as const;

/** Where an entry's target can be opened, when there's a page for it. */
function targetHref(type: string, id: string | null): string | null {
  if (!id) return null;
  if (type === "user") return `/admin/users/${id}`;
  if (type === "technician_profile") return `/admin/applications/${id}`;
  if (type === "colleges") return `/admin/settings/colleges/${id}`;
  if (type === "service_categories") return "/admin/settings/categories";
  if (type === "report") return "/admin/reports?view=all";
  return null;
}

export default async function AuditLogPage({ searchParams }: { searchParams: Promise<{ kind?: string; page?: string }> }) {
  const sp = await searchParams;
  const kind = KINDS.find((k) => k.key === sp.kind) ?? KINDS[0];
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const supabase = await createClient();
  let query = supabase
    .from("admin_audit_logs")
    .select("id, action, target_type, target_id, before, after, created_at, users!admin_audit_logs_admin_id_fkey(first_name, last_name)", { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (kind.prefixes.length) query = query.or(kind.prefixes.map((p) => `action.like.${p}*`).join(","));
  const { data: rows, count, error } = await query;

  return (
    <>
      <PageTitle title="Audit log" subtitle="Every admin change, newest first. Entries can't be edited or deleted." />
      <AdminTabs label="Kind of change" items={KINDS.map((k) => ({ href: k.key === "all" ? "/admin/audit" : `/admin/audit?kind=${k.key}`, label: k.label, active: k.key === kind.key }))} />
      {error ? (
        <p role="alert" className="text-sm text-danger">
          Couldn&apos;t load the log. Refresh to try again.
        </p>
      ) : rows?.length ? (
        <ol className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
          {rows.map((r) => {
            const admin = r.users as unknown as { first_name: string; last_name: string } | null;
            const href = targetHref(r.target_type, r.target_id);
            return (
              <li key={r.id} className="px-4 py-3 text-sm md:px-5">
                <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                  <p>
                    <span className="font-medium">{auditActionLabel(r.action)}</span>
                    {href ? (
                      <>
                        {" · "}
                        <Link href={href} className="text-blush-strong underline underline-offset-4">
                          Open
                        </Link>
                      </>
                    ) : null}
                  </p>
                  <p className="shrink-0 text-ink-muted">
                    {admin ? fullName(admin.first_name, admin.last_name) : "System"} · <time dateTime={r.created_at}>{formatDateTime(r.created_at)}</time>
                  </p>
                </div>
                <AuditChanges before={r.before as Record<string, unknown> | null} after={r.after as Record<string, unknown> | null} />
              </li>
            );
          })}
        </ol>
      ) : (
        <EmptyState icon={ScrollText} title="Nothing logged yet" body="Approvals, suspensions, report decisions and settings changes show up here." />
      )}
      <Pager page={page} pageSize={PAGE_SIZE} total={count ?? 0} hrefFor={(p) => `/admin/audit?${kind.key !== "all" ? `kind=${kind.key}&` : ""}page=${p}`} />
    </>
  );
}
