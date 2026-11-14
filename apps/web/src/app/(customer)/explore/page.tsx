import { Store } from "lucide-react";
import { CategoryRow } from "@/components/explore/category-row";
import { SearchBar } from "@/components/explore/search-bar";
import { EmptyState } from "@/components/ui/states";

export const metadata = { title: "Explore" };

export default function ExplorePage() {
  // TODO(milestone 6): load approved technicians and the curated rows
  // (Near your campus, Explore nail services, Available this week, Recently added, Highly rated).
  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="explore-title" className="flex flex-col gap-4">
        <h1 id="explore-title" className="font-display text-[28px] font-semibold leading-tight tracking-[-0.02em] md:text-[36px]">
          Beauty around Cal Poly
        </h1>
        <div className="max-w-2xl">
          <SearchBar />
        </div>
      </section>

      <section aria-label="Categories">
        <CategoryRow />
      </section>

      <section aria-labelledby="near-title">
        <h2 id="near-title" className="mb-4 text-lg font-semibold">
          Near your campus
        </h2>
        <EmptyState
          icon={Store}
          title="Technicians are joining now"
          body="Pretty Please is opening at Cal Poly. Approved technicians will appear here with their work, prices and verified reviews."
        />
      </section>
    </div>
  );
}
