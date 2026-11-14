"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActiveRole } from "@pp/core";
import type { FormState } from "@/components/forms/fields";
import { getViewer } from "@/lib/auth";
import { HOME_BY_ROLE } from "@/lib/nav";
import { createClient, createServiceClient } from "@/lib/supabase/server";

/** Switch between the customer and Pro sides without logging out (acceptance test C). */
export async function switchRole(role: ActiveRole) {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  const supabase = await createClient();
  // The database refuses roles the person doesn't hold.
  const { error } = await supabase.from("users").update({ active_role: role }).eq("id", viewer.id);
  if (error) redirect(`${HOME_BY_ROLE[viewer.activeRole]}?error=role`);
  revalidatePath("/", "layout");
  redirect(HOME_BY_ROLE[role]);
}

/** Add the other role later, from settings. */
export async function addRole(role: ActiveRole) {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_my_roles", { p_roles: [role] });
  if (error) redirect("/profile?error=role");
  if (role === "technician") {
    // Technicians start with a draft profile; send them to name it.
    await supabase.from("users").update({ active_role: "technician" }).eq("id", viewer.id);
    revalidatePath("/", "layout");
    redirect("/onboarding/pro");
  }
  await supabase.from("users").update({ active_role: "customer" }).eq("id", viewer.id);
  revalidatePath("/", "layout");
  redirect("/explore");
}

/**
 * Deletes the account: signs the person out, removes their login, and
 * anonymizes what must be kept for other people's records (bookings, reviews).
 */
export async function deleteAccount(_prev: FormState, fd: FormData): Promise<FormState> {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  if (String(fd.get("confirm") ?? "").trim().toUpperCase() !== "DELETE") {
    return { fieldErrors: { confirm: "Type DELETE to confirm" } };
  }

  const admin = createServiceClient();
  const anonEmail = `deleted-${viewer.id}@deleted.invalid`;
  const steps = await Promise.all([
    admin
      .from("users")
      .update({ deleted_at: new Date().toISOString(), first_name: "Deleted", last_name: "account", email: anonEmail, avatar_path: null })
      .eq("id", viewer.id),
    admin.from("reviews").update({ display_mode: "anonymous" }).eq("customer_id", viewer.id),
    admin.from("technician_profiles").update({ approval_status: "suspended" }).eq("user_id", viewer.id).eq("approval_status", "approved"),
    admin.from("customer_profiles").update({ search_city: null, search_lat: null, search_lng: null }).eq("user_id", viewer.id),
  ]);
  if (steps.some((s) => s.error)) {
    return { error: "We couldn't delete your account. Contact support and we'll do it for you." };
  }
  // Soft delete in Supabase Auth: the login stops working, the row stays so
  // bookings and reviews keep their references.
  const { error } = await admin.auth.admin.deleteUser(viewer.id, true);
  if (error) return { error: "We couldn't delete your account. Contact support and we'll do it for you." };

  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/?deleted=1");
}
