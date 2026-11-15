import Link from "next/link";
import { Store } from "lucide-react";
import { CategoryRow } from "@/components/explore/category-row";
import { SearchBar } from "@/components/explore/search-bar";
import { CardRow, TechnicianCard } from "@/components/discovery/technician-card";
import { EmptyState } from "@/components/ui/states";
import { getViewer } from "@/lib/auth";
import { getCategories, getFavoriteIds, getHomeCollege, searchTechnicians, type TechnicianCardData } from "@/lib/discovery";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Explore" };

function Row({
  id,
  title,
  href,
  rows,
  saved,
  signedIn,
}: {
  id: string;
  title: string;
  href: string;
  rows: TechnicianCardData[];
  saved: Set<string>;
  signedIn: boolean;
}) {
  if (!rows.length) return null;
  return (
    <section aria-labelledby={id}>
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 id={id} className="text-lg font-semibold">
          {title}
        </h2>
        <Link href={href} className="shrink-0 py-2 text-sm font-medium text-blush-strong underline-offset-4 hover:underline">
          See all
        </Link>
      </div>
      <CardRow>
        {rows.slice(0, 4).map((t) => (
          <li key={t.id} className="w-[46%] shrink-0 sm:w-[30%] md:w-auto">
            <TechnicianCard t={t} saved={saved.has(t.id)} signedIn={signedIn} next="/explore" />
          </li>
        ))}
      </CardRow>
    </section>
  );
}

export default async function ExplorePage() {
  const viewer = await getViewer();
  const supabase = await createClient();
  const [home, categories, saved, prefs] = await Promise.all([
    getHomeCollege(viewer?.collegeId),
    getCategories(),
    getFavoriteIds(viewer?.id),
    viewer ? supabase.from("customer_profiles").select("preferred_category_ids").eq("user_id", viewer.id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const { data: catRows } = await supabase.from("service_categories").select("id, slug").eq("is_active", true);
  const preferred = ((prefs.data?.preferred_category_ids as string[] | undefined) ?? [])
    .map((id) => catRows?.find((c) => c.id === id)?.slug)
    .filter(Boolean) as string[];
  const withListings = categories.filter((c) => c.listings > 0);
  const featured = withListings.find((c) => preferred.includes(c.slug)) ?? withListings[0] ?? null;

  const [near, week, inCategory, rated, recent] = await Promise.all([
    home ? searchTechnicians({ nearCollege: home.id, sort: "distance", limit: 4 }) : null,
    searchTechnicians({ availableDays: 7, nearCollege: home?.id, limit: 4 }),
    featured ? searchTechnicians({ category: featured.slug, nearCollege: home?.id, limit: 4 }) : null,
    searchTechnicians({ minRating: 4, sort: "rating", nearCollege: home?.id, limit: 4 }),
    searchTechnicians({ sort: "newest", nearCollege: home?.id, limit: 4 }),
  ]);
  const anyone = Boolean(near?.total || recent.total);
  const signedIn = Boolean(viewer);
  const place = home?.name ?? "campus";

  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="explore-title" className="flex flex-col gap-4">
        <h1 id="explore-title" className="font-display text-[28px] font-semibold leading-tight tracking-[-0.02em] md:text-[36px]">
          Beauty around {place}
        </h1>
        <div className="max-w-2xl">
          <SearchBar />
        </div>
      </section>

      <section aria-label="Categories">
        <CategoryRow categories={categories} />
      </section>

      {anyone ? (
        <>
          <Row id="near-title" title={`Near ${place}`} href={home ? `/search?sort=distance` : "/search"} rows={near?.rows ?? []} saved={saved} signedIn={signedIn} />
          <Row id="week-title" title="Available this week" href="/search?available=7" rows={week.rows} saved={saved} signedIn={signedIn} />
          {featured ? (
            <Row
              id="cat-title"
              title={`Explore ${featured.name.toLowerCase()} services`}
              href={`/search?category=${featured.slug}`}
              rows={inCategory?.rows ?? []}
              saved={saved}
              signedIn={signedIn}
            />
          ) : null}
          <Row id="rated-title" title="Highly rated" href="/search?sort=rating&rating=4" rows={rated.rows} saved={saved} signedIn={signedIn} />
          <Row id="new-title" title="Recently added" href="/search?sort=newest" rows={recent.rows} saved={saved} signedIn={signedIn} />
        </>
      ) : (
        <section aria-labelledby="near-title">
          <h2 id="near-title" className="mb-4 text-lg font-semibold">
            Near {place}
          </h2>
          <EmptyState
            icon={Store}
            title="Technicians are joining now"
            body={`Pretty Please is opening at ${place}. Approved technicians will appear here with their work, prices and verified reviews.`}
          />
        </section>
      )}
    </div>
  );
}
