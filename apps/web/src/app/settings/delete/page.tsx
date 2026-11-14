import { DeleteAccountForm } from "@/components/account/delete-form";
import { PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";

export const metadata = { title: "Delete account" };

export default async function DeleteAccountPage() {
  await requireViewer("/settings/delete");
  return (
    <div>
      <PageTitle title="Delete your account" />
      <div className="mb-6 space-y-3 text-[15px] leading-relaxed text-ink">
        <p>This can&apos;t be undone. You&apos;ll be logged out and won&apos;t be able to log in again with this email.</p>
        <p className="text-ink-muted">
          Your name and email are removed. Reviews you wrote stay up as Anonymous Verified Customer, and booking records are
          kept without your details so the other person&apos;s history still makes sense. A Pro profile is taken down.
        </p>
      </div>
      <DeleteAccountForm />
    </div>
  );
}
