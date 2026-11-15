"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/forms/fields";
import { requireViewer } from "@/lib/auth";
import {
  PaymentError,
  extendStripeTrial,
  payoutDashboardLink,
  processRefunds,
  setRenewal,
  startBookingCheckout,
  startCardUpdate,
  startPayoutOnboarding,
  startSubscriptionCheckout,
} from "@/lib/payments";
import { stripeConfigured } from "@/lib/stripe";
import { createClient } from "@/lib/supabase/server";

const USER_FACING = new Set(["55000", "42501", "22023", "P0002"]);
function dbMessage(error: { code?: string; message: string }): string {
  if (error.code && USER_FACING.has(error.code)) return error.message.replace(/\.?$/, ".");
  console.error("payment action", error.code, error.message);
  return "Something went wrong. Try again.";
}

function failure(e: unknown): FormState {
  if (e instanceof PaymentError) return { error: e.message };
  console.error(e);
  return { error: "Something went wrong. Try again." };
}

function notReady(): FormState | null {
  return stripeConfigured() ? null : { error: "Card payments aren't set up on this site yet." };
}

/** Client: open Stripe Checkout for what's due on a booking. */
export async function payForBooking(bookingId: string, _prev: FormState): Promise<FormState> {
  await requireViewer(`/bookings/${bookingId}`);
  const blocked = notReady();
  if (blocked) return blocked;
  let url: string;
  try {
    url = await startBookingCheckout(bookingId);
  } catch (e) {
    revalidatePath(`/bookings/${bookingId}`);
    return failure(e);
  }
  redirect(url);
}

/** Technician: the rest was paid in person. */
export async function markBalancePaid(bookingId: string, _prev: FormState): Promise<FormState> {
  await requireViewer("/pro");
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_balance_paid", { p_booking_id: bookingId });
  if (error) return { error: dbMessage(error) };
  revalidatePath("/pro", "layout");
  redirect(`/pro/bookings/${bookingId}?done=balance`);
}

/** Technician: start or continue Stripe Express onboarding. */
export async function startPayouts(_prev: FormState): Promise<FormState> {
  const viewer = await requireViewer("/pro/payouts");
  const blocked = notReady();
  if (blocked) return blocked;
  let url: string;
  try {
    url = await startPayoutOnboarding(viewer.id);
  } catch (e) {
    return failure(e);
  }
  redirect(url);
}

/** Technician: open the Stripe Express dashboard (balances, payouts, bank details). */
export async function openPayoutDashboard(_prev: FormState): Promise<FormState> {
  const viewer = await requireViewer("/pro/payouts");
  const supabase = await createClient();
  const { data } = await supabase
    .from("stripe_accounts")
    .select("stripe_account_id, technician_profiles!inner(user_id)")
    .eq("technician_profiles.user_id", viewer.id)
    .maybeSingle();
  if (!data) return { error: "Set up payouts first." };
  let url: string;
  try {
    url = await payoutDashboardLink(data.stripe_account_id);
  } catch (e) {
    return failure(e);
  }
  redirect(url);
}

/** Technician: take card payments in the app, or not. */
export async function setCardPayments(on: boolean, _prev: FormState): Promise<FormState> {
  await requireViewer("/pro/payouts");
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_card_payments", { p_on: on });
  if (error) return { error: dbMessage(error) };
  revalidatePath("/pro", "layout");
  redirect(`/pro/payouts?done=${on ? "cards_on" : "cards_off"}`);
}

/** Technician: subscribe (keeps the rest of the free trial). */
export async function subscribe(_prev: FormState): Promise<FormState> {
  await requireViewer("/pro/subscription");
  const blocked = notReady();
  if (blocked) return blocked;
  let url: string;
  try {
    url = await startSubscriptionCheckout();
  } catch (e) {
    return failure(e);
  }
  redirect(url);
}

export async function updateCard(_prev: FormState): Promise<FormState> {
  await requireViewer("/pro/subscription");
  const blocked = notReady();
  if (blocked) return blocked;
  let url: string;
  try {
    url = await startCardUpdate();
  } catch (e) {
    return failure(e);
  }
  redirect(url);
}

export async function changeRenewal(on: boolean, _prev: FormState): Promise<FormState> {
  await requireViewer("/pro/subscription");
  const blocked = notReady();
  if (blocked) return blocked;
  try {
    await setRenewal(on);
  } catch (e) {
    return failure(e);
  }
  revalidatePath("/pro", "layout");
  redirect(`/pro/subscription?done=${on ? "renewal_on" : "renewal_off"}`);
}

// Admin -------------------------------------------------------------------------------------------------

export async function adminRefund(bookingId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  await requireViewer("/admin");
  const values = { amount: String(fd.get("amount") ?? ""), reason: String(fd.get("reason") ?? "") };
  const cents = Math.round(Number(values.amount.replace(/[$,\s]/g, "")) * 100);
  if (!Number.isFinite(cents) || cents <= 0) return { fieldErrors: { amount: "Enter an amount, like 20 or 12.50" }, values };
  if (values.reason.trim().length < 5) return { fieldErrors: { reason: "Say why you're refunding" }, values };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_refund_booking", { p_booking_id: bookingId, p_amount: cents, p_reason: values.reason });
  if (error) return { error: dbMessage(error), values };
  if (stripeConfigured()) await processRefunds(bookingId).catch((e) => console.error("refunds", e));
  revalidatePath("/admin", "layout");
  redirect(`/admin/bookings/${bookingId}?done=refunded`);
}

export async function adminRetryRefund(refundId: string, bookingId: string, _prev: FormState): Promise<FormState> {
  await requireViewer("/admin");
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_retry_refund", { p_refund_id: refundId });
  if (error) return { error: dbMessage(error) };
  if (stripeConfigured()) await processRefunds(bookingId).catch((e) => console.error("refunds", e));
  revalidatePath("/admin", "layout");
  redirect(`/admin/bookings/${bookingId}?done=retried`);
}

export async function adminExtendTrial(technicianId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  await requireViewer("/admin");
  const values = { days: String(fd.get("days") ?? ""), reason: String(fd.get("reason") ?? "") };
  const days = Number(values.days);
  if (!Number.isInteger(days) || days < 1 || days > 60) return { fieldErrors: { days: "Choose 1 to 60 days" }, values };
  if (values.reason.trim().length < 5) return { fieldErrors: { reason: "Say why" }, values };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_extend_trial", { p_technician_id: technicianId, p_days: days, p_reason: values.reason });
  if (error) return { error: dbMessage(error), values };
  const out = data as { trial_ends_at: string; stripe_subscription_id: string | null; stripe_status: string | null };
  if (out.stripe_subscription_id && out.stripe_status === "trialing" && stripeConfigured()) {
    try {
      await extendStripeTrial(out.stripe_subscription_id, out.trial_ends_at);
    } catch (e) {
      console.error("extend trial in stripe", e);
      return { error: "The trial was extended here, but Stripe didn't update the first charge date. Try again, or change it in the Stripe dashboard.", values };
    }
  }
  revalidatePath("/admin", "layout");
  redirect(`/admin/subscriptions?done=extended`);
}
