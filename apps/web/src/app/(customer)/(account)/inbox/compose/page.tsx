import { Compose } from "@/components/messages/compose";
import { requireViewer } from "@/lib/auth";
import { getContacts } from "@/lib/messages";

export const metadata = { title: "New message", robots: { index: false } };

export default async function ComposePage() {
  const viewer = await requireViewer("/inbox/compose");
  const contacts = await getContacts("customer", viewer.id, null);
  return <Compose side="customer" contacts={contacts} inboxHref="/inbox" newHref="/inbox/new?technician=" />;
}
