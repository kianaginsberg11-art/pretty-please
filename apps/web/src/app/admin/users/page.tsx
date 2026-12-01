import Link from "next/link";
import { Search, Users } from "lucide-react";
import { USER_FILTERS, type UserFilter } from "@pp/core";
import { AdminTabs, Pager, Pill } from "@/components/admin/tabs";
import { EmptyState, PageTitle } from "@/components/ui/states";
import { formatDate, fullName } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Users" };

const PAGE_SIZE = 25;
const ROLE_LABEL: Record<string, string> = { customer: "Client", technician: "Technician", admin: "Admin", moderator: "Moderator" };

interface Row {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  roles: string[];
  college: string | null;
  created_at: string;
  suspended_at: string | null;
  deleted_at: string | null;
  technician_id: string | null;
  technician_name: string | null;
  technician_status: string | null;
  total: number;
}

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<{ q?: string; filter?: string; page?: string }> }) {
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 100);
  const filter: UserFilter = USER_FILTERS.some((f) => f.key === sp.filter) ? (sp.filter as UserFilter) : "all";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_search_users", {
    p_query: q,
    p_filter: filter,
    p_limit: PAGE_SIZE,
    p_offset: (page - 1) * PAGE_SIZE,
  });
  const rows = (data ?? []) as Row[];
  const total = rows[0]?.total ?? 0;
  const href = (o: { filter?: string; page?: number }) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    const f = o.filter ?? filter;
    if (f !== "all") p.set("filter", f);
    if (o.page && o.page > 1) p.set("page", String(o.page));
    const s = p.toString();
    return `/admin/users${s ? `?${s}` : ""}`;
  };

  return (
    <>
      <PageTitle title="Users" subtitle={error ? undefined : `${total} ${total === 1 ? "account" : "accounts"}${q ? ` matching “${q}”` : ""}`} />
      <form role="search" action="/admin/users" className="mb-4 flex gap-2">
        {filter !== "all" ? <input type="hidden" name="filter" value={filter} /> : null}
        <label htmlFor="q" className="sr-only">
          Search by name, email or business
        </label>
        <div className="relative min-w-0 flex-1">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-ink-muted" />
          <input
            id="q"
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Name, email or business"
            className="h-12 w-full min-w-0 rounded-xl border border-line bg-surface pr-4 pl-10 text-[16px] focus:border-blush-strong focus:outline-none"
          />
        </div>
        <button type="submit" className="h-12 shrink-0 rounded-none bg-ink px-5 text-sm font-medium text-bg">
          Search
        </button>
      </form>
      <AdminTabs label="Account type" items={USER_FILTERS.map((f) => ({ href: href({ filter: f.key }), label: f.label, active: f.key === filter }))} />

      {error ? (
        <p role="alert" className="text-sm text-danger">
          Couldn&apos;t load accounts. Refresh to try again.
        </p>
      ) : rows.length ? (
        <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/admin/users/${r.id}`} className="flex flex-col gap-1 px-4 py-3 hover:bg-surface-muted sm:flex-row sm:items-center sm:gap-4 md:px-5">
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{r.deleted_at ? "Deleted account" : fullName(r.first_name, r.last_name)}</span>
                    {r.suspended_at ? <Pill tone="danger">Suspended</Pill> : null}
                    {r.roles.map((role) => (
                      <Pill key={role} tone={role === "admin" || role === "moderator" ? "info" : "neutral"}>
                        {ROLE_LABEL[role] ?? role}
                      </Pill>
                    ))}
                  </span>
                  <span className="block truncate text-sm text-ink-muted">
                    {r.deleted_at ? "Personal details removed" : r.email}
                    {r.technician_name && r.technician_name !== fullName(r.first_name, r.last_name) ? ` · ${r.technician_name}` : ""}
                  </span>
                </span>
                <span className="text-sm text-ink-muted sm:text-right">
                  {r.college ?? "No college"} · Joined {formatDate(r.created_at)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={Users}
          title={q ? "No accounts match" : "No accounts here"}
          body={q ? "Check the spelling, or search part of the email address." : "Accounts show up here as people sign up."}
        />
      )}
      <Pager page={page} pageSize={PAGE_SIZE} total={total} hrefFor={(p) => href({ page: p })} />
    </>
  );
}
