import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { logOut } from "@/app/auth/actions";
import { addRole, switchRole } from "@/app/account/actions";
import { VerificationBadgeChip } from "@/components/ui/badges";
import { buttonClass } from "@/components/ui/button";
import type { Viewer } from "@/lib/auth";

function Row({ href, label, value }: { href: string; label: string; value?: string }) {
  return (
    <li>
      <Link href={href} className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-surface-muted md:px-5">
        <span className="flex-1 text-[15px] text-ink">{label}</span>
        {value ? <span className="truncate text-sm text-ink-muted">{value}</span> : null}
        <ChevronRight aria-hidden className="size-5 shrink-0 text-ink-muted" />
      </Link>
    </li>
  );
}

/** Account settings shared by the customer Profile tab and the Pro Profile tab. */
export function AccountSettings({ viewer }: { viewer: Viewer }) {
  const isCustomer = viewer.roles.includes("customer");
  const isPro = viewer.roles.includes("technician");
  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="account-title" className="rounded-card border border-line bg-surface p-5">
        <h2 id="account-title" className="sr-only">Account</h2>
        <p className="text-lg font-semibold text-ink">
          {viewer.firstName} {viewer.lastName}
        </p>
        <p className="text-sm text-ink-muted">{viewer.email}</p>
        {viewer.studentVerified ? (
          <div className="mt-3">
            <VerificationBadgeChip kind="student" />
          </div>
        ) : null}
      </section>

      <section aria-labelledby="settings-title">
        <h2 id="settings-title" className="mb-2 text-sm font-medium text-ink-muted">Settings</h2>
        <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
          <Row href="/settings/community" label="College community" value={viewer.collegeName ?? "Not affiliated"} />
          {isCustomer ? <Row href="/settings/preferences" label="Services you like" /> : null}
          <Row href="/settings/notifications" label="Email notifications" />
          <Row href="/legal/privacy" label="Privacy Policy" />
          <Row href="/legal/terms" label="Terms of Service" />
        </ul>
      </section>

      <section aria-labelledby="roles-title" className="rounded-card border border-line bg-surface p-5">
        <h2 id="roles-title" className="font-semibold">How you use Pretty Please</h2>
        <p className="mt-1 text-sm text-ink-muted">
          {isCustomer && isPro
            ? "You book services and offer them. Switch sides anytime from the top of the screen."
            : isPro
              ? "You offer services. Add the customer side to book appointments with other technicians."
              : "You book services. Add the Pro side to offer your own."}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {isCustomer && isPro ? (
            <form action={switchRole.bind(null, viewer.activeRole === "technician" ? "customer" : "technician")}>
              <button type="submit" className={buttonClass("secondary")}>
                {viewer.activeRole === "technician" ? "Switch to booking" : "Switch to Pro"}
              </button>
            </form>
          ) : (
            <form action={addRole.bind(null, isPro ? "customer" : "technician")}>
              <button type="submit" className={buttonClass("secondary")}>
                {isPro ? "Add customer side" : "Become a Pro"}
              </button>
            </form>
          )}
        </div>
      </section>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <form action={logOut}>
          <button type="submit" className={buttonClass("secondary", "md", "w-full sm:w-auto")}>
            Log out
          </button>
        </form>
        <Link href="/settings/delete" className="py-3 text-center text-sm font-medium text-danger underline-offset-4 hover:underline">
          Delete account
        </Link>
      </div>
    </div>
  );
}
