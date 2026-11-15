import Link from "next/link";
import { Star } from "lucide-react";
import { AdminTabs, Pager, Pill } from "@/components/admin/tabs";
import { ReviewModeration } from "@/components/admin/review-moderation";
import { EmptyState, PageTitle } from "@/components/ui/states";
import { formatDateTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Reviews" };
const PAGE = 20;
const TABS = [
  { key: "reported", label: "Reported" },
  { key: "published", label: "Published" },
  { key: "hidden", label: "Hidden" },
  { key: "removed", label: "Removed" },
  { key: "all", label: "All" },
] as const;

interface Row {
  id: string;
  rating: number;
  body: string | null;
  display_mode: string;
  status: "published" | "hidden" | "removed";
  created_at: string;
  edited_at: string | null;
  booking_id: string;
  customer_id: string;
  customer_name: string;
  technician_name: string;
  technician_slug: string | null;
  open_reports: number;
  total: number;
}

export default async function AdminReviewsPage({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string; focus?: string; done?: string }> }) {
  const sp = await searchParams;
  const tab = TABS.find((t) => t.key === sp.tab)?.key ?? (sp.focus ? "all" : "reported");
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_reviews", { p_status: tab, p_limit: PAGE, p_offset: (page - 1) * PAGE });
  let rows = (data ?? []) as Row[];
  if (sp.focus) rows = rows.filter((r) => r.id === sp.focus).concat(rows.filter((r) => r.id !== sp.focus));
  const total = Number(rows[0]?.total ?? 0);
  return (
    <>
      <PageTitle title="Reviews" subtitle="Hide or remove reviews that break the rules. Every change is in the audit log." />
      {sp.done ? (
        <p role="status" className="mb-4 rounded-card border border-success/30 bg-[#E4F0E8] px-4 py-3 text-sm text-[#2C5A40]">
          {sp.done === "published" ? "Review restored." : sp.done === "hidden" ? "Review hidden from the profile." : "Review removed."}
        </p>
      ) : null}
      <AdminTabs label="Review status" items={TABS.map((t) => ({ href: `/admin/reviews?tab=${t.key}`, label: t.label, active: t.key === tab }))} />
      {error ? (
        <p role="alert" className="text-sm text-danger">Couldn&apos;t load reviews.</p>
      ) : rows.length ? (
        <ul className="flex flex-col gap-3">
          {rows.map((r) => (
            <li key={r.id} className={`rounded-card border bg-surface p-4 md:p-5 ${r.id === sp.focus ? "border-blush-strong" : "border-line"}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-0.5 font-semibold">
                  {Array.from({ length: r.rating }, (_, i) => <Star key={i} aria-hidden className="size-4 fill-current" />)}
                  <span className="sr-only">{r.rating} out of 5 stars</span>
                </span>
                <Pill tone={r.status === "published" ? "neutral" : "warning"}>{r.status}</Pill>
                {r.display_mode === "anonymous" ? <Pill tone="info">Anonymous on the profile</Pill> : null}
                {r.open_reports ? <Pill tone="danger">{r.open_reports} open {r.open_reports === 1 ? "report" : "reports"}</Pill> : null}
              </div>
              {r.body ? <p className="mt-2 whitespace-pre-line text-[15px]">{r.body}</p> : <p className="mt-2 text-sm text-ink-muted">No written review.</p>}
              <p className="mt-2 text-sm text-ink-muted">
                By <Link href={`/admin/users/${r.customer_id}`} className="underline underline-offset-4">{r.customer_name}</Link> for{" "}
                {r.technician_slug ? <Link href={`/t/${r.technician_slug}`} className="underline underline-offset-4">{r.technician_name}</Link> : r.technician_name} ·{" "}
                {formatDateTime(r.created_at)}{r.edited_at ? " · edited" : ""} · <Link href={`/admin/bookings/${r.booking_id}`} className="underline underline-offset-4">booking</Link>
              </p>
              <div className="mt-3">
                <ReviewModeration id={r.id} status={r.status} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={Star} title={tab === "reported" ? "No reported reviews" : "No reviews here"} body="Reviews come only from completed bookings." />
      )}
      <Pager page={page} pageSize={PAGE} total={total} hrefFor={(p) => `/admin/reviews?tab=${tab}&page=${p}`} />
    </>
  );
}
