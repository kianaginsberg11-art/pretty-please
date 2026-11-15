import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Links in notifications and emails: open the booking on the side you're part of. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = request.nextUrl.clone();
  url.search = "";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(`/go/booking/${id}`)}`;
    return NextResponse.redirect(url);
  }
  const { data: b } = /^[0-9a-f-]{36}$/i.test(id) ? await supabase.from("bookings").select("customer_id").eq("id", id).maybeSingle() : { data: null };
  url.pathname = !b ? "/bookings" : b.customer_id === user.id ? `/bookings/${id}` : `/pro/bookings/${id}`;
  return NextResponse.redirect(url);
}
