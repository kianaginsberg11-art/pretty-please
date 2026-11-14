"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { clsx } from "clsx";
import type { ActiveRole } from "@pp/core";
import { NAV_BY_ROLE, isActive } from "@/lib/nav";

/** Persistent five-item tab bar on phones; hidden from lg up (the header takes over). */
export function BottomNav({ role }: { role: ActiveRole }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label={role === "technician" ? "Pro navigation" : "Main navigation"}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {NAV_BY_ROLE[role].map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={clsx(
                  "flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium",
                  active ? "text-blush-strong" : "text-ink-muted",
                )}
              >
                <Icon aria-hidden className="size-[22px]" strokeWidth={active ? 2.25 : 1.75} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
