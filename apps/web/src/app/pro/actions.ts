"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  credentialSchema,
  fieldErrors,
  locationSchema,
  normalizeSocial,
  portfolioItemSchema,
  serviceSchema,
  technicianProfileSchema,
  parseTimeOff,
  validateHours,
  type HoursBlock,
} from "@pp/core";
import type { FormState } from "@/components/forms/fields";
import { requireViewer } from "@/lib/auth";
import { getMyTechnician } from "@/lib/pro";
import { extensionFor, IMAGE_TYPES, MAX_DOCUMENT_BYTES, MAX_IMAGE_BYTES } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";

const text = (fd: FormData, key: string) => String(fd.get(key) ?? "");
const SAVE_FAILED = "We couldn't save that. Try again.";

async function me() {
  const viewer = await requireViewer("/pro");
  const tech = await getMyTechnician(viewer.id);
  if (!tech) redirect("/onboarding/pro");
  return { viewer, tech, supabase: await createClient() };
}

function refresh() {
  revalidatePath("/pro", "layout");
  revalidatePath("/t/[slug]", "page");
}

function checkImage(file: unknown): File | string {
  if (!(file instanceof File) || file.size === 0) return "Choose a photo";
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) return "Use a JPEG, PNG or WebP photo";
  if (file.size > MAX_IMAGE_BYTES) return "That photo is over 5 MB. Try a smaller one.";
  return file;
}

// Profile ------------------------------------------------------------------------------------

export async function uploadProfilePhoto(_prev: FormState, fd: FormData): Promise<FormState> {
  const { viewer, tech, supabase } = await me();
  const file = checkImage(fd.get("photo"));
  if (typeof file === "string") return { error: file };
  const path = `${viewer.id}/profile-${randomUUID()}.${extensionFor(file.type)}`;
  const { error } = await supabase.storage.from("avatars").upload(path, file, { contentType: file.type });
  if (error) return { error: "The photo didn't upload. Try again." };
  const { error: dbError } = await supabase.from("technician_profiles").update({ photo_path: path }).eq("id", tech.id);
  if (dbError) return { error: SAVE_FAILED };
  if (tech.photoPath) await supabase.storage.from("avatars").remove([tech.photoPath]);
  refresh();
  return { notice: "Photo updated." };
}

export async function updateProfile(_prev: FormState, fd: FormData): Promise<FormState> {
  const { tech, supabase } = await me();
  const values = Object.fromEntries(
    ["displayName", "businessName", "headline", "bio", "experience", "yearsExperience", "collegeId", "gradYear", "major", "academicYear", "slug", "instagram", "tiktok", "website"].map(
      (k) => [k, text(fd, k)],
    ),
  );
  const parsed = technicianProfileSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values, error: "Check the highlighted fields." };
  const d = parsed.data;

  const { error } = await supabase
    .from("technician_profiles")
    .update({
      display_name: d.displayName,
      business_name: d.businessName,
      headline: d.headline,
      bio: d.bio,
      experience: d.experience,
      years_experience: d.yearsExperience,
      college_id: d.collegeId,
      grad_year: d.gradYear,
      major: d.major,
      academic_year: d.academicYear,
      slug: d.slug,
    })
    .eq("id", tech.id);
  if (error) {
    if (error.code === "23505") return { fieldErrors: { slug: "That address is taken. Try another." }, values };
    return { error: SAVE_FAILED, values };
  }

  const links = (["instagram", "tiktok", "website"] as const)
    .map((kind) => ({ kind, url: normalizeSocial(kind, d[kind]) }))
    .filter((l): l is { kind: "instagram" | "tiktok" | "website"; url: string } => Boolean(l.url));
  await supabase.from("social_links").delete().eq("technician_id", tech.id);
  if (links.length) {
    const { error: linkError } = await supabase.from("social_links").insert(links.map((l) => ({ ...l, technician_id: tech.id })));
    if (linkError) return { error: "Your profile saved, but a social link didn't. Check the links and save again.", values };
  }
  refresh();
  redirect("/pro/profile?saved=profile");
}

// Service areas ----------------------------------------------------------------------------------

export async function addLocation(_prev: FormState, fd: FormData): Promise<FormState> {
  const { tech, supabase } = await me();
  const values = Object.fromEntries(
    ["kind", "publicLabel", "collegeId", "line1", "line2", "city", "postalCode", "accessNotes"].map((k) => [k, text(fd, k)]),
  );
  const parsed = locationSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  const d = parsed.data;

  // Without a geocoder yet, an area tied to a campus uses the campus's coordinates
  // (rounded again in the database) so distance sorting works.
  let lat: number | null = null;
  let lng: number | null = null;
  if (d.collegeId) {
    const { data: college } = await supabase.from("colleges").select("lat, lng").eq("id", d.collegeId).maybeSingle();
    lat = college?.lat ?? null;
    lng = college?.lng ?? null;
  }
  const { data: loc, error } = await supabase
    .from("service_locations")
    .insert({ technician_id: tech.id, kind: d.kind, public_label: d.publicLabel, college_id: d.collegeId, public_lat: lat, public_lng: lng })
    .select("id")
    .single();
  if (error || !loc) return { error: SAVE_FAILED, values };
  if (d.line1) {
    const { error: addrError } = await supabase.from("private_addresses").insert({
      location_id: loc.id,
      line1: d.line1,
      line2: d.line2 || null,
      city: d.city,
      postal_code: d.postalCode,
      access_notes: d.accessNotes || null,
    });
    if (addrError) return { error: "The area saved, but the address didn't. Remove the area and add it again.", values };
  }
  refresh();
  return { notice: "Area added." };
}

export async function removeLocation(id: string) {
  const { tech, supabase } = await me();
  // Kept, not deleted: past bookings still point at it.
  await supabase.from("service_locations").update({ is_active: false }).eq("id", id).eq("technician_id", tech.id);
  refresh();
}

// Optional license / credentials --------------------------------------------------------------------

export async function addCredential(_prev: FormState, fd: FormData): Promise<FormState> {
  const { viewer, tech, supabase } = await me();
  const values = Object.fromEntries(["kind", "title", "licenseType", "issuingAuthority", "licenseNumber", "expiresOn"].map((k) => [k, text(fd, k)]));
  const parsed = credentialSchema.safeParse({ ...values, isPublic: fd.get("isPublic") === "on" });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  const d = parsed.data;

  let documentPath: string | null = null;
  const doc = fd.get("document");
  if (doc instanceof File && doc.size > 0) {
    if (![...IMAGE_TYPES, "application/pdf"].includes(doc.type)) return { fieldErrors: { document: "Use a PDF or a photo" }, values };
    if (doc.size > MAX_DOCUMENT_BYTES) return { fieldErrors: { document: "Use a file under 10 MB" }, values };
    documentPath = `${viewer.id}/credential-${randomUUID()}.${extensionFor(doc.type)}`;
    const { error } = await supabase.storage.from("credentials").upload(documentPath, doc, { contentType: doc.type });
    if (error) return { error: "The document didn't upload. Try again.", values };
  }
  const { error } = await supabase.from("credentials").insert({
    technician_id: tech.id,
    kind: d.kind,
    title: d.title,
    license_type: d.licenseType,
    issuing_authority: d.issuingAuthority,
    license_number: d.licenseNumber,
    expires_on: d.expiresOn,
    document_path: documentPath,
    is_public: d.isPublic,
  });
  if (error) return { error: SAVE_FAILED, values };
  refresh();
  return { notice: "Added. It shows as “License on file” until we review it." };
}

export async function deleteCredential(id: string) {
  const { tech, supabase } = await me();
  const { data } = await supabase.from("credentials").select("document_path").eq("id", id).eq("technician_id", tech.id).maybeSingle();
  await supabase.from("credentials").delete().eq("id", id).eq("technician_id", tech.id);
  if (data?.document_path) await supabase.storage.from("credentials").remove([data.document_path]);
  refresh();
}

// Services ----------------------------------------------------------------------------------------------

export async function saveService(serviceId: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  const { tech, supabase } = await me();
  const values = Object.fromEntries(
    ["categoryId", "title", "description", "price", "priceType", "durationMin", "bufferMin", "deposit", "prepNotes", "addons"].map((k) => [k, text(fd, k)]),
  );
  let addons: unknown = [];
  try {
    addons = JSON.parse(values.addons || "[]");
  } catch {
    return { error: "Add-ons couldn't be read. Reload the page and try again.", values };
  }
  values.isActive = fd.get("isActive") === "on" ? "on" : "off";
  const parsed = serviceSchema.safeParse({ ...values, isActive: values.isActive === "on", addons });
  if (!parsed.success) {
    const errors = fieldErrors(parsed.error);
    const addonIssue = parsed.error.issues.find((i) => i.path[0] === "addons");
    if (addonIssue) errors.addons = `Add-on ${Number(addonIssue.path[1] ?? 0) + 1}: ${addonIssue.message}`;
    return { fieldErrors: errors, values, error: "Check the highlighted fields." };
  }
  const d = parsed.data;
  const row = {
    technician_id: tech.id,
    category_id: d.categoryId,
    title: d.title,
    description: d.description,
    price_cents: d.price!,
    price_type: d.priceType,
    duration_min: d.durationMin,
    buffer_min: d.bufferMin,
    deposit_cents: d.deposit ?? 0,
    prep_notes: d.prepNotes,
    is_active: d.isActive,
  };

  let id = serviceId;
  if (id) {
    const { error } = await supabase.from("services").update(row).eq("id", id).eq("technician_id", tech.id);
    if (error) return { error: SAVE_FAILED, values };
  } else {
    const { data, error } = await supabase.from("services").insert(row).select("id").single();
    if (error || !data) return { error: SAVE_FAILED, values };
    id = data.id;
  }

  // Add-ons: update kept ones, add new ones, remove the rest. Existing bookings keep
  // their own copy of what was agreed, so removing an add-on never changes them.
  const { data: existing } = await supabase.from("service_addons").select("id").eq("service_id", id);
  const keep = new Set(d.addons.map((a) => a.id).filter(Boolean));
  const removed = (existing ?? []).map((a) => a.id).filter((x) => !keep.has(x));
  if (removed.length) await supabase.from("service_addons").delete().in("id", removed);
  for (const a of d.addons) {
    const addon = { service_id: id, name: a.name, price_cents: a.price!, duration_min: a.minutes, is_active: true };
    const { error } = a.id
      ? await supabase.from("service_addons").update(addon).eq("id", a.id).eq("service_id", id!)
      : await supabase.from("service_addons").insert(addon);
    if (error) return { error: "The service saved, but an add-on didn't. Open it and save again.", values };
  }
  refresh();
  redirect(`/pro/services?saved=${serviceId ? "updated" : "added"}`);
}

export async function setServiceActive(id: string, active: boolean) {
  const { tech, supabase } = await me();
  await supabase.from("services").update({ is_active: active }).eq("id", id).eq("technician_id", tech.id);
  refresh();
}

/** Removes a service from your menu but keeps its history for past bookings. */
export async function archiveService(id: string) {
  const { tech, supabase } = await me();
  await supabase
    .from("services")
    .update({ is_active: false, archived_at: new Date().toISOString() })
    .eq("id", id)
    .eq("technician_id", tech.id);
  refresh();
  redirect("/pro/services?saved=removed");
}

// Portfolio ------------------------------------------------------------------------------------------------

export async function uploadPortfolio(_prev: FormState, fd: FormData): Promise<FormState> {
  const { viewer, tech, supabase } = await me();
  const values = { title: text(fd, "title"), categoryId: text(fd, "categoryId"), serviceId: text(fd, "serviceId"), price: text(fd, "price") };
  const parsed = portfolioItemSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  const files = fd.getAll("photos").map(checkImage);
  if (files.length === 0) return { fieldErrors: { photos: "Choose at least one photo" }, values };
  if (files.length > 6) return { fieldErrors: { photos: "Up to 6 photos per post" }, values };
  const bad = files.find((f) => typeof f === "string");
  if (bad) return { fieldErrors: { photos: bad as string }, values };

  const itemId = randomUUID();
  const uploaded: string[] = [];
  for (const [i, f] of (files as File[]).entries()) {
    const path = `${viewer.id}/portfolio/${itemId}/${i}-${randomUUID().slice(0, 8)}.${extensionFor(f.type)}`;
    const { error } = await supabase.storage.from("portfolio").upload(path, f, { contentType: f.type });
    if (error) {
      if (uploaded.length) await supabase.storage.from("portfolio").remove(uploaded);
      return { error: "A photo didn't upload. Try again.", values };
    }
    uploaded.push(path);
  }
  const d = parsed.data;
  const { error } = await supabase.from("portfolio_items").insert({
    id: itemId,
    technician_id: tech.id,
    title: d.title,
    category_id: d.categoryId,
    service_id: d.serviceId,
    historical_price_cents: d.price,
  });
  const { error: imgError } = error
    ? { error }
    : await supabase.from("portfolio_images").insert(uploaded.map((storage_path, sort_order) => ({ portfolio_item_id: itemId, storage_path, sort_order })));
  if (error || imgError) {
    await supabase.storage.from("portfolio").remove(uploaded);
    await supabase.from("portfolio_items").delete().eq("id", itemId);
    return { error: SAVE_FAILED, values };
  }
  refresh();
  return { notice: uploaded.length === 1 ? "Photo added to your portfolio." : `${uploaded.length} photos added to your portfolio.` };
}

export async function deletePortfolioItem(id: string) {
  const { tech, supabase } = await me();
  const { data: images } = await supabase.from("portfolio_images").select("storage_path").eq("portfolio_item_id", id);
  const { error } = await supabase.from("portfolio_items").delete().eq("id", id).eq("technician_id", tech.id);
  if (!error && images?.length) await supabase.storage.from("portfolio").remove(images.map((i) => i.storage_path));
  refresh();
}

// Weekly hours --------------------------------------------------------------------------------------------------

export async function saveHours(_prev: FormState, fd: FormData): Promise<FormState> {
  const { tech, supabase } = await me();
  let blocks: HoursBlock[];
  try {
    blocks = JSON.parse(text(fd, "blocks") || "[]");
  } catch {
    return { error: "Your hours couldn't be read. Reload the page and try again." };
  }
  const problem = validateHours(blocks);
  if (problem) return { error: problem };
  const minNotice = Number(text(fd, "minNotice"));
  const maxAdvance = Number(text(fd, "maxAdvance"));
  const buffer = Number(text(fd, "buffer"));
  if (![minNotice, maxAdvance, buffer].every(Number.isFinite)) return { error: "Check your booking settings." };
  const policyId = text(fd, "policy") || null;
  const bookingMode = text(fd, "bookingMode") === "instant" ? "instant" : "request";

  const { error } = await supabase.rpc("set_my_weekly_hours", { p_blocks: blocks });
  if (error) return { error: error.code === "23P01" ? "Two blocks on the same day overlap." : SAVE_FAILED };
  const { error: settingsError } = await supabase
    .from("technician_profiles")
    .update({ min_notice_minutes: minNotice, max_advance_days: maxAdvance, buffer_minutes: buffer, cancellation_policy_id: policyId, booking_mode: bookingMode })
    .eq("id", tech.id);
  if (settingsError) return { error: "Your hours saved, but the booking settings didn't. Try again." };
  refresh();
  return { notice: "Hours saved." };
}

// Submit -------------------------------------------------------------------------------------------------------

export async function submitApplication(_prev: FormState): Promise<FormState> {
  const { supabase } = await me();
  const { error } = await supabase.rpc("submit_technician_application");
  if (error) {
    if (error.code === "23514") return { error: "A few steps are still open. Finish them, then submit." };
    if (error.code === "55000") return { error: "Your application is already with us." };
    return { error: "We couldn't submit your application. Try again." };
  }
  refresh();
  return { notice: "Submitted! We'll review your profile. Check back here for the result." };
}

// Time off and extra hours ---------------------------------------------------------------------------------------

export async function addTimeOff(_prev: FormState, fd: FormData): Promise<FormState> {
  const { tech, supabase } = await me();
  const values = Object.fromEntries(["kind", "startDate", "endDate", "startTime", "endTime", "note", "allDay"].map((k) => [k, text(fd, k)]));
  const parsed = parseTimeOff({ ...values, allDay: values.allDay === "on" } as Parameters<typeof parseTimeOff>[0], tech.timezone);
  if (!parsed.ok) return { fieldErrors: { [parsed.field]: parsed.message }, values };
  const { error } = await supabase.from("availability_exceptions").insert({
    technician_id: tech.id,
    kind: parsed.value.kind,
    starts_at: parsed.value.startsAt,
    ends_at: parsed.value.endsAt,
    note: parsed.value.note,
  });
  if (error) return { error: SAVE_FAILED, values };
  refresh();
  return { notice: parsed.value.kind === "blocked" ? "Time off added. Clients can't request those times." : "Extra hours added." };
}

export async function removeTimeOff(id: string): Promise<void> {
  const { tech, supabase } = await me();
  await supabase.from("availability_exceptions").delete().eq("id", id).eq("technician_id", tech.id);
  refresh();
}
