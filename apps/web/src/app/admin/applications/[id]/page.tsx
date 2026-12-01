import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, X } from "lucide-react";
import { clsx } from "clsx";
import { CHECKLIST_KEYS, formatDuration, formatPrice, formatTime, LOCATION_KIND_LABEL, WEEKDAYS, type PriceType } from "@pp/core";
import { reviewCredential } from "@/app/admin/actions";
import { DecisionForm } from "@/components/admin/decision-form";
import { InlineSubmit } from "@/components/forms/fields";
import { Avatar } from "@/components/pro/avatar";
import { BackLink } from "@/components/pro/back-link";
import { PageTitle } from "@/components/ui/states";
import { publicUrl } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Review application" };

const CHECK_LABEL = { photo: "Photo", about: "About", services: "Services", portfolio: "Portfolio", areas: "Areas", hours: "Hours" } as const;
const STATUS_LABEL: Record<string, string> = {
  draft: "Draft", submitted: "Submitted", under_review: "In review", approved: "Approved", rejected: "Changes requested", suspended: "Suspended",
};

export default async function ReviewApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: tp } = await supabase
    .from("technician_profiles")
    .select("id, user_id, display_name, business_name, headline, bio, experience, years_experience, photo_path, slug, approval_status, submitted_at, grad_year, major, colleges(name)")
    .eq("id", id)
    .maybeSingle();
  if (!tp) notFound();
  const [checklist, email, services, portfolio, areas, hours, creds, history] = await Promise.all([
    supabase.rpc("application_checklist", { p_technician_id: id }),
    supabase.rpc("admin_technician_contact", { p_technician_id: id }),
    supabase.from("services").select("id, title, price_cents, price_type, duration_min, is_active").eq("technician_id", id).is("archived_at", null),
    supabase.from("portfolio_items").select("id, title, portfolio_images(storage_path, sort_order)").eq("technician_id", id).order("created_at", { ascending: false }),
    supabase.from("service_locations").select("id, kind, public_label, private_addresses(city)").eq("technician_id", id).eq("is_active", true),
    supabase.from("availability_rules").select("weekday, start_time, end_time").eq("technician_id", id).order("weekday").order("start_time"),
    supabase.from("credentials").select("id, kind, title, issuing_authority, license_type, license_number, expires_on, status, document_path").eq("technician_id", id),
    supabase.from("technician_status_events").select("to_status, reason, created_at").eq("technician_id", id).order("created_at", { ascending: false }).limit(10),
  ]);
  // Private license documents open through short-lived signed links.
  const docLinks = new Map<string, string>();
  for (const c of creds.data ?? []) {
    if (!c.document_path) continue;
    const { data } = await supabase.storage.from("credentials").createSignedUrl(c.document_path, 600);
    if (data?.signedUrl) docLinks.set(c.id, data.signedUrl);
  }
  const check = (checklist.data ?? {}) as Record<string, boolean>;

  return (
    <div className="flex flex-col gap-8">
      <div>
        <BackLink href="/admin/applications">Applications</BackLink>
        <div className="flex items-center gap-4">
          <Avatar path={tp.photo_path} name={tp.display_name} size={64} />
          <div className="min-w-0">
            <PageTitle title={tp.display_name} subtitle={`${STATUS_LABEL[tp.approval_status]}${email.data ? ` · ${email.data}` : ""}`} />
          </div>
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium">
          <Link href={`/t/${tp.slug}`} className="text-blush-strong underline underline-offset-4">
            Open their profile page
          </Link>
          <Link href={`/admin/users/${tp.user_id}`} className="text-blush-strong underline underline-offset-4">
            Open their account
          </Link>
        </div>
      </div>

      <div className="grid gap-8 xl:grid-cols-[1fr_360px]">
        <div className="flex min-w-0 flex-col gap-6">
          <section aria-label="Checklist" className="flex flex-wrap gap-2">
            {CHECKLIST_KEYS.map((k) => (
              <span key={k} className={clsx("inline-flex items-center gap-1 rounded-none px-3 py-1 text-sm", check[k] ? "bg-[#E4F0E8] text-[#2C5A40]" : "bg-[#FBEDEF] text-[#8A2635]")}>
                {check[k] ? <Check aria-hidden className="size-3.5" /> : <X aria-hidden className="size-3.5" />}
                {CHECK_LABEL[k]}
              </span>
            ))}
          </section>

          <section className="rounded-card border border-line bg-surface p-5">
            <h2 className="mb-2 font-semibold">About</h2>
            <p className="text-sm text-ink-muted">{tp.headline ?? "No specialty"}{tp.business_name ? ` · ${tp.business_name}` : ""}{tp.years_experience ? ` · ${tp.years_experience} yrs` : ""}</p>
            <p className="mt-2 whitespace-pre-line text-[15px] leading-relaxed">{tp.bio ?? "No bio yet."}</p>
            {tp.experience ? <p className="mt-2 whitespace-pre-line text-sm text-ink-muted">{tp.experience}</p> : null}
          </section>

          <section className="rounded-card border border-line bg-surface p-5">
            <h2 className="mb-3 font-semibold">Portfolio</h2>
            {portfolio.data?.length ? (
              <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {portfolio.data.flatMap((p) =>
                  (p.portfolio_images as { storage_path: string; sort_order: number }[]).map((img) => (
                    <li key={img.storage_path}>
                      <a href={publicUrl("portfolio", img.storage_path) ?? "#"} target="_blank" rel="noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={publicUrl("portfolio", img.storage_path) ?? ""} alt={p.title ?? ""} className="aspect-square w-full rounded-lg object-cover" />
                      </a>
                    </li>
                  )),
                )}
              </ul>
            ) : (
              <p className="text-sm text-ink-muted">No photos.</p>
            )}
          </section>

          <section className="rounded-card border border-line bg-surface p-5">
            <h2 className="mb-2 font-semibold">Services</h2>
            <ul className="flex flex-col gap-1 text-sm">
              {(services.data ?? []).map((s) => (
                <li key={s.id}>
                  {s.title} — {formatPrice(s.price_cents, s.price_type as PriceType)}, {formatDuration(s.duration_min)}
                  {s.is_active ? "" : " (paused)"}
                </li>
              ))}
              {!services.data?.length ? <li className="text-ink-muted">None.</li> : null}
            </ul>
          </section>

          <section className="grid gap-6 rounded-card border border-line bg-surface p-5 sm:grid-cols-2">
            <div>
              <h2 className="mb-2 font-semibold">Areas</h2>
              <ul className="flex flex-col gap-1 text-sm">
                {(areas.data ?? []).map((a) => {
                  const addr = a.private_addresses as unknown as { city: string } | { city: string }[] | null;
                  const city = Array.isArray(addr) ? addr[0]?.city : addr?.city;
                  return (
                    <li key={a.id}>
                      {a.public_label} · {LOCATION_KIND_LABEL[a.kind as keyof typeof LOCATION_KIND_LABEL]}
                      {city ? ` · address in ${city}` : ""}
                    </li>
                  );
                })}
              </ul>
            </div>
            <div>
              <h2 className="mb-2 font-semibold">Hours</h2>
              <ul className="flex flex-col gap-1 text-sm">
                {(hours.data ?? []).map((h, i) => (
                  <li key={i}>
                    {WEEKDAYS[h.weekday]}: {formatTime(h.start_time.slice(0, 5))}–{formatTime(h.end_time.slice(0, 5))}
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className="rounded-card border border-line bg-surface p-5">
            <h2 className="mb-1 font-semibold">License or certificates</h2>
            <p className="mb-3 text-sm text-ink-muted">Optional. Verify only after checking the number in the state license lookup.</p>
            {creds.data?.length ? (
              <ul className="flex flex-col gap-3">
                {creds.data.map((c) => (
                  <li key={c.id} className="rounded-xl border border-line p-3 text-sm">
                    <p className="font-medium">{c.title}</p>
                    <p className="text-ink-muted">
                      {[c.issuing_authority, c.license_type, c.license_number && `No. ${c.license_number}`, c.expires_on && `expires ${c.expires_on}`].filter(Boolean).join(" · ")}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="text-ink-muted">{c.status === "verified" ? "Verified" : c.status === "rejected" ? "Not verified" : "Not reviewed"}</span>
                      {docLinks.get(c.id) ? (
                        <a href={docLinks.get(c.id)} target="_blank" rel="noreferrer" className="font-medium text-blush-strong underline underline-offset-4">
                          View document
                        </a>
                      ) : null}
                      <form action={reviewCredential.bind(null, id, c.id, true)}>
                        <InlineSubmit className="border border-line hover:bg-surface-muted">Mark verified</InlineSubmit>
                      </form>
                      <form action={reviewCredential.bind(null, id, c.id, false)}>
                        <InlineSubmit className="text-danger hover:bg-[#FBEDEF]">Can&apos;t verify</InlineSubmit>
                      </form>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-muted">None added.</p>
            )}
          </section>
        </div>

        <aside className="flex flex-col gap-6 xl:sticky xl:top-6 xl:self-start">
          <section className="rounded-card border border-line bg-surface p-5">
            <h2 className="mb-3 font-semibold">Decision</h2>
            {tp.approval_status === "draft" ? (
              <p className="text-sm text-ink-muted">They haven&apos;t submitted yet.</p>
            ) : (
              <DecisionForm technicianId={id} status={tp.approval_status} />
            )}
          </section>
          <section className="rounded-card border border-line bg-surface p-5">
            <h2 className="mb-2 font-semibold">History</h2>
            <ul className="flex flex-col gap-2 text-sm">
              {(history.data ?? []).map((h, i) => (
                <li key={i}>
                  <span className="font-medium">{STATUS_LABEL[h.to_status]}</span>{" "}
                  <span className="text-ink-muted">{new Date(h.created_at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
                  {h.reason ? <p className="text-ink-muted">“{h.reason}”</p> : null}
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
