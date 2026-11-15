"use server";

import { track } from "@/lib/analytics";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/forms/fields";
import { requireViewer } from "@/lib/auth";
import { processRefunds } from "@/lib/payments";
import { stripeConfigured } from "@/lib/stripe";
import { createClient } from "@/lib/supabase/server";

const USER_FACING = new Set(["PP409", "22023", "P0002", "42501", "55000", "54000", "23505"]);

function message(error: { code?: string; message: string }): string {
  if (error.code && USER_FACING.has(error.code)) {
    const m = error.message.replace(/\.$/, "");
    return `${m}.`;
  }
  console.error("booking action", error.code, error.message);
  return "Something went wrong. Try again.";
}

type Side = "customer" | "technician";

/** After a change, reload the booking with a confirmation banner. */
function done(id: string, side: Side, key: string): never {
  refresh(id);
  redirect(`${side === "technician" ? "/pro/bookings" : "/bookings"}/${id}?done=${key}`);
}

function refresh(id?: string) {
  revalidatePath("/bookings", "layout");
  revalidatePath("/pro", "layout");
  if (id) revalidatePath(`/bookings/${id}`);
}

/** Open start times for a service (ISO strings). */
export async function loadSlots(serviceId: string, addonIds: string[], excludeBookingId?: string): Promise<{ slots: string[]; error?: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_available_slots", {
    p_service_id: serviceId,
    p_addon_ids: addonIds,
    p_from: new Date().toISOString(),
    p_days: 45,
    p_exclude_booking: excludeBookingId ?? null,
  });
  if (error) return { slots: [], error: "Open times couldn't load. Try again." };
  return { slots: (data ?? []).map((r: { starts_at: string }) => new Date(r.starts_at).toISOString()) };
}

export async function requestBooking(_prev: FormState, fd: FormData): Promise<FormState> {
  const viewer = await requireViewer("/explore");
  const values = {
    serviceId: String(fd.get("serviceId") ?? ""),
    startsAt: String(fd.get("startsAt") ?? ""),
    locationId: String(fd.get("locationId") ?? ""),
    notes: String(fd.get("notes") ?? ""),
    addons: fd.getAll("addon").map(String).join(","),
    agree: fd.get("agree") === "on" ? "on" : "",
  };
  if (viewer.suspended) return { error: "Suspended accounts can't book.", values };
  const fieldErrors: Record<string, string> = {};
  if (!values.serviceId) fieldErrors.serviceId = "Choose a service";
  if (!values.startsAt) fieldErrors.startsAt = "Choose a time";
  if (values.notes.length > 1000) fieldErrors.notes = "Use 1,000 characters or fewer";
  if (!values.agree) fieldErrors.agree = "Confirm you've read the cancellation policy and payment note";
  if (Object.keys(fieldErrors).length) return { fieldErrors, values };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("request_booking", {
    p_service_id: values.serviceId,
    p_addon_ids: values.addons ? values.addons.split(",") : [],
    p_starts_at: values.startsAt,
    p_location_id: values.locationId || null,
    p_notes: values.notes || null,
  });
  if (error) {
    const msg = message(error);
    return error.code === "PP409" ? { fieldErrors: { startsAt: msg }, values: { ...values, startsAt: "" } } : { error: msg, values };
  }
  await track("booking_requested", { addons: values.addons ? values.addons.split(",").length : 0 }, viewer.id);
  refresh();
  redirect(`/bookings/${data as string}?requested=1`);
}

export async function respondToBooking(id: string, accept: boolean, _prev: FormState, fd: FormData): Promise<FormState> {
  const viewer = await requireViewer("/pro");
  const reason = String(fd.get("reason") ?? "").trim();
  if (reason.length > 500) return { fieldErrors: { reason: "Use 500 characters or fewer" }, values: { reason } };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("respond_to_booking", { p_booking_id: id, p_accept: accept, p_reason: reason || null });
  if (error) return { error: message(error), values: { reason } };
  await track("booking_responded", { accepted: accept, expired: data === "expired" }, viewer.id);
  done(id, "technician", data === "expired" ? "expired" : data === "accepted_awaiting_payment" ? "accepted_pay" : accept ? "accepted" : "declined");
}

export async function cancelBooking(id: string, side: Side, _prev: FormState, fd: FormData): Promise<FormState> {
  const viewer = await requireViewer("/bookings");
  const reason = String(fd.get("reason") ?? "").trim();
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_booking", { p_booking_id: id, p_reason: reason || null });
  if (error) return { error: message(error), values: { reason } };
  // Refunds go out now; anything Stripe can't take right away is retried by the scheduled job.
  if (stripeConfigured()) await processRefunds(id).catch((e) => console.error("refunds", e));
  await track("booking_cancelled", { side }, viewer.id);
  done(id, side, "cancelled");
}

export async function proposeTime(id: string, startsAt: string): Promise<{ error?: string }> {
  await requireViewer("/bookings");
  const supabase = await createClient();
  const { error } = await supabase.rpc("propose_reschedule", { p_booking_id: id, p_starts_at: startsAt });
  if (error) return { error: message(error) };
  refresh(id);
  return {};
}

export async function answerNewTime(id: string, side: Side, accept: boolean, _prev: FormState): Promise<FormState> {
  await requireViewer("/bookings");
  const supabase = await createClient();
  const { error } = await supabase.rpc("respond_reschedule", { p_booking_id: id, p_accept: accept });
  if (error) return { error: message(error) };
  done(id, side, accept ? "moved" : "kept");
}

export async function markOutcome(id: string, outcome: "completed" | "no_show", _prev: FormState): Promise<FormState> {
  await requireViewer("/pro");
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_booking_outcome", { p_booking_id: id, p_outcome: outcome });
  if (error) return { error: message(error) };
  done(id, "technician", outcome);
}

export async function reportIssue(id: string, side: Side, _prev: FormState, fd: FormData): Promise<FormState> {
  await requireViewer("/bookings");
  const values = { category: String(fd.get("category") ?? ""), details: String(fd.get("details") ?? "") };
  if (!values.category) return { fieldErrors: { category: "Choose what went wrong" }, values };
  if (values.details.trim().length < 10) return { fieldErrors: { details: "Tell us what happened (a sentence or two)" }, values };
  const supabase = await createClient();
  const { error } = await supabase.rpc("report_booking_issue", { p_booking_id: id, p_category: values.category, p_details: values.details });
  if (error) return { error: message(error), values };
  done(id, side, "reported");
}

export async function resolveDispute(id: string, _prev: FormState, fd: FormData): Promise<FormState> {
  await requireViewer("/admin");
  const values = { outcome: String(fd.get("outcome") ?? ""), note: String(fd.get("note") ?? ""), refund: String(fd.get("refund") ?? "") };
  if (!values.outcome) return { fieldErrors: { outcome: "Choose an outcome" }, values };
  if (values.note.trim().length < 5) return { fieldErrors: { note: "Say what was decided" }, values };
  const refundCents = values.refund.trim() ? Math.round(Number(values.refund.replace(/[$,\s]/g, "")) * 100) : 0;
  if (!Number.isFinite(refundCents) || refundCents < 0) return { fieldErrors: { refund: "Enter an amount, like 20 or 12.50, or leave it empty" }, values };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_resolve_dispute", { p_booking_id: id, p_outcome: values.outcome, p_note: values.note, p_refund_cents: refundCents });
  if (error) return { error: message(error), values };
  if (refundCents > 0 && stripeConfigured()) await processRefunds(id).catch((e) => console.error("refunds", e));
  revalidatePath("/admin", "layout");
  refresh(id);
  redirect(`/admin/bookings/${id}?done=settled`);
}

export async function savePaymentMethods(_prev: FormState, fd: FormData): Promise<FormState> {
  const viewer = await requireViewer("/pro/profile");
  const supabase = await createClient();
  const { data: tp } = await supabase.from("technician_profiles").select("id").eq("user_id", viewer.id).maybeSingle();
  if (!tp) return { error: "Start your Pro profile first." };
  const kinds = ["venmo", "zelle", "cash_app", "paypal", "apple_cash", "cash", "other"] as const;
  const rows: { technician_id: string; kind: string; handle: string | null }[] = [];
  const values: Record<string, string> = {};
  for (const kind of kinds) {
    const on = fd.get(`on_${kind}`) === "on";
    const handle = String(fd.get(`handle_${kind}`) ?? "").trim();
    values[`on_${kind}`] = on ? "on" : "";
    values[`handle_${kind}`] = handle;
    if (handle.length > 80) return { fieldErrors: { [`handle_${kind}`]: "Use 80 characters or fewer" }, values };
    if (on) rows.push({ technician_id: tp.id, kind, handle: handle || null });
  }
  const { error: delError } = await supabase.from("technician_payment_methods").delete().eq("technician_id", tp.id);
  const { error } = rows.length ? await supabase.from("technician_payment_methods").insert(rows) : { error: null };
  if (delError || error) return { error: "That didn't save. Try again.", values };
  revalidatePath("/pro/profile", "layout");
  return { notice: "Saved. Clients see these only after you confirm their booking.", values };
}
