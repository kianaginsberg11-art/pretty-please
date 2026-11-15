import { EmailPrefsForm } from "@/components/account/email-prefs-form";
import { PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Email notifications" };

export default async function EmailSettingsPage() {
  const viewer = await requireViewer("/settings/notifications");
  const supabase = await createClient();
  const { data } = await supabase.from("notification_preferences").select("email_messages, email_reminders, email_reviews").eq("user_id", viewer.id).maybeSingle();
  return (
    <>
      <PageTitle title="Email notifications" subtitle={`Sent to ${viewer.email}`} />
      <EmailPrefsForm initial={{ messages: data?.email_messages ?? true, reminders: data?.email_reminders ?? true, reviews: data?.email_reviews ?? true }} />
    </>
  );
}
