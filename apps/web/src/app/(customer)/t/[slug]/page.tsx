import type { Metadata } from "next";
import { track } from "@/lib/analytics";
import { notFound } from "next/navigation";
import Link from "next/link";
import { AtSign, Clock, Flag, Globe, MapPin, Music2, Star } from "lucide-react";
import { formatCents, formatDuration, formatPrice, LOCATION_KIND_LABEL, type PriceType } from "@pp/core";
import { Avatar } from "@/components/pro/avatar";
import { VerificationBadgeChip } from "@/components/ui/badges";
import { FavoriteButton } from "@/components/discovery/favorite-button";
import { getFavoriteIds } from "@/lib/discovery";
import { formatDate } from "@/lib/format";
import { getViewer } from "@/lib/auth";
import { publicUrl } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";
import { ButtonLink } from "@/components/ui/button";

type Params = { params: Promise<{ slug: string }> };

async function load(slug: string) {
  const supabase = await createClient();
  const { data: tp } = await supabase
    .from("technician_profiles")
    .select("id, user_id, display_name, business_name, headline, bio, experience, years_experience, photo_path, approval_status, colleges(short_name, name)")
    .eq("slug", slug)
    .maybeSingle();
  if (!tp) return null;
  const [services, portfolio, creds, links, areas, stats, reviews] = await Promise.all([
    supabase
      .from("services")
      .select("id, title, description, price_cents, price_type, duration_min, deposit_cents, prep_notes, service_categories(name, sort_order), service_addons(id, name, price_cents, duration_min, is_active)")
      .eq("technician_id", tp.id)
      .eq("is_active", true)
      .is("archived_at", null)
      .order("price_cents"),
    supabase
      .from("portfolio_items")
      .select("id, title, historical_price_cents, created_at, portfolio_images(storage_path, sort_order)")
      .eq("technician_id", tp.id)
      .eq("moderation_status", "approved")
      .order("created_at", { ascending: false }),
    supabase
      .from("credentials")
      .select("id, kind, title, issuing_authority, status")
      .eq("technician_id", tp.id)
      .eq("is_public", true)
      .in("status", ["self_reported", "verified"]),
    supabase.from("social_links").select("kind, url").eq("technician_id", tp.id),
    supabase.from("service_locations").select("id, kind, public_label").eq("technician_id", tp.id).eq("is_active", true),
    supabase.from("technician_stats").select("review_count, avg_rating, completed_bookings, student_verified, identity_verified").eq("technician_id", tp.id).maybeSingle(),
    supabase.from("public_reviews").select("id, rating, body, author_display, created_at, edited_at").eq("technician_id", tp.id).order("created_at", { ascending: false }).limit(20),
  ]);
  return {
    tp,
    services: services.data ?? [],
    portfolio: portfolio.data ?? [],
    creds: creds.data ?? [],
    links: links.data ?? [],
    areas: areas.data ?? [],
    stats: stats.data,
    reviews: reviews.data ?? [],
  };
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const data = await load(slug);
  if (!data) return { title: "Not found" };
  return {
    title: data.tp.display_name,
    description: data.tp.headline ?? undefined,
    robots: data.tp.approval_status === "approved" ? undefined : { index: false },
  };
}

/**
 * Desktop layout follows the number of photos so there are never empty cells:
 * 1 wide · 2 side by side · 3–5 a large lead photo with smaller tiles.
 * On phones it's always a swipeable row.
 */
const DESKTOP_TILES: Record<number, string[]> = {
  1: ["md:col-span-4 md:row-span-2"],
  2: ["md:col-span-2 md:row-span-2", "md:col-span-2 md:row-span-2"],
  3: ["md:col-span-2 md:row-span-2", "md:col-span-2", "md:col-span-2"],
  4: ["md:col-span-2 md:row-span-2", "md:col-span-2", "", ""],
  5: ["md:col-span-2 md:row-span-2", "", "", "", ""],
};

function Gallery({ photos }: { photos: { path: string; alt: string }[] }) {
  const tiles = DESKTOP_TILES[photos.length] ?? DESKTOP_TILES[5]!;
  return (
    <section aria-label="Recent work" className="-mx-4 md:mx-0">
      <div
        className="flex snap-x snap-mandatory gap-2 overflow-x-auto px-4 md:grid md:h-[440px] md:grid-cols-4 md:grid-rows-2 md:overflow-hidden md:rounded-card md:px-0"
        style={{ scrollbarWidth: "none" }}
      >
        {photos.map((ph, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={ph.path}
            src={publicUrl("portfolio", ph.path) ?? ""}
            alt={ph.alt}
            className={`aspect-[4/5] w-[78%] shrink-0 snap-start rounded-card object-cover md:aspect-auto md:h-full md:w-full md:rounded-none ${photos.length === 1 ? "w-full" : ""} ${tiles[i] ?? ""}`}
          />
        ))}
      </div>
    </section>
  );
}

const SOCIAL_ICON = { instagram: AtSign, tiktok: Music2, website: Globe, other: Globe } as const;
const SOCIAL_LABEL = { instagram: "Instagram", tiktok: "TikTok", website: "Website", other: "Link" } as const;

export default async function TechnicianProfilePage({ params }: Params) {
  const { slug } = await params;
  const data = await load(slug);
  if (!data) notFound();
  const { tp, services, portfolio, creds, links, areas, stats, reviews } = data;
  const viewer = await getViewer();
  const isOwner = viewer?.id === tp.user_id;
  const saved = (await getFavoriteIds(viewer?.id)).has(tp.id);
  if (tp.approval_status === "approved" && !isOwner) await track("profile_viewed", { technician_id: tp.id }, viewer?.id);
  const live = tp.approval_status === "approved";
  const college = tp.colleges as unknown as { short_name: string | null; name: string } | null;
  const photos = portfolio.flatMap((p) =>
    (p.portfolio_images as { storage_path: string; sort_order: number }[])
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((img) => ({ ...img, item: p })),
  );
  const fromPrice = services.length ? Math.min(...services.map((s) => s.price_cents)) : null;
  const reviewCount = Number(stats?.review_count ?? 0);
  const supabase = await createClient();
  const [{ data: bookable }, { data: policy }] = await Promise.all([
    supabase.rpc("is_technician_bookable", { p_technician_id: tp.id }),
    supabase.rpc("effective_cancellation_policy", { p_technician_id: tp.id }).maybeSingle(),
  ]);
  const canBook = live && !isOwner && Boolean(bookable) && services.length > 0;
  const policyHours = (policy as { free_until_hours?: number } | null)?.free_until_hours ?? 24;

  return (
    <article className="flex flex-col gap-8">
      {!live ? (
        <p role="status" className="rounded-card border border-info/30 bg-[#E3ECF3] px-4 py-3 text-sm text-[#2D4F69]">
          {isOwner
            ? "Preview — this is how clients will see your profile once it's approved. Only you and Pretty Please staff can see it now."
            : "This profile isn't public yet."}
        </p>
      ) : null}

      {/* Work first: the photos are what clients come for. */}
      {photos.length ? <Gallery photos={photos.slice(0, 5).map((ph) => ({ path: ph.storage_path, alt: ph.item.title ?? `Work by ${tp.display_name}` }))} /> : null}

      <div className="grid gap-10 lg:grid-cols-[1fr_340px]">
        <div className="flex min-w-0 flex-col gap-10">
          <header className="flex items-start gap-4">
            <Avatar path={tp.photo_path} name={tp.display_name} size={72} />
            <div className="min-w-0 flex-1">
              <h1 className="font-display text-[28px] font-semibold leading-tight tracking-[-0.02em] md:text-[34px]">{tp.display_name}</h1>
              {tp.headline ? <p className="mt-0.5 text-[17px] text-ink">{tp.headline}</p> : null}
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
                {areas[0] ? (
                  <span className="inline-flex items-center gap-1">
                    <MapPin aria-hidden className="size-4" />
                    {areas[0].public_label}
                  </span>
                ) : null}
                {college ? <span>{college.short_name ?? college.name}</span> : null}
                {tp.years_experience ? <span>{tp.years_experience} yrs experience</span> : null}
                {reviewCount > 0 ? (
                  <span className="inline-flex items-center gap-1 text-ink">
                    <Star aria-hidden className="size-4 fill-current" />
                    {Number(stats!.avg_rating).toFixed(1)} · {reviewCount} {reviewCount === 1 ? "review" : "reviews"}
                  </span>
                ) : (
                  <span>New on Pretty Please</span>
                )}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {stats?.identity_verified ? <VerificationBadgeChip kind="identity" /> : null}
                {creds.some((c) => c.status === "verified") ? <VerificationBadgeChip kind="license" /> : null}
                {!creds.some((c) => c.status === "verified") && creds.length ? <VerificationBadgeChip kind="license_self_reported" /> : null}
                {stats?.student_verified ? <VerificationBadgeChip kind="student" /> : null}
              </div>
            </div>
            {live && !isOwner ? (
              <FavoriteButton technicianId={tp.id} name={tp.display_name} initial={saved} signedIn={Boolean(viewer)} next={`/t/${slug}`} />
            ) : null}
          </header>

          {tp.bio ? (
            <section aria-labelledby="about-title">
              <h2 id="about-title" className="mb-2 text-xl font-semibold">About</h2>
              <p className="max-w-[65ch] whitespace-pre-line text-[16px] leading-relaxed text-ink">{tp.bio}</p>
              {tp.experience ? <p className="mt-3 max-w-[65ch] whitespace-pre-line text-[15px] leading-relaxed text-ink-muted">{tp.experience}</p> : null}
            </section>
          ) : null}

          <section aria-labelledby="services-title">
            <h2 id="services-title" className="mb-3 text-xl font-semibold">Services</h2>
            {services.length ? (
              <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
                {services.map((s) => {
                  const addons = (s.service_addons as { id: string; name: string; price_cents: number; duration_min: number; is_active: boolean }[]).filter((a) => a.is_active);
                  return (
                    <li key={s.id} className="px-4 py-4 md:px-5">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <h3 className="font-medium">{s.title}</h3>
                          <p className="mt-0.5 inline-flex items-center gap-1 text-sm text-ink-muted">
                            <Clock aria-hidden className="size-3.5" />
                            {formatDuration(s.duration_min)}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1.5">
                          <p className="text-right font-semibold">{formatPrice(s.price_cents, s.price_type as PriceType)}</p>
                          {canBook ? (
                            <Link href={`/book/${slug}?service=${s.id}`} className="inline-flex min-h-9 items-center rounded-none border border-line px-3 text-sm font-medium hover:border-blush-strong" aria-label={`Book ${s.title}`}>
                              Book
                            </Link>
                          ) : null}
                        </div>
                      </div>
                      {s.description ? <p className="mt-2 text-sm leading-relaxed text-ink">{s.description}</p> : null}
                      {addons.length ? (
                        <ul className="mt-2 flex flex-wrap gap-1.5">
                          {addons.map((a) => (
                            <li key={a.id} className="rounded-none bg-surface-muted px-2.5 py-1 text-xs text-ink">
                              {a.name} +{formatCents(a.price_cents)}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      {s.deposit_cents ? <p className="mt-2 text-xs text-ink-muted">{formatCents(s.deposit_cents)} deposit to book</p> : null}
                      {s.prep_notes ? <p className="mt-1 text-xs text-ink-muted">Before you come: {s.prep_notes}</p> : null}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-ink-muted">No services listed yet.</p>
            )}
          </section>

          {portfolio.length ? (
            <section aria-labelledby="work-title">
              <h2 id="work-title" className="mb-3 text-xl font-semibold">Portfolio</h2>
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {portfolio.map((p) => {
                  const img = (p.portfolio_images as { storage_path: string; sort_order: number }[]).sort((a, b) => a.sort_order - b.sort_order)[0];
                  return (
                    <li key={p.id}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={publicUrl("portfolio", img?.storage_path) ?? ""} alt={p.title ?? `Work by ${tp.display_name}`} loading="lazy" className="aspect-[4/5] w-full rounded-card object-cover" />
                      {p.title ? <p className="mt-1.5 truncate text-sm font-medium">{p.title}</p> : null}
                      {p.historical_price_cents != null ? <p className="text-xs text-ink-muted">Price for this set: {formatCents(p.historical_price_cents)}</p> : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          <section aria-labelledby="reviews-title">
            <h2 id="reviews-title" className="mb-3 text-xl font-semibold">Reviews</h2>
            {reviews.length ? (
              <ul className="flex flex-col gap-4">
                {reviews.map((r) => (
                  <li key={r.id} className="rounded-card border border-line bg-surface p-4">
                    <p className="text-sm font-medium">{r.author_display}</p>
                    <p className="mt-1 text-sm"><span aria-hidden>{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</span><span className="sr-only">{r.rating} out of 5 stars</span></p>
                    {r.body ? <p className="mt-2 text-[15px] leading-relaxed">{r.body}</p> : null}
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                        <VerificationBadgeChip kind="booking" />
                        {formatDate(r.created_at)}{r.edited_at ? " · edited" : ""}
                      </span>
                      {viewer && !isOwner ? (
                        <Link href={`/report?type=review&id=${r.id}`} className="inline-flex min-h-9 items-center text-xs text-ink-muted underline-offset-4 hover:underline">
                          Report
                        </Link>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ink-muted">No reviews yet. Reviews come only from completed Pretty Please appointments.</p>
            )}
          </section>
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-card border border-line bg-surface p-5">
            {fromPrice !== null ? (
              <p className="text-lg">
                <span className="text-ink-muted">From </span>
                <span className="font-semibold">{formatCents(fromPrice)}</span>
              </p>
            ) : null}
            {canBook ? (
              <>
                <ButtonLink href={`/book/${slug}`} size="lg" className="mt-3 w-full">
                  Request a booking
                </ButtonLink>
                <ButtonLink href={`/inbox/new?technician=${tp.id}`} variant="secondary" className="mt-2 w-full">
                  Message {tp.display_name.split(" ")[0]}
                </ButtonLink>
                <p className="mt-2 text-xs text-ink-muted">
                  {tp.display_name} confirms each request. Free cancellation until {policyHours} hours before.
                </p>
              </>
            ) : (
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                {isOwner ? "This is your profile. Clients book from here." : "Not taking bookings right now."}
              </p>
            )}
          </div>
          {areas.length ? (
            <div className="rounded-card border border-line bg-surface p-5">
              <h2 className="mb-2 font-semibold">Where</h2>
              <ul className="flex flex-col gap-1.5 text-sm">
                {areas.map((a) => (
                  <li key={a.id}>
                    {a.public_label} <span className="text-ink-muted">· {LOCATION_KIND_LABEL[a.kind as keyof typeof LOCATION_KIND_LABEL]}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-ink-muted">The exact address is shared after a booking is confirmed.</p>
            </div>
          ) : null}
          {creds.length ? (
            <div className="rounded-card border border-line bg-surface p-5">
              <h2 className="mb-2 font-semibold">Credentials</h2>
              <ul className="flex flex-col gap-2 text-sm">
                {creds.map((c) => (
                  <li key={c.id}>
                    <p className="font-medium">{c.title}</p>
                    <p className="text-xs text-ink-muted">
                      {c.issuing_authority ? `${c.issuing_authority} · ` : ""}
                      {c.status === "verified" ? "Verified by Pretty Please" : "Self-reported, not yet checked"}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {links.length ? (
            <ul className="flex flex-wrap gap-2">
              {links.map((l) => {
                const kind = l.kind as keyof typeof SOCIAL_ICON;
                const Icon = SOCIAL_ICON[kind];
                return (
                  <li key={l.url}>
                    <a href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-11 items-center gap-2 rounded-none border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-muted">
                      <Icon aria-hidden className="size-4" />
                      {SOCIAL_LABEL[kind]}
                    </a>
                  </li>
                );
              })}
            </ul>
          ) : null}
          {live && !isOwner ? (
            <Link
              href={`/report?type=technician&id=${tp.id}`}
              className="inline-flex min-h-11 items-center gap-2 self-start rounded-none px-2 text-sm text-ink-muted hover:text-ink"
            >
              <Flag aria-hidden className="size-4" />
              Report this profile
            </Link>
          ) : null}
        </aside>
      </div>
      {canBook ? <div aria-hidden className="h-12 lg:hidden" /> : null}
      {canBook ? (
        <div className="fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-30 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur lg:hidden">
          <div className="mx-auto flex max-w-xl items-center justify-between gap-3">
            <p className="text-sm">{fromPrice !== null ? <><span className="text-ink-muted">From </span><span className="font-semibold">{formatCents(fromPrice)}</span></> : null}</p>
            <ButtonLink href={`/book/${slug}`}>Request a booking</ButtonLink>
          </div>
        </div>
      ) : null}
    </article>
  );
}
