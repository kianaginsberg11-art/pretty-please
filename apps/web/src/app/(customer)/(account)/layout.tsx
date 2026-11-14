import { AddRolePrompt } from "@/components/account/add-role-prompt";
import { requireViewer } from "@/lib/auth";

/** Saved, Bookings, Inbox and Profile need an account with the customer role. */
export default async function CustomerAccountLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer("/explore");
  if (!viewer.roles.includes("customer")) return <AddRolePrompt role="customer" />;
  return children;
}
