import { NextResponse, type NextRequest } from "next/server";
import { describeNotification } from "@pp/core";
import { createClient } from "@/lib/supabase/server";

/** Marks one notification read, then opens what it's about. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = request.nextUrl.clone();
  url.search = "";
  const supabase = await createClient();
  const { data: n } = /^[0-9a-f-]{36}$/i.test(id) ? await supabase.from("notifications").select("id, type, payload").eq("id", id).maybeSingle() : { data: null };
  if (!n) {
    url.pathname = "/notifications";
    return NextResponse.redirect(url);
  }
  await supabase.rpc("mark_notifications_read", { p_ids: [n.id] });
  const target = describeNotification({ type: n.type, payload: n.payload as Record<string, unknown> }).href;
  return NextResponse.redirect(new URL(target, request.url));
}
