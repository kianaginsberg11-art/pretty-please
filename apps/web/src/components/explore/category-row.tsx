import Link from "next/link";
import { CATEGORIES } from "@/lib/categories";

/**
 * Horizontally scrolling category chips. Categories without approved
 * technicians are shown but clearly marked (spec §7).
 */
export function CategoryRow({ withListings = [] }: { withListings?: readonly string[] }) {
  return (
    <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0" style={{ scrollbarWidth: "none" }}>
      <ul className="flex w-max gap-2.5 py-1">
        {CATEGORIES.map(({ slug, name, icon: Icon }) => {
          const empty = !withListings.includes(slug);
          return (
            <li key={slug}>
              <Link
                href={`/search?category=${slug}`}
                className="flex min-w-[84px] flex-col items-center gap-1.5 rounded-card border border-line bg-surface px-4 py-3 text-ink transition-colors hover:border-blush"
              >
                <Icon aria-hidden className="size-6 text-blush-strong" strokeWidth={1.75} />
                <span className="text-sm font-medium">{name}</span>
                {empty ? <span className="text-[11px] text-ink-muted">No listings yet</span> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
