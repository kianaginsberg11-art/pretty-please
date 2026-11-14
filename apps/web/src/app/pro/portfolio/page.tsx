import { formatCents } from "@pp/core";
import { deletePortfolioItem } from "@/app/pro/actions";
import { InlineSubmit } from "@/components/forms/fields";
import { BackLink } from "@/components/pro/back-link";
import { PortfolioUpload } from "@/components/pro/portfolio-upload";
import { PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { getMyTechnician } from "@/lib/pro";
import { publicUrl } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Portfolio" };

export default async function PortfolioPage() {
  const viewer = await requireViewer("/pro/portfolio");
  const tech = (await getMyTechnician(viewer.id))!;
  const supabase = await createClient();
  const [{ data: items }, { data: categories }, { data: services }] = await Promise.all([
    supabase
      .from("portfolio_items")
      .select("id, title, historical_price_cents, portfolio_images(id, storage_path, sort_order)")
      .eq("technician_id", tech.id)
      .order("created_at", { ascending: false }),
    supabase.from("service_categories").select("id, name").eq("is_active", true).order("sort_order"),
    supabase.from("services").select("id, title").eq("technician_id", tech.id).is("archived_at", null).order("title"),
  ]);
  return (
    <div className="mx-auto max-w-3xl">
      <BackLink href="/pro/services">Services</BackLink>
      <PageTitle title="Portfolio" subtitle="Real photos of your work are the main reason clients book." />
      <section aria-label="Upload photos" className="mb-10 rounded-card border border-line bg-surface p-5">
        <PortfolioUpload categories={categories ?? []} services={services ?? []} />
      </section>
      {items?.length ? (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {items.map((item) => {
            const imgs = (item.portfolio_images as { id: string; storage_path: string; sort_order: number }[]).sort((a, b) => a.sort_order - b.sort_order);
            return (
              <li key={item.id} className="overflow-hidden rounded-card border border-line bg-surface">
                <div className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={publicUrl("portfolio", imgs[0]?.storage_path) ?? ""} alt={item.title ?? "Portfolio photo"} className="aspect-[4/5] w-full object-cover" />
                  {imgs.length > 1 ? (
                    <span className="absolute top-2 right-2 rounded-full bg-ink/75 px-2 py-0.5 text-xs font-medium text-white">{imgs.length} photos</span>
                  ) : null}
                </div>
                <div className="flex items-start gap-2 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{item.title ?? "Untitled"}</p>
                    {item.historical_price_cents != null ? (
                      <p className="text-xs text-ink-muted">Price for this set: {formatCents(item.historical_price_cents)}</p>
                    ) : null}
                  </div>
                  <form action={deletePortfolioItem.bind(null, item.id)}>
                    <InlineSubmit className="-mt-2 -mr-2 px-2 text-xs text-danger hover:bg-[#FBEDEF]" pendingLabel="…">
                      Delete
                    </InlineSubmit>
                  </form>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
