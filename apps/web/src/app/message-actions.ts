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
