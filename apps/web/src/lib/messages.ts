import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { ThreadMessage } from "@/app/message-actions";

export type InboxSide = "customer" | "technician";

export interface ConversationRow {
  id: string;
  other_user_id: string;
  other_name: string | null;
  other_photo: string | null;
  other_avatar: string | null;
  other_slug: string | null;
  booking_id: string | null;
  last_body: string | null;
  last_from_me: boolean | null;
  last_message_at: string | null;
  unread: number;
  blocked_by_me: boolean;
  blocked_me: boolean;
}

export async function getInbox(side: InboxSide): Promise<{ rows: ConversationRow[]; error: boolean }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_conversations", { p_side: side });
  return { rows: (data ?? []) as ConversationRow[], error: Boolean(error) };
}

export async function getThread(id: string, side: InboxSide): Promise<{ conv: ConversationRow; messages: ThreadMessage[] } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { rows } = await getInbox(side);
  const supabase = await createClient();
  let conv = rows.find((r) => r.id === id);
  if (!conv) {
    // A conversation with no messages yet isn't listed in the inbox.
    const { data: c } = await supabase.from("conversations").select("id, customer_id, technician_id, booking_id").eq("id", id).maybeSingle();
    if (!c) return null;
    const { data: tp } = await supabase.from("technician_profiles").select("display_name, photo_path, slug, user_id").eq("id", c.technician_id).maybeSingle();
    const { data: cu } = side === "technician" ? await supabase.from("users").select("first_name, last_name, avatar_path").eq("id", c.customer_id).maybeSingle() : { data: null };
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (side === "customer" && c.customer_id !== user?.id) return null;
    if (side === "technician" && tp?.user_id !== user?.id) return null;
    conv = {
      id: c.id,
      other_user_id: side === "customer" ? (tp?.user_id ?? "") : c.customer_id,
      other_name: side === "customer" ? (tp?.display_name ?? null) : cu ? `${cu.first_name} ${cu.last_name.slice(0, 1)}.` : null,
      other_photo: side === "customer" ? (tp?.photo_path ?? null) : null,
      other_avatar: side === "technician" ? (cu?.avatar_path ?? null) : null,
      other_slug: side === "customer" ? (tp?.slug ?? null) : null,
      booking_id: c.booking_id,
      last_body: null,
      last_from_me: null,
      last_message_at: null,
      unread: 0,
      blocked_by_me: false,
      blocked_me: false,
    };
  }
  const { data } = await supabase.from("messages").select("id, sender_id, body, created_at").eq("conversation_id", id).order("created_at", { ascending: false }).limit(200);
  await supabase.rpc("mark_conversation_read", { p_conversation_id: id });
  return { conv, messages: ((data ?? []) as ThreadMessage[]).reverse() };
}

/** Someone you can start a conversation with from the compose screen. */
export interface Contact {
  /** technician_profiles.id for clients; users.id for technicians. */
  id: string;
  name: string;
  photo: string | null;
  sub: string;
  /** True when you have a booking together (only these get group messages). */
  booked: boolean;
}

/**
 * People the viewer can message. Clients: technicians they've booked or saved.
 * Technicians: clients who have booked them (the database only allows those).
 */
export async function getContacts(side: InboxSide, userId: string, technicianId: string | null): Promise<Contact[]> {
  const supabase = await createClient();
  if (side === "customer") {
    const [{ data: booked }, { data: saved }] = await Promise.all([
      supabase.from("bookings").select("technician_id").eq("customer_id", userId).limit(500),
      supabase.from("favorites").select("technician_id").eq("user_id", userId).limit(500),
    ]);
    const bookedIds = new Set((booked ?? []).map((b) => b.technician_id as string));
    const ids = [...new Set([...bookedIds, ...(saved ?? []).map((f) => f.technician_id as string)])];
    if (!ids.length) return [];
    const { data } = await supabase.from("technician_profiles").select("id, display_name, photo_path, slug").in("id", ids);
    return (data ?? [])
      .map((t) => ({
        id: t.id as string,
        name: (t.display_name as string) ?? "Technician",
        photo: (t.photo_path as string | null) ?? null,
        sub: bookedIds.has(t.id as string) ? "You've booked with them" : "Saved",
        booked: bookedIds.has(t.id as string),
      }))
      .sort((a, b) => Number(b.booked) - Number(a.booked) || a.name.localeCompare(b.name));
  }
  if (!technicianId) return [];
  const { data } = await supabase
    .from("bookings")
    .select("customer_id, starts_at, users!bookings_customer_id_fkey(first_name, last_name, avatar_path)")
    .eq("technician_id", technicianId)
    .order("starts_at", { ascending: false })
    .limit(500);
  const seen = new Map<string, Contact>();
  for (const b of data ?? []) {
    const u = (Array.isArray(b.users) ? b.users[0] : b.users) as { first_name: string; last_name: string; avatar_path: string | null } | null;
    if (!u || seen.has(b.customer_id as string)) continue;
    seen.set(b.customer_id as string, {
      id: b.customer_id as string,
      name: `${u.first_name} ${u.last_name.slice(0, 1)}.`,
      photo: u.avatar_path,
      sub: "Client",
      booked: true,
    });
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
}
