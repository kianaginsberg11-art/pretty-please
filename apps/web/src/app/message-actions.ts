"use server";

import { track } from "@/lib/analytics";
import { revalidatePath } from "next/cache";
import { requireViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export interface ThreadMessage {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
}

const MAX = 4000;

export async function sendMessage(conversationId: string, body: string): Promise<{ message?: ThreadMessage; error?: string }> {
  const viewer = await requireViewer("/inbox");
  const text = body.trim();
  if (!text) return { error: "Write a message first." };
  if (text.length > MAX) return { error: "Messages can be up to 4,000 characters." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("messages")
    .insert({ conversation_id: conversationId, sender_id: viewer.id, body: text })
    .select("id, sender_id, body, created_at")
    .single();
  if (error) {
    return { error: error.code === "42501" ? `${error.message.replace(/\.$/, "")}.` : "That didn't send. Try again." };
  }
  await supabase.rpc("mark_conversation_read", { p_conversation_id: conversationId });
  await track("message_sent", { length_bucket: text.length < 50 ? "short" : text.length < 300 ? "medium" : "long" }, viewer.id);
  revalidatePath("/inbox", "layout");
  revalidatePath("/pro/inbox", "layout");
  return { message: data as ThreadMessage };
}

export async function fetchMessages(conversationId: string, after: string | null): Promise<ThreadMessage[]> {
  await requireViewer("/inbox");
  const supabase = await createClient();
  let q = supabase.from("messages").select("id, sender_id, body, created_at").eq("conversation_id", conversationId).order("created_at").limit(200);
  if (after) q = q.gt("created_at", after);
  const { data } = await q;
  if (data?.length) await supabase.rpc("mark_conversation_read", { p_conversation_id: conversationId });
  return (data ?? []) as ThreadMessage[];
}

export async function setBlocked(otherUserId: string, blocked: boolean, path: string): Promise<{ error?: string }> {
  const viewer = await requireViewer("/inbox");
  const supabase = await createClient();
  const { error } = blocked
    ? await supabase.from("user_blocks").upsert({ blocker_id: viewer.id, blocked_id: otherUserId }, { onConflict: "blocker_id,blocked_id", ignoreDuplicates: true })
    : await supabase.from("user_blocks").delete().eq("blocker_id", viewer.id).eq("blocked_id", otherUserId);
  if (error) return { error: "That didn't save. Try again." };
  revalidatePath(path);
  return {};
}

export async function setMessageHidden(messageId: string, hidden: boolean, conversationId: string): Promise<void> {
  await requireViewer("/admin");
  const supabase = await createClient();
  await supabase.rpc("admin_set_message_hidden", { p_message_id: messageId, p_hidden: hidden });
  revalidatePath(`/admin/conversations/${conversationId}`);
}

const GROUP_MAX = 100;

/**
 * Sends the same message privately to everyone you've booked with (clients) or every
 * client who has booked you (technicians). Each person gets it in their own
 * conversation; replies come back one by one.
 */
export async function sendGroupMessage(side: "customer" | "technician", body: string): Promise<{ sent?: number; failed?: number; error?: string }> {
  const viewer = await requireViewer(side === "customer" ? "/inbox" : "/pro/inbox");
  const text = body.trim();
  if (!text) return { error: "Write a message first." };
  if (text.length > MAX) return { error: "Messages can be up to 4,000 characters." };
  const supabase = await createClient();
  let targets: string[] = [];
  if (side === "customer") {
    const { data } = await supabase.from("bookings").select("technician_id").eq("customer_id", viewer.id).limit(1000);
    targets = [...new Set((data ?? []).map((b) => b.technician_id as string))];
  } else {
    const { data: tp } = await supabase.from("technician_profiles").select("id").eq("user_id", viewer.id).maybeSingle();
    if (!tp) return { error: "Set up your Pro profile first." };
    const { data } = await supabase.from("bookings").select("customer_id").eq("technician_id", tp.id).limit(1000);
    targets = [...new Set((data ?? []).map((b) => b.customer_id as string))];
  }
  if (!targets.length) return { error: side === "customer" ? "You haven't booked anyone yet." : "No clients have booked you yet." };
  if (targets.length > GROUP_MAX) targets = targets.slice(0, GROUP_MAX);
  let sent = 0;
  let failed = 0;
  for (const t of targets) {
    const { data: convId, error } = await supabase.rpc(
      "start_conversation",
      side === "customer" ? { p_technician_id: t } : { p_customer_id: t },
    );
    if (error || !convId) {
      if (error?.message?.startsWith("Confirm your email")) return { error: "Confirm your email address before sending messages." };
      failed++;
      continue;
    }
    const { error: insErr } = await supabase.from("messages").insert({ conversation_id: convId as string, sender_id: viewer.id, body: text });
    if (insErr) failed++;
    else sent++;
  }
  if (sent) await track("message_sent", { length_bucket: "group", recipients: sent }, viewer.id);
  revalidatePath("/inbox", "layout");
  revalidatePath("/pro/inbox", "layout");
  return { sent, failed };
}
