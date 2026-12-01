import { Compose } from "@/components/messages/compose";
import { requireViewer } from "@/lib/auth";
import { getContacts } from "@/lib/messages";
import { getMyTechnician } from "@/lib/pro";

export const metadata = { title: "New message", robots: { index: false } };

export default async function ProComposePage() {
  const viewer = await requireViewer("/pro/inbox/compose");
  const tech = await getMyTechnician(viewer.id);
  const contacts = await getContacts("technician", viewer.id, tech?.id ?? null);
  return <Compose side="technician" contacts={contacts} inboxHref="/pro/inbox" newHref="/pro/inbox/new?customer=" />;
}
