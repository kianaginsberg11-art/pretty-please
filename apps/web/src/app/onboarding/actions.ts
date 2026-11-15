"use server";

import { track } from "@/lib/analytics";
import { redirect } from "next/navigation";
import { accountStartSchema, fieldErrors, rolesForChoice, technicianStartSchema, type ActiveRole, type AppRole } from "@pp/core";
import type { FormState } from "@/components/forms/fields";
import { getViewer, type Viewer } from "@/lib/auth";
import { HOME_BY_ROLE, PROFILE_BY_ROLE } from "@/lib/nav";
import { nextStepPath, type OnboardingStep } from "@/lib/onboarding";
import { createClient } from "@/lib/supabase/server";

const text = (fd: FormData, key: string) => String(fd.get(key) ?? "");

async function viewerOrLogin(): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect("/login?next=/onboarding");
  return viewer;
}

/** Moves to the next onboarding page, or finishes and lands on the right home tab. */
async function goOn(step: OnboardingStep): Promise<never> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/onboarding");
  // Re-read: this step may just have added roles or changed the active role.
  const [{ data: roles }, { data: me }] = await Promise.all([
    supabase.from("user_roles").select("role").eq("user_id", user.id),
    supabase.from("users").select("active_role, onboarding_done_at").eq("id", user.id).single(),
  ]);
  const next = nextStepPath((roles ?? []).map((r) => r.role as AppRole), step);
  if (next) redirect(next);
  if (!me?.onboarding_done_at) await track("signup_completed", { roles: (roles ?? []).map((r) => r.role).join(",") }, user.id);
  await supabase.from("users").update({ onboarding_done_at: new Date().toISOString() }).eq("id", user.id);
  redirect(HOME_BY_ROLE[(me?.active_role as ActiveRole) ?? "customer"]);
}

/** For Google/Apple sign-ups, who skipped the sign-up form. */
export async function startAccount(_prev: FormState, fd: FormData): Promise<FormState> {
  const viewer = await viewerOrLogin();
  const values = { choice: text(fd, "choice"), firstName: text(fd, "firstName"), lastName: text(fd, "lastName") };
  const parsed = accountStartSchema.safeParse({ ...values, adult: fd.get("adult") === "on", terms: fd.get("terms") === "on" });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };

  const supabase = await createClient();
  const now = new Date().toISOString();
  const { error: profileError } = await supabase
    .from("users")
    .update({
      first_name: parsed.data.firstName,
      last_name: parsed.data.lastName,
      ...(viewer.adultConfirmed ? {} : { adult_confirmed_at: now }),
      ...(viewer.termsAccepted ? {} : { terms_accepted_at: now }),
    })
    .eq("id", viewer.id);
  const { error: roleError } = await supabase.rpc("add_my_roles", { p_roles: rolesForChoice(parsed.data.choice) });
  if (profileError || roleError) return { error: "We couldn't save that. Try again.", values };
  return goOn("start");
}

export async function saveCommunity(_prev: FormState, fd: FormData): Promise<FormState> {
  const viewer = await viewerOrLogin();
  const choice = text(fd, "college");
  if (!choice) return { error: "Choose a community, or Other / Not affiliated." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("users")
    .update({ college_id: choice === "none" ? null : choice })
    .eq("id", viewer.id);
  if (error) return { error: "We couldn't save that community. Try again." };
  if (fd.get("returnTo") === "profile") redirect(`${PROFILE_BY_ROLE[viewer.activeRole]}?saved=community`);
  return goOn("community");
}

export async function savePreferences(_prev: FormState, fd: FormData): Promise<FormState> {
  const viewer = await viewerOrLogin();
  const supabase = await createClient();
  const { error } = await supabase
    .from("customer_profiles")
    .upsert({
      user_id: viewer.id,
      preferred_category_ids: fd.getAll("categories").map(String),
      search_city: text(fd, "area").trim().slice(0, 80) || null,
      notify_reminders: fd.get("reminders") === "on",
      notify_promos: fd.get("promos") === "on",
    });
  if (error) return { error: "We couldn't save your preferences. Try again." };
  if (fd.get("returnTo") === "profile") redirect(`${PROFILE_BY_ROLE[viewer.activeRole]}?saved=preferences`);
  return goOn("preferences");
}

export async function skipStep(step: "preferences") {
  return goOn(step);
}

export async function startTechnician(_prev: FormState, fd: FormData): Promise<FormState> {
  await viewerOrLogin();
  const values = { displayName: text(fd, "displayName"), businessName: text(fd, "businessName") };
  const parsed = technicianStartSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  const supabase = await createClient();
  const { error } = await supabase.rpc("start_technician_draft", {
    p_display_name: parsed.data.displayName,
    p_business_name: parsed.data.businessName,
  });
  if (error) return { error: "We couldn't start your application. Try again.", values };
  return goOn("pro");
}
