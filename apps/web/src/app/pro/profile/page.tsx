import { VerificationBadgeChip } from "@/components/ui/badges";
import { PageTitle } from "@/components/ui/states";

export const metadata = { title: "Pro profile" };

export default function ProProfilePage() {
  // TODO(milestone 3): profile editor, locations, social links, optional license, submit.
  return (
    <>
      <PageTitle title="Your public profile" subtitle="What clients see before they book" />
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
    </>
  );
}
