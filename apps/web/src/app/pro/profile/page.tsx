import { AccountSettings } from "@/components/account/account-settings";
import { FormMessage } from "@/components/forms/fields";
import { VerificationBadgeChip } from "@/components/ui/badges";
import { PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";

export const metadata = { title: "Pro profile" };

const SAVED: Record<string, string> = { community: "Community saved." };

export default async function ProProfilePage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const viewer = await requireViewer("/pro/profile");
  const { saved } = await searchParams;
  // TODO(milestone 3): public profile editor, locations, social links, optional license, submit for review.
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-8">
      <div>
        <PageTitle title="Profile" subtitle="Your account and what clients see before they book" />
        <section aria-labelledby="badges-title" className="rounded-card border border-line bg-surface p-5">
          <h2 id="badges-title" className="font-semibold">What the badges mean</h2>
          <p className="mt-1 text-sm text-ink-muted">
            Each badge stands for one specific check. A license is optional; if you add one it shows as on file until we review it.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <VerificationBadgeChip kind="identity" />
            <VerificationBadgeChip kind="license" />
            <VerificationBadgeChip kind="license_self_reported" />
            <VerificationBadgeChip kind="student" />
            <VerificationBadgeChip kind="booking" />
          </div>
        </section>
      </div>
      {saved && SAVED[saved] ? <FormMessage state={{ notice: SAVED[saved] }} /> : null}
      <AccountSettings viewer={viewer} />
    </div>
  );
}
