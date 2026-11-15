"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  categorySchema,
  collegeSchema,
  fieldErrors,
  platformSettingsSchema,
  reportDecisionSchema,
  REPORT_STATUS_LABEL,
  SETTING_KEYS,
  slugify,
  suspensionSchema,
} from "@pp/core";
import type { FormState } from "@/components/forms/fields";
import { requireViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

// Every action re-checks admin rights in the database (admin_* functions).

const DECISIONS = ["approved", "rejected", "under_review", "suspended"] as const;
type Decision = (typeof DECISIONS)[number];

export async function decideApplication(technicianId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  await requireViewer("/admin");
  const decision = String(fd.get("decision") ?? "") as Decision;
  const reason = String(fd.get("reason") ?? "").trim();
  if (!DECISIONS.includes(decision)) return { error: "Choose a decision." };
  if ((decision === "rejected" || decision === "suspended") && reason.length < 10) {
    return { fieldErrors: { reason: "Tell the technician what to change (at least a sentence)." }, values: { reason } };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_technician_status", {
    p_technician_id: technicianId,
    p_status: decision,
    p_reason: reason || null,
  });
  if (error) return { error: error.code === "42501" ? "Only admins can do that." : "That didn't save. Try again.", values: { reason } };
  revalidatePath("/admin/applications", "layout");
  revalidatePath("/t/[slug]", "page");
  redirect(`/admin/applications?done=${decision}`);
}

export async function reviewCredential(technicianId: string, credentialId: string, verified: boolean) {
  await requireViewer("/admin");
  const supabase = await createClient();
  await supabase.rpc("admin_review_credential", { p_credential_id: credentialId, p_verified: verified, p_note: null });
  revalidatePath(`/admin/applications/${technicianId}`);
}

// ---------------------------------------------------------------------------
// Milestone 4: accounts, reports, settings
// ---------------------------------------------------------------------------

/** Database errors from admin functions are written for people; pass them through. */
function dbMessage(error: { code?: string; message: string }): string {
  if (error.code === "42501") return error.message === "Admins only" || error.message === "Staff only" ? "Only admins can do that." : error.message + ".";
  if (error.code === "22023" || error.code === "P0002") return error.message + ".";
  if (error.code === "23505") return "That name or link is already used.";
  return "That didn't save. Try again.";
}

export async function setAccountSuspended(userId: string, suspend: boolean, _prev: FormState, fd: FormData): Promise<FormState> {
  await requireViewer("/admin");
  const reason = String(fd.get("reason") ?? "");
  if (suspend) {
    const parsed = suspensionSchema.safeParse({ reason });
    if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values: { reason } };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_account_suspended", {
    p_user_id: userId,
    p_suspended: suspend,
    p_reason: reason.trim() || null,
  });
  if (error) return { error: dbMessage(error), values: { reason } };
  revalidatePath("/admin", "layout");
  revalidatePath("/t/[slug]", "page");
  return { notice: suspend ? "Account suspended. Their profile is hidden and they can't book, message or report." : "Account restored." };
}

export async function updateReport(reportId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  await requireViewer("/admin");
  const values = { status: String(fd.get("status") ?? ""), note: String(fd.get("note") ?? "") };
  const parsed = reportDecisionSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_update_report", {
    p_report_id: reportId,
    p_status: parsed.data.status,
    p_note: parsed.data.note || null,
  });
  if (error) return { error: dbMessage(error), values };
  revalidatePath("/admin", "layout");
  // A closed report leaves the open list (and its card), so confirm at the top of the page.
  if (parsed.data.status === "resolved" || parsed.data.status === "dismissed") redirect(`/admin/reports?done=${parsed.data.status}`);
  return { notice: `Marked ${REPORT_STATUS_LABEL[parsed.data.status].toLowerCase()}.` };
}

export async function savePlatformSettings(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireViewer("/admin");
  const raw = {
    subscriptionEnforced: fd.get("subscriptionEnforced") === "on",
    subscriptionPrice: String(fd.get("subscriptionPrice") ?? ""),
    trialMonths: String(fd.get("trialMonths") ?? ""),
    reminderDays: String(fd.get("reminderDays") ?? ""),
    requestTtlHours: String(fd.get("requestTtlHours") ?? ""),
    paymentTtlHours: String(fd.get("paymentTtlHours") ?? ""),
    minNoticeMinutes: String(fd.get("minNoticeMinutes") ?? ""),
    cardPaymentsEnabled: fd.get("cardPaymentsEnabled") === "on",
    platformFeePercent: String(fd.get("platformFeePercent") ?? ""),
    processingFeePercent: String(fd.get("processingFeePercent") ?? ""),
    processingFeeFixed: String(fd.get("processingFeeFixed") ?? ""),
    graceDays: String(fd.get("graceDays") ?? ""),
  };
  const values = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, String(v)]));
  const parsed = platformSettingsSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  const supabase = await createClient();
  // Each setting is its own audited change; unchanged values are skipped by the database.
  for (const [field, key] of Object.entries(SETTING_KEYS) as [keyof typeof SETTING_KEYS, string][]) {
    const { error } = await supabase.rpc("admin_set_setting", { p_key: key, p_value: parsed.data[field] });
    if (error) return { error: dbMessage(error), values };
  }
  revalidatePath("/", "layout");
  return { notice: "Settings saved.", values };
}

export async function setDefaultCancellationPolicy(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireViewer("/admin");
  const id = String(fd.get("policyId") ?? "");
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_default_cancellation_policy", { p_policy_id: id });
  if (error) return { error: dbMessage(error) };
  revalidatePath("/admin/settings");
  return { notice: "Default policy saved.", values: { policyId: id } };
}

export async function saveCollege(collegeId: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  await requireViewer("/admin");
  const raw = {
    name: String(fd.get("name") ?? ""),
    shortName: String(fd.get("shortName") ?? ""),
    city: String(fd.get("city") ?? ""),
    state: String(fd.get("state") ?? ""),
    domains: String(fd.get("domains") ?? ""),
    lat: String(fd.get("lat") ?? ""),
    lng: String(fd.get("lng") ?? ""),
    isActive: fd.get("isActive") === "on",
  };
  const values = { ...raw, isActive: String(raw.isActive) };
  const parsed = collegeSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  const c = parsed.data;
  const row = {
    name: c.name,
    short_name: c.shortName,
    city: c.city,
    state: c.state,
    email_domains: c.domains,
    lat: c.lat,
    lng: c.lng,
    is_active: c.isActive,
  };
  const supabase = await createClient();
  const { error } = collegeId
    ? await supabase.from("colleges").update(row).eq("id", collegeId)
    : await supabase.from("colleges").insert({ ...row, slug: slugify(c.shortName ? `${c.shortName}-${c.state}` : c.name) });
  if (error) return { error: dbMessage(error), values };
  revalidatePath("/admin/settings/colleges");
  revalidatePath("/", "layout");
  redirect(`/admin/settings/colleges?saved=${encodeURIComponent(c.name)}`);
}

export async function saveCategory(categoryId: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  await requireViewer("/admin");
  const raw = { name: String(fd.get("name") ?? ""), sortOrder: String(fd.get("sortOrder") ?? ""), isActive: fd.get("isActive") === "on" };
  const values = { ...raw, isActive: String(raw.isActive) };
  const parsed = categorySchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  const { name, sortOrder, isActive } = parsed.data;
  const supabase = await createClient();
  const { error } = categoryId
    ? await supabase.from("service_categories").update({ name, sort_order: sortOrder, is_active: isActive }).eq("id", categoryId)
    : await supabase.from("service_categories").insert({ name, slug: slugify(name), icon: "sparkles", sort_order: sortOrder, is_active: isActive });
  if (error) return { error: dbMessage(error), values };
  revalidatePath("/", "layout");
  return categoryId ? { notice: "Saved.", values } : { notice: `Added ${name}.` };
}
