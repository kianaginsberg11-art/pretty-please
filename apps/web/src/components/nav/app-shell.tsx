import type { ReactNode } from "react";
import type { ActiveRole } from "@pp/core";
import { AppHeader } from "./app-header";
import { BottomNav } from "./bottom-nav";

/**
 * Shared frame for the customer and technician sides.
 * TODO(milestone 2): read role, community and dual-role status from the session.
 */
export function AppShell({ role, children }: { role: ActiveRole; children: ReactNode }) {
  return (
    <div className="pb-tabbar min-h-dvh">
      <AppHeader role={role} community="Cal Poly SLO" canSwitch />
      <main className="mx-auto w-full max-w-6xl px-4 pt-6 pb-10 md:px-8 md:pt-10">{children}</main>
      <BottomNav role={role} />
    </div>
  );
}
