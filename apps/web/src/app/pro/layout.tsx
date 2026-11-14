import { AppShell } from "@/components/nav/app-shell";

export default function ProLayout({ children }: { children: React.ReactNode }) {
  return <AppShell role="technician">{children}</AppShell>;
}
