import { notFound, redirect } from "next/navigation";
import { ErrorBanner } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "New message", robots: { index: false } };
const UUID = /^[0-9a-f-]{36}$/i;

/** Opens (or reuses) the conversation with a client who has booked you. */
export default async function NewProConversation({ searchParams }: { searchParams: Promise<{ customer?: string; booking?: string }> }) {
  const { customer, booking } = await searchParams;
  if (!customer || !UUID.test(customer)) notFound();
  await requireViewer("/pro/inbox");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("start_conversation", { p_customer_id: customer, p_booking_id: booking && UUID.test(booking) ? booking : null });
  if (error || !data) return <ErrorBanner title="Messaging isn't available" body={error ? `${error.message}.` : "Try again."} />;
  redirect(`/pro/inbox/${data as string}`);
}
