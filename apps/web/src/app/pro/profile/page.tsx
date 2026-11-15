import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { AccountSettings } from "@/components/account/account-settings";
import { FormMessage } from "@/components/forms/fields";
import { Avatar } from "@/components/pro/avatar";
import { VerificationBadgeChip } from "@/components/ui/badges";
import { buttonClass } from "@/components/ui/button";
import { PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { getMyTechnician } from "@/lib/pro";

export const metadata = { title: "Profile" };

const SAVED: Record<string, string> = { community: "Community saved.", profile: "Profile saved." };

function Row({ href, label, detail }: { href: string; label: string; detail: string }) {
  return (
    <li>
      <Link href={href} className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-surface-muted md:px-5">
        <span className="flex-1">
          <span className="block text-[15px] font-medium text-ink">{label}</span>
          <span className="block text-sm text-ink-muted">{detail}</span>
        </span>
        <ChevronRight aria-hidden className="size-5 shrink-0 text-ink-muted" />
      </Link>
    </li>
  );
}

export default async function ProProfilePage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const viewer = await requireViewer("/pro/profile");
  const tech = (await getMyTechnician(viewer.id))!;
  const { saved } = await searchParams;
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-8">
      <div className="flex flex-col gap-4">
        <PageTitle title="Profile" />
        {saved && SAVED[saved] ? <FormMessage state={{ notice: SAVED[saved] }} /> : null}
        <section aria-label="Your public profile" className="flex items-center gap-4 rounded-card border border-line bg-surface p-5">
          <Avatar path={tech.photoPath} name={tech.displayName} size={64} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-semibold">{tech.displayName}</p>
            <p className="truncate text-sm text-ink-muted">{tech.headline ?? "Add your main specialty"}</p>
          </div>
          <Link href={`/t/${tech.slug}`} className={buttonClass("secondary", "md", "shrink-0 px-4")}>
            View
          </Link>
        </section>
        <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
          <Row href="/pro/profile/edit" label="Edit profile" detail="Photo, bio, specialty, school, social links" />
          <Row href="/pro/profile/areas" label="Where you work" detail="Service areas and your private address" />
          <Row href="/pro/profile/license" label="License or certificates" detail="Optional. Shown with a clear badge." />
          <Row href="/pro/payouts" label="Card payments and payouts" detail="Take cards in the app; Stripe pays out to your bank" />
          <Row href="/pro/earnings" label="Earnings" detail="Card payments, refunds, fees and payouts" />
          <Row href="/pro/profile/payments" label="Venmo, Zelle and cash" detail="Shown to clients who pay you directly" />
          <Row href="/pro/subscription" label="Subscription" detail="Your free trial, plan and billing" />
          <Row href="/pro/bookings" label="All bookings" detail="Requests, upcoming and past appointments" />
        </ul>
      </div>

      <section aria-labelledby="badges-title" className="rounded-card border border-line bg-surface p-5">
        <h2 id="badges-title" className="font-semibold">What the badges mean</h2>
        <p className="mt-1 text-sm text-ink-muted">Each badge stands for one specific check, so clients never mistake one for another.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <VerificationBadgeChip kind="identity" />
          <VerificationBadgeChip kind="license" />
          <VerificationBadgeChip kind="license_self_reported" />
          <VerificationBadgeChip kind="student" />
          <VerificationBadgeChip kind="booking" />
        </div>
      </section>

      <AccountSettings viewer={viewer} />
    </div>
  );
}
