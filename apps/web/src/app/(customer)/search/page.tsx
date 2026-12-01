import Link from "next/link";
import { track } from "@/lib/analytics";
import { SearchX, SlidersHorizontal, X } from "lucide-react";
import { LOCATION_KIND_LABEL, LOCATION_KINDS } from "@pp/core";
import { CategoryRow } from "@/components/explore/category-row";
import { SearchBar } from "@/components/explore/search-bar";
import { CardGrid, TechnicianCard } from "@/components/discovery/technician-card";
import { Pager } from "@/components/admin/tabs";
import { EmptyState } from "@/components/ui/states";
import { getViewer } from "@/lib/auth";
import { getCategories, getFavoriteIds, getHomeCollege, searchTechnicians, SORTS, type Sort } from "@/lib/discovery";

export const metadata = { title: "Search" };

const PAGE_SIZE = 24;
type SP = { q?: string; category?: string; sort?: string; price?: string; rating?: string; where?: string; radius?: string; verified?: string; available?: string; page?: string };

const PRICES = ["25", "50", "75", "100", "150"];
const RADII = ["1", "3", "5", "10", "25"];

function chips_count(sp: SP): number {
  return ["price", "rating", "where", "radius", "verified", "available"].filter((k) => sp[k as keyof SP]).length;
}

function pick<T extends string>(value: string | undefined, allowed: readonly T[]): T | undefined {
  return allowed.includes(value as T) ? (value as T) : undefined;
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const viewer = await getViewer();
  const q = (sp.q ?? "").trim().slice(0, 80);
  const [categories, home, saved] = await Promise.all([getCategories(), getHomeCollege(viewer?.collegeId), getFavoriteIds(viewer?.id)]);
  const category = categories.find((c) => c.slug === sp.category);
  const sort = pick(sp.sort, SORTS.map((s) => s.value)) ?? "recommended";
  const price = pick(sp.price, PRICES);
  const rating = pick(sp.rating, ["4", "4.5"] as const);
  const where = pick(sp.where, LOCATION_KINDS);
  const radius = pick(sp.radius, RADII);
  const verified = sp.verified === "1";
  const available = pick(sp.available, ["7", "14"] as const);
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  const { rows, total, error } = await searchTechnicians({
    q,
    category: category?.slug ?? null,
    nearCollege: home?.id ?? null,
    radiusMiles: radius ? Number(radius) : null,
    maxPriceCents: price ? Number(price) * 100 : null,
    minRating: rating ? Number(rating) : null,
    locationKind: where ?? null,
    verifiedOnly: verified,
    availableDays: available ? Number(available) : null,
    sort: sort as Sort,
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });

  if (page === 1) {
    await track("search_performed", { category: category?.slug ?? null, has_query: Boolean(q), sort, results: total, filters: chips_count(sp) }, viewer?.id);
  }
  const current: Record<string, string | undefined> = { q: q || undefined, category: category?.slug, sort: sort === "recommended" ? undefined : sort, price, rating, where, radius, verified: verified ? "1" : undefined, available };
  const href = (changes: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...current, ...changes })) if (v) p.set(k, v);
    const s = p.toString();
    return `/search${s ? `?${s}` : ""}`;
  };
  const chips = [
    price ? { key: "price", label: `Under $${price}` } : null,
    rating ? { key: "rating", label: `${rating}★ and up` } : null,
    where ? { key: "where", label: LOCATION_KIND_LABEL[where] } : null,
    radius ? { key: "radius", label: `Within ${radius} mi` } : null,
    verified ? { key: "verified", label: "Verified" } : null,
    available ? { key: "available", label: `Open in the next ${available} days` } : null,
  ].filter(Boolean) as { key: string; label: string }[];
  const subject = q ? `“${q}”` : category ? category.name.toLowerCase() : "technicians";
  const signedIn = Boolean(viewer);
  const next = href({});
  const select = "h-12 w-full rounded-xl border border-line bg-surface px-3 text-[16px] focus:border-blush-strong focus:outline-none";

  return (
    <div className="flex flex-col gap-6">
      <div className="max-w-2xl">
        <SearchBar defaultValue={q} />
      </div>
      <CategoryRow categories={categories} active={category?.slug} />

      <form action="/search" className="flex flex-col gap-3">
        {q ? <input type="hidden" name="q" value={q} /> : null}
        {category ? <input type="hidden" name="category" value={category.slug} /> : null}
        <div className="flex flex-wrap items-end gap-3">
          <details className="group w-full rounded-card border border-line bg-surface open:pb-4 sm:w-auto sm:flex-1">
            <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 font-medium [&::-webkit-details-marker]:hidden">
              <SlidersHorizontal aria-hidden className="size-4" />
              Filters{chips.length ? ` (${chips.length})` : ""}
            </summary>
            <div className="grid gap-4 px-4 pt-2 sm:grid-cols-2 lg:grid-cols-3">
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Price
                <select name="price" defaultValue={price ?? ""} className={select}>
                  <option value="">Any price</option>
                  {PRICES.map((p) => <option key={p} value={p}>Starting under ${p}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Rating
                <select name="rating" defaultValue={rating ?? ""} className={select}>
                  <option value="">Any rating</option>
                  <option value="4">4★ and up</option>
                  <option value="4.5">4.5★ and up</option>
                </select>
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Where
                <select name="where" defaultValue={where ?? ""} className={select}>
                  <option value="">Anywhere</option>
                  {LOCATION_KINDS.map((k) => <option key={k} value={k}>{LOCATION_KIND_LABEL[k]}</option>)}
                </select>
              </label>
              {home ? (
                <label className="flex flex-col gap-1.5 text-sm font-medium">
                  Distance from {home.name}
                  <select name="radius" defaultValue={radius ?? ""} className={select}>
                    <option value="">Any distance</option>
                    {RADII.map((r) => <option key={r} value={r}>Within {r} {r === "1" ? "mile" : "miles"}</option>)}
                  </select>
                </label>
              ) : null}
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Availability
                <select name="available" defaultValue={available ?? ""} className={select}>
                  <option value="">Any time</option>
                  <option value="7">Open in the next 7 days</option>
                  <option value="14">Open in the next 14 days</option>
                </select>
              </label>
              <label className="flex min-h-12 items-center gap-3 self-end text-sm font-medium">
                <input type="checkbox" name="verified" value="1" defaultChecked={verified} className="size-5 accent-[var(--pp-blush-strong)]" />
                Student or license verified only
              </label>
            </div>
          </details>
          <label className="flex w-full flex-col gap-1.5 text-sm font-medium sm:w-56">
            Sort
            <select name="sort" defaultValue={sort} className={select}>
              {SORTS.filter((s) => s.value !== "distance" || home).map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </label>
          <button type="submit" className="h-12 w-full shrink-0 rounded-none bg-ink px-6 text-sm font-medium text-bg sm:w-auto">
            Show results
          </button>
        </div>
      </form>

      {chips.length ? (
        <ul className="flex flex-wrap gap-2" aria-label="Active filters">
          {chips.map((c) => (
            <li key={c.key}>
              <Link href={href({ [c.key]: undefined, page: undefined })} className="inline-flex min-h-9 items-center gap-1.5 rounded-none border border-line bg-surface px-3 text-sm hover:bg-surface-muted">
                {c.label}
                <X aria-hidden className="size-3.5" />
                <span className="sr-only">(remove filter)</span>
              </Link>
            </li>
          ))}
          <li>
            <Link href={href({ price: undefined, rating: undefined, where: undefined, radius: undefined, verified: undefined, available: undefined })} className="inline-flex min-h-9 items-center px-2 text-sm font-medium text-blush-strong underline-offset-4 hover:underline">
              Clear filters
            </Link>
          </li>
        </ul>
      ) : null}

      <p className="text-sm text-ink-muted" aria-live="polite">
        {error ? "Search isn't working right now. Refresh to try again." : `${total} ${total === 1 ? "result" : "results"}${q || category ? ` for ${subject}` : ""}`}
      </p>

      {rows.length ? (
        <CardGrid>
          {rows.map((t) => (
            <li key={t.id}>
              <TechnicianCard t={t} saved={saved.has(t.id)} signedIn={signedIn} next={next} />
            </li>
          ))}
        </CardGrid>
      ) : error ? null : (
        <EmptyState
          icon={SearchX}
          title={`No ${subject === "technicians" ? "technicians" : `results for ${subject}`} yet`}
          body={chips.length ? "Try removing a filter." : "Try another service, or check back soon as more technicians are approved."}
          action={chips.length ? <Link className="font-medium text-blush-strong underline-offset-4 hover:underline" href={href({ price: undefined, rating: undefined, where: undefined, radius: undefined, verified: undefined, available: undefined })}>Clear filters</Link> : undefined}
        />
      )}
      <Pager page={page} pageSize={PAGE_SIZE} total={total} hrefFor={(p) => href({ page: p > 1 ? String(p) : undefined })} />
    </div>
  );
}
