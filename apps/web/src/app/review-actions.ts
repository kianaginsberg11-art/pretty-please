"use server";

import { track } from "@/lib/analytics";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/forms/fields";
import { requireViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const OK_CODES = new Set(["22023", "55000", "P0002", "23505", "42501"]);
const msg = (e: { code?: string; message: string }) => (e.code && OK_CODES.has(e.code) ? `${e.message.replace(/\.$/, "")}.` : "That didn't save. Try again.");

export async function saveReview(bookingId: string, reviewId: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  const viewer = await requireViewer(`/bookings/${bookingId}/review`);
  const values = {
    rating: String(fd.get("rating") ?? ""),
    body: String(fd.get("body") ?? ""),
    anonymous: fd.get("anonymous") === "on" ? "on" : "",
    confirmed: fd.get("confirmed") === "on" ? "on" : "",
  };
  const fieldErrors: Record<string, string> = {};
  const rating = Number(values.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) fieldErrors.rating = "Choose a rating from 1 to 5 stars";
  if (values.body.length > 2000) fieldErrors.body = "Use 2,000 characters or fewer";
  if (!reviewId && !values.confirmed) fieldErrors.confirmed = "Confirm this review is about your real appointment";
  if (Object.keys(fieldErrors).length) return { fieldErrors, values };
  const supabase = await createClient();
  const { error } = reviewId
    ? await supabase.rpc("update_my_review", { p_review_id: reviewId, p_rating: rating, p_body: values.body, p_anonymous: Boolean(values.anonymous) })
    : await supabase.rpc("submit_review", { p_booking_id: bookingId, p_rating: rating, p_body: values.body, p_anonymous: Boolean(values.anonymous), p_confirmed: true });
  if (error) return { error: msg(error), values };
  if (!reviewId) await track("review_submitted", { rating, anonymous: Boolean(values.anonymous), has_text: values.body.trim().length > 0 }, viewer.id);
  revalidatePath("/t/[slug]", "page");
  revalidatePath(`/bookings/${bookingId}`);
  redirect(`/bookings/${bookingId}?done=reviewed`);
}

export async function rateClient(bookingId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  await requireViewer("/pro");
  const values = { rating: String(fd.get("rating") ?? ""), note: String(fd.get("note") ?? "") };
  const rating = Number(values.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { fieldErrors: { rating: "Choose a rating from 1 to 5" }, values };
  if (values.note.length > 500) return { fieldErrors: { note: "Use 500 characters or fewer" }, values };
  const supabase = await createClient();
  const { error } = await supabase.rpc("rate_customer", { p_booking_id: bookingId, p_rating: rating, p_note: values.note });
  if (error) return { error: msg(error), values };
  revalidatePath(`/pro/bookings/${bookingId}`);
  redirect(`/pro/bookings/${bookingId}?done=rated`);
}

export async function moderateReview(reviewId: string, status: "published" | "hidden" | "removed", _prev: FormState, fd: FormData): Promise<FormState> {
  await requireViewer("/admin");
  const note = String(fd.get("note") ?? "");
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_review_status", { p_review_id: reviewId, p_status: status, p_note: note });
  if (error) return { error: msg(error), values: { note } };
  revalidatePath("/admin/reviews");
  revalidatePath("/t/[slug]", "page");
  redirect(`/admin/reviews?tab=all&focus=${reviewId}&done=${status}`);
}
