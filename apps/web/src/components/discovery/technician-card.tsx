import Link from "next/link";
import { BadgeCheck, GraduationCap, MapPin, Star } from "lucide-react";
import { clsx } from "clsx";
import { formatCents } from "@pp/core";
import { Avatar } from "@/components/pro/avatar";
import { FavoriteButton } from "@/components/discovery/favorite-button";
import type { TechnicianCardData } from "@/lib/discovery";
import { publicUrl } from "@/lib/storage";

/** One technician in a grid or row. Work photo first; the rating only when there are reviews. */
export function TechnicianCard({
  t,
  saved,
  signedIn,
  next,
  className,
}: {
  t: TechnicianCardData;
  saved: boolean;
  signedIn: boolean;
  next: string;
  className?: string;
}) {
  const cover = publicUrl("portfolio", t.cover_path);
  const rating = t.review_count > 0 && t.avg_rating !== null ? Number(t.avg_rating).toFixed(1) : null;
  return (
    <article className={clsx("group relative flex min-w-0 flex-col", className)}>
      <div className="relative aspect-[4/5] overflow-hidden rounded-card bg-blush-tint">
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cover} alt="" loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" />
        ) : (
          <div className="grid size-full place-items-center">
            <Avatar path={t.photo_path} name={t.display_name} size={88} />
          </div>
        )}
        <div className="absolute top-2 right-2 z-10">
          <FavoriteButton technicianId={t.id} name={t.display_name} initial={saved} signedIn={signedIn} next={next} variant="overlay" />
        </div>
      </div>
      <div className="mt-2.5 flex min-w-0 items-start gap-2.5">
        {cover ? <Avatar path={t.photo_path} name={t.display_name} size={36} className="mt-0.5" /> : null}
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-1 truncate font-semibold">
            <Link href={`/t/${t.slug}`} className="truncate after:absolute after:inset-0 after:content-[''] focus-visible:outline-none">
              {t.display_name}
            </Link>
            {t.license_verified ? <BadgeCheck aria-label="License verified" className="size-4 shrink-0 text-blush-strong" /> : null}
            {t.student_verified ? <GraduationCap aria-label="Student verified" className="size-4 shrink-0 text-ink-muted" /> : null}
          </h3>
          <p className="truncate text-sm text-ink-muted">{t.matched_service ?? t.headline ?? "Beauty services"}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
            {rating ? (
              <span className="inline-flex items-center gap-0.5 font-medium">
                <Star aria-hidden className="size-3.5 fill-current" />
                {rating}
                <span className="font-normal text-ink-muted">({t.review_count})</span>
                <span className="sr-only">{` average from ${t.review_count} ${t.review_count === 1 ? "review" : "reviews"}`}</span>
              </span>
            ) : (
              <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs text-ink-muted">New</span>
            )}
            {t.from_price_cents !== null ? <span>From {formatCents(t.from_price_cents)}</span> : null}
          </p>
          {t.area_label || t.distance_miles != null ? (
            <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-ink-muted">
              <MapPin aria-hidden className="size-3.5 shrink-0" />
              <span className="truncate">
                {t.area_label}
                {t.distance_miles != null ? ` · ${Number(t.distance_miles) < 0.5 ? "under 1" : Math.round(Number(t.distance_miles))} mi from campus` : ""}
              </span>
            </p>
          ) : null}
        </div>
      </div>
    </article>
  );
}

/** Responsive grid of cards. */
export function CardGrid({ children }: { children: React.ReactNode }) {
  return <ul className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 lg:grid-cols-4">{children}</ul>;
}

/** A sideways-scrolling row on phones, a grid row on wider screens. */
export function CardRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:overflow-visible md:px-0" style={{ scrollbarWidth: "none" }}>
      <ul className="flex gap-3 md:grid md:grid-cols-4 md:gap-x-3">{children}</ul>
    </div>
  );
}
