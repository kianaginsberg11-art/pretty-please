"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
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
