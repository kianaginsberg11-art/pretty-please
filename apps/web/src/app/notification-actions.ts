"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/forms/fields";
import { requireViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function markAllRead(): Promise<void> {
  await requireViewer("/notifications");
  const supabase = await createClient();
  await supabase.rpc("mark_notifications_read", { p_ids: null });
  revalidatePath("/", "layout");
}

export async function saveEmailPreferences(_prev: FormState, fd: FormData): Promise<FormState> {
  const viewer = await requireViewer("/settings/notifications");
  const row = {
    user_id: viewer.id,
    email_messages: fd.get("email_messages") === "on",
    email_reminders: fd.get("email_reminders") === "on",
    email_reviews: fd.get("email_reviews") === "on",
    updated_at: new Date().toISOString(),
  };
  const supabase = await createClient();
  const { error } = await supabase.from("notification_preferences").upsert(row);
  if (error) return { error: "That didn't save. Try again." };
  return { notice: "Saved." };
}
