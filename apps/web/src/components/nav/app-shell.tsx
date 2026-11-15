import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import type { ActiveRole } from "@pp/core";
import { SuspendedNotice } from "@/components/account/suspended-notice";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { AppHeader } from "./app-header";
import { BottomNav } from "./bottom-nav";

/**
 * Shared frame for the customer and Pro sides. The side shown follows the URL;
 * the header says which side you're on and offers the switch to people with both roles.
 */
export async function AppShell({ role, children }: { role: ActiveRole; children: ReactNode }) {
  const viewer = await getViewer();
  if (viewer && !viewer.onboardingDone) redirect("/onboarding");
  const canSwitch = Boolean(viewer?.roles.includes("customer") && viewer.roles.includes("technician"));
  const badges = { inbox: 0, notifications: 0 };
  if (viewer && !viewer.suspended) {
    const supabase = await createClient();
    const [{ data: inbox }, { count }] = await Promise.all([
      supabase.rpc("my_unread_messages", { p_side: role }),
      supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", viewer.id).is("read_at", null),
    ]);
    badges.inbox = Number(inbox ?? 0);
    badges.notifications = count ?? 0;
  }
  return (
    <div className="pb-tabbar min-h-dvh">
      <AppHeader role={role} signedIn={Boolean(viewer)} community={viewer?.collegeName ?? "Cal Poly SLO"} canSwitch={canSwitch} badges={badges} />
      <main className="mx-auto w-full max-w-6xl px-4 pt-6 pb-10 md:px-8 md:pt-10">
        {viewer?.suspended ? <SuspendedNotice at={viewer.suspended.at} reason={viewer.suspended.reason} /> : children}
      </main>
      <BottomNav role={role} inbox={badges.inbox} />
    </div>
  );
}
