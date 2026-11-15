import { ThreadPage } from "@/components/messages/thread-page";

export const metadata = { title: "Messages" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <ThreadPage id={(await params).id} side="technician" />;
}
