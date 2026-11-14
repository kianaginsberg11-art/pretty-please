import Link from "next/link";
import { clsx } from "clsx";

export interface TabItem {
  href: string;
  label: string;
  active: boolean;
  count?: number;
}

/** Pill tabs for switching a list's filter. Scrolls sideways on phones. */
export function AdminTabs({ label, items }: { label: string; items: TabItem[] }) {
  return (
    <nav aria-label={label} className="-mx-4 mb-4 overflow-x-auto px-4 md:mx-0 md:px-0">
      <ul className="flex w-max gap-1">
        {items.map((t) => (
          <li key={t.href}>
            <Link
              href={t.href}
              aria-current={t.active ? "page" : undefined}
              className={clsx(
                "flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm font-medium",
                t.active ? "bg-ink text-bg" : "text-ink-muted hover:text-ink",
              )}
            >
              {t.label}
              {t.count ? (
                <span className={clsx("rounded-full px-1.5 text-xs tabular-nums", t.active ? "bg-bg/20" : "bg-blush-tint text-blush-strong")}>
                  {t.count}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Previous / next links for paged lists. */
export function Pager({ page, pageSize, total, hrefFor }: { page: number; pageSize: number; total: number; hrefFor: (page: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-3 text-sm">
      {page > 1 ? (
        <Link href={hrefFor(page - 1)} className="min-h-11 content-center rounded-full border border-line bg-surface px-4 font-medium">
          Previous
        </Link>
      ) : (
        <span />
      )}
      <span className="text-ink-muted">
        Page {page} of {pages}
      </span>
      {page < pages ? (
        <Link href={hrefFor(page + 1)} className="min-h-11 content-center rounded-full border border-line bg-surface px-4 font-medium">
          Next
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}

const PILL = {
  neutral: "bg-surface-muted text-ink-muted",
  success: "bg-[#E4F0E8] text-[#2C5A40]",
  warning: "bg-[#FBF0DC] text-[#7A4F12]",
  danger: "bg-[#F7E1E4] text-[#8A2635]",
  info: "bg-[#E3ECF3] text-[#2D4F69]",
} as const;

export function Pill({ tone = "neutral", children }: { tone?: keyof typeof PILL; children: React.ReactNode }) {
  return <span className={clsx("inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium", PILL[tone])}>{children}</span>;
}
