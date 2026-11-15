import { notFound, redirect } from "next/navigation";
import { ErrorBanner } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "New message", robots: { index: false } };
const UUID = /^[0-9a-f-]{36}$/i;

/** Opens (or reuses) the conversation with a technician, then shows it. */
export default async function NewConversation({ searchParams }: { searchParams: Promise<{ technician?: string; booking?: string }> }) {
  const { technician, booking } = await searchParams;
  if (!technician || !UUID.test(technician)) notFound();
  await requireViewer(`/inbox/new?technician=${technician}${booking ? `&booking=${booking}` : ""}`);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("start_conversation", { p_technician_id: technician, p_booking_id: booking && UUID.test(booking) ? booking : null });
  if (error || !data) return <ErrorBanner title="Messaging isn't available" body={error?.code === "42501" ? `${error.message}.` : "That profile isn't available for messages right now."} />;
  redirect(`/inbox/${data as string}`);
}
