import { redirect } from "next/navigation";
import { AddRolePrompt } from "@/components/account/add-role-prompt";
import { AppShell } from "@/components/nav/app-shell";
import { requireViewer } from "@/lib/auth";
import { getMyTechnician } from "@/lib/pro";

export default async function ProLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer("/pro");
  if (!viewer.roles.includes("technician")) {
    return (
      <AppShell role="technician">
        <AddRolePrompt role="technician" />
      </AppShell>
    );
  }
  // Technicians name their profile before anything else.
  if (!(await getMyTechnician(viewer.id))) redirect("/onboarding/pro");
  return <AppShell role="technician">{children}</AppShell>;
}
