import { notFound } from "next/navigation";
import { setMessageHidden } from "@/app/message-actions";
import { InlineSubmit } from "@/components/forms/fields";
import { BackLink } from "@/components/pro/back-link";
import { PageTitle } from "@/components/ui/states";
import { formatDateTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Conversation" };

export default async function AdminConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_conversation", { p_conversation_id: id });
  if (error) notFound();
  const rows = (data ?? []) as { id: string; sender_name: string; body: string; hidden_at: string | null; created_at: string }[];
  return (
    <div className="max-w-3xl">
      <BackLink href="/admin/reports">Reports</BackLink>
      <PageTitle title="Reported conversation" subtitle="Opened for review. Hiding a message removes it for the other person; the sender still sees it." />
      <ol className="flex flex-col gap-2">
        {rows.map((m) => (
          <li key={m.id} className={`rounded-card border p-3 ${m.hidden_at ? "border-dashed border-line bg-bg text-ink-muted" : "border-line bg-surface"}`}>
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm"><span className="font-medium">{m.sender_name}</span> · <span className="text-ink-muted">{formatDateTime(m.created_at)}</span>{m.hidden_at ? " · hidden" : ""}</p>
              <form action={setMessageHidden.bind(null, m.id, !m.hidden_at, id)}>
                <InlineSubmit className="text-blush-strong hover:bg-blush-tint/50">{m.hidden_at ? "Unhide" : "Hide"}</InlineSubmit>
              </form>
            </div>
            <p className="mt-1 whitespace-pre-wrap text-[15px]">{m.body}</p>
          </li>
        ))}
        {rows.length === 0 ? <li className="text-sm text-ink-muted">No messages.</li> : null}
      </ol>
    </div>
  );
}
