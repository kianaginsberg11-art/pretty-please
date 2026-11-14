import { SearchX } from "lucide-react";
import { SearchBar } from "@/components/explore/search-bar";
import { EmptyState } from "@/components/ui/states";
import { CATEGORIES } from "@/lib/categories";

export const metadata = { title: "Search" };

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string }>;
}) {
  const { q = "", category } = await searchParams;
  const categoryName = CATEGORIES.find((c) => c.slug === category)?.name;
  const subject = q.trim() ? `“${q.trim()}”` : categoryName ?? "your search";

  // TODO(milestone 6): query approved technicians with filters and sorting.
  return (
    <div className="flex flex-col gap-6">
      <div className="max-w-2xl">
        <SearchBar defaultValue={q} />
      </div>
      <EmptyState
        icon={SearchX}
        title={`No technicians for ${subject} yet`}
        body="Try another service, or check back soon as technicians at Cal Poly are approved."
      />
    </div>
  );
}
