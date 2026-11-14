import Link from "next/link";
import { Images, Plus, Sparkles } from "lucide-react";
import { formatDuration, formatPrice, type PriceType } from "@pp/core";
import { setServiceActive } from "@/app/pro/actions";
import { FormMessage, InlineSubmit } from "@/components/forms/fields";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { getMyTechnician } from "@/lib/pro";
import { publicUrl } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Services" };

const SAVED: Record<string, string> = { added: "Service added.", updated: "Service updated.", removed: "Service removed from your menu." };

export default async function ServicesPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const viewer = await requireViewer("/pro/services");
  const tech = (await getMyTechnician(viewer.id))!;
  const { saved } = await searchParams;
  const supabase = await createClient();
  const [{ data: services }, { data: portfolio }] = await Promise.all([
    supabase
      .from("services")
      .select("id, title, price_cents, price_type, duration_min, is_active, service_categories(name), service_addons(id)")
      .eq("technician_id", tech.id)
      .is("archived_at", null)
      .order("created_at"),
    supabase
      .from("portfolio_items")
      .select("id, portfolio_images(storage_path, sort_order)")
      .eq("technician_id", tech.id)
      .order("created_at", { ascending: false })
      .limit(6),
  ]);

  return (
    <div className="flex flex-col gap-10">
      <section className="flex flex-col gap-4">
        <PageTitle
          title="Services"
          subtitle="What you offer and what it costs"
          action={
            services?.length ? (
              <ButtonLink href="/pro/services/new" className="px-4">
                <Plus aria-hidden className="size-4" />
                Add
              </ButtonLink>
            ) : null
          }
        />
        {saved && SAVED[saved] ? <FormMessage state={{ notice: SAVED[saved] }} /> : null}
        {services?.length ? (
          <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
            {services.map((s) => {
              const cat = s.service_categories as unknown as { name: string } | null;
              const addonCount = (s.service_addons as unknown as unknown[] | null)?.length ?? 0;
              return (
                <li key={s.id} className="flex items-center gap-3 px-4 py-4 md:px-5">
                  <Link href={`/pro/services/${s.id}`} className="min-w-0 flex-1 rounded-md">
                    <span className="block truncate font-medium">{s.title}</span>
                    <span className="block text-sm text-ink-muted">
                      {formatPrice(s.price_cents, s.price_type as PriceType)} · {formatDuration(s.duration_min)}
                      {cat ? ` · ${cat.name}` : ""}
                      {addonCount ? ` · ${addonCount} add-on${addonCount > 1 ? "s" : ""}` : ""}
                    </span>
                  </Link>
                  {s.is_active ? null : <span className="rounded-full bg-surface-muted px-2.5 py-1 text-xs font-medium text-ink-muted">Paused</span>}
                  <form action={setServiceActive.bind(null, s.id, !s.is_active)}>
                    <InlineSubmit className="text-ink hover:bg-surface-muted">{s.is_active ? "Pause" : "Resume"}</InlineSubmit>
                  </form>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState
            icon={Sparkles}
            title="Add your first service"
            body="For example: Builder Gel Manicure, $40, 75 minutes, with nail art as a +$10 add-on."
            action={<ButtonLink href="/pro/services/new">Add a service</ButtonLink>}
          />
        )}
      </section>

      <section id="portfolio" aria-labelledby="portfolio-title" className="flex flex-col gap-4">
        <div className="flex items-end justify-between">
          <h2 id="portfolio-title" className="text-lg font-semibold">
            Portfolio
          </h2>
          <Link href="/pro/portfolio" className="py-2 text-sm font-medium text-blush-strong underline-offset-4 hover:underline">
            {portfolio?.length ? "Manage" : "Add photos"}
          </Link>
        </div>
        {portfolio?.length ? (
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {portfolio.map((p) => {
              const img = (p.portfolio_images as unknown as { storage_path: string; sort_order: number }[]).sort((a, b) => a.sort_order - b.sort_order)[0];
              return (
                <li key={p.id}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={publicUrl("portfolio", img?.storage_path) ?? ""} alt="" className="aspect-square w-full rounded-lg object-cover" />
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState
            icon={Images}
            title="Show your work"
            body="Upload photos of sets you've done. Add the price you charged so clients know what to expect."
            action={<ButtonLink href="/pro/portfolio">Upload photos</ButtonLink>}
          />
        )}
      </section>
    </div>
  );
}
