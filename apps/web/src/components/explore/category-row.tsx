import Link from "next/link";
import { clsx } from "clsx";
import { categoryIcon } from "@/lib/categories";

/**
 * Horizontally scrolling category chips. Categories without approved
 * technicians are shown but clearly marked (spec §7).
 */
export function CategoryRow({
  categories,
  active,
}: {
  categories: readonly { slug: string; name: string; icon: string; listings: number }[];
  active?: string | null;
}) {
  return (
    <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0" style={{ scrollbarWidth: "none" }}>
      <ul className="flex w-max gap-2.5 py-1">
        {categories.map(({ slug, name, icon, listings }) => {
          const Icon = categoryIcon(icon);
          const on = active === slug;
          return (
            <li key={slug}>
              <Link
                href={on ? "/search" : `/search?category=${slug}`}
                aria-current={on ? "page" : undefined}
                className={clsx(
                  "flex min-w-[84px] flex-col items-center gap-1.5 rounded-card border px-4 py-3 text-ink transition-colors",
                  on ? "border-blush-strong bg-blush-tint" : "border-line bg-surface hover:border-blush",
                )}
              >
                <Icon aria-hidden className="size-6 text-blush-strong" strokeWidth={1.75} />
                <span className="text-sm font-medium">{name}</span>
                {listings === 0 ? <span className="text-[11px] text-ink-muted">No listings yet</span> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
