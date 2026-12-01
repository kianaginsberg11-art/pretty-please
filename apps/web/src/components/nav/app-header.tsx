"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, MapPin, Repeat2 } from "lucide-react";
import { clsx } from "clsx";
import type { ActiveRole } from "@pp/core";
import { switchRole } from "@/app/account/actions";
import { buttonClass } from "@/components/ui/button";
import { Wordmark } from "@/components/ui/wordmark";
import { HOME_BY_ROLE, NAV_BY_ROLE, isActive } from "@/lib/nav";

const OTHER_ROLE: Record<ActiveRole, ActiveRole> = { customer: "technician", technician: "customer" };

/** Always says which side of the app you're in. */
export function RolePill({ role }: { role: ActiveRole }) {
  return (
    <span
      className={clsx(
        "rounded-none px-2.5 py-1 text-xs font-semibold",
        role === "technician" ? "bg-ink text-bg" : "border border-[#E3C3B9] bg-blush-tint text-accent-text",
      )}
    >
      {role === "technician" ? "Pro" : "Customer"}
    </span>
  );
}

export function AppHeader({
  role,
  signedIn,
  community,
  canSwitch,
  badges = { inbox: 0, notifications: 0 },
}: {
  role: ActiveRole;
  signedIn: boolean;
  community: string | null;
  canSwitch: boolean;
  badges?: { inbox: number; notifications: number };
}) {
  const pathname = usePathname();
  const other = OTHER_ROLE[role];
  const switchLabel = other === "technician" ? "Switch to Pro" : "Switch to booking";
  return (
    <header className="sticky top-0 z-30 border-b-[3px] border-[#B9786A] bg-bg/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 sm:gap-3 md:px-8">
        <Wordmark href={signedIn ? HOME_BY_ROLE[role] : "/"} />
        {signedIn ? <RolePill role={role} /> : null}

        <nav aria-label="Primary" className="ml-6 hidden items-center gap-1 lg:flex">
          {NAV_BY_ROLE[role].map(({ href, label }) => {
            const active = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={clsx(
                  "whitespace-nowrap rounded-none px-3.5 py-2 text-sm font-medium transition-colors",
                  active ? "bg-surface text-ink ring-1 ring-line" : "text-ink-muted hover:text-ink",
                )}
              >
                {label}
                {label === "Inbox" && badges.inbox ? (
                  <span className="ml-1.5 rounded-none bg-blush-strong px-1.5 py-0.5 text-[11px] font-semibold text-white tabular-nums">
                    {badges.inbox}
                    <span className="sr-only"> unread</span>
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-1">
          {community ? (
            <span className="hidden items-center gap-1 whitespace-nowrap rounded-none px-3 py-2 text-sm text-ink-muted xl:inline-flex">
              <MapPin aria-hidden className="size-4" />
              {community}
            </span>
          ) : null}
          {signedIn ? (
            <>
              {canSwitch ? (
                <form action={switchRole.bind(null, other)}>
                  <button
                    type="submit"
                    className="inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-none px-3 py-2 text-sm font-medium text-ink hover:bg-surface-muted"
                  >
                    <Repeat2 aria-hidden className="size-4" />
                    <span className="hidden sm:inline">{switchLabel}</span>
                    <span className="sr-only sm:hidden">{switchLabel}</span>
                  </button>
                </form>
              ) : null}
              <Link
                href={role === "technician" ? "/pro/notifications" : "/notifications"}
                aria-label={badges.notifications ? `Notifications, ${badges.notifications} unread` : "Notifications"}
                className="relative grid size-11 place-items-center rounded-full text-ink hover:bg-surface-muted"
              >
                <Bell aria-hidden className="size-5" strokeWidth={1.75} />
                {badges.notifications ? (
                  <span aria-hidden className="absolute top-1.5 right-1.5 grid min-w-4 place-items-center rounded-full bg-blush-strong px-1 text-[10px] font-semibold text-white">
                    {badges.notifications > 9 ? "9+" : badges.notifications}
                  </span>
                ) : null}
              </Link>
            </>
          ) : (
            <>
              <Link href={`/login?next=${encodeURIComponent(pathname)}`} className="whitespace-nowrap rounded-none px-3 py-2.5 text-sm font-medium text-ink hover:bg-surface-muted">
                Log in
              </Link>
              <Link href="/onboarding/role" className={buttonClass("primary", "md", "whitespace-nowrap px-4")}>
                Sign up
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
