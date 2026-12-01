import Link from "next/link";
import { clsx } from "clsx";
import { FormMessage } from "@/components/forms/fields";
import { Avatar } from "@/components/pro/avatar";
import { PageTitle } from "@/components/ui/states";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Applications" };

const TABS = [
  { key: "waiting", label: "Waiting", statuses: ["submitted", "under_review"] },
  { key: "approved", label: "Approved", statuses: ["approved"] },
  { key: "changes", label: "Changes requested", statuses: ["rejected"] },
  { key: "drafts", label: "Drafts", statuses: ["draft"] },
  { key: "suspended", label: "Suspended", statuses: ["suspended"] },
] as const;

const DONE: Record<string, string> = {
  approved: "Approved. The profile is live.",
  rejected: "Sent back with your note.",
  under_review: "Marked in review.",
  suspended: "Profile suspended.",
};

export default async function ApplicationsPage({ searchParams }: { searchParams: Promise<{ tab?: string; done?: string }> }) {
  const { tab = "waiting", done } = await searchParams;
  const active = TABS.find((t) => t.key === tab) ?? TABS[0];
  const supabase = await createClient();
  const { data: rows } = await supabase
    .from("technician_profiles")
    .select("id, display_name, headline, photo_path, approval_status, submitted_at, created_at, colleges(short_name)")
    .in("approval_status", [...active.statuses])
    .order("submitted_at", { ascending: true, nullsFirst: false })
    .limit(100);
  return (
    <>
      <PageTitle title="Applications" subtitle="Technicians waiting longest are first." />
      {done && DONE[done] ? (
        <div className="mb-4">
          <FormMessage state={{ notice: DONE[done] }} />
        </div>
      ) : null}
      <nav aria-label="Application status" className="-mx-4 mb-4 overflow-x-auto px-4 md:mx-0 md:px-0">
        <ul className="flex w-max gap-1">
          {TABS.map((t) => (
            <li key={t.key}>
              <Link
                href={`/admin/applications?tab=${t.key}`}
                aria-current={t.key === active.key ? "page" : undefined}
                className={clsx(
                  "block whitespace-nowrap rounded-none px-3.5 py-2 text-sm font-medium",
                  t.key === active.key ? "bg-ink text-bg" : "text-ink-muted hover:text-ink",
                )}
              >
                {t.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {rows?.length ? (
        <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/admin/applications/${r.id}`} className="flex items-center gap-4 px-4 py-3 hover:bg-surface-muted md:px-5">
                <Avatar path={r.photo_path} name={r.display_name} size={44} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{r.display_name}</span>
                  <span className="block truncate text-sm text-ink-muted">
                    {r.headline ?? "No specialty yet"}
                    {(r.colleges as unknown as { short_name: string } | null)?.short_name ? ` · ${(r.colleges as unknown as { short_name: string }).short_name}` : ""}
                  </span>
                </span>
                <span className="hidden text-sm text-ink-muted sm:block">
                  {r.submitted_at ? `Submitted ${new Date(r.submitted_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : "Not submitted"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-card border border-dashed border-line bg-surface px-5 py-8 text-sm text-ink-muted">Nothing here.</p>
      )}
    </>
  );
}
