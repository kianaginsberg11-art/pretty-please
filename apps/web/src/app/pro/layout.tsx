import { AddRolePrompt } from "@/components/account/add-role-prompt";
import { AppShell } from "@/components/nav/app-shell";
import { requireViewer } from "@/lib/auth";

export default async function ProLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer("/pro");
  return <AppShell role="technician">{viewer.roles.includes("technician") ? children : <AddRolePrompt role="technician" />}</AppShell>;
}
