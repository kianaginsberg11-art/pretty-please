import { notFound } from "next/navigation";
import { AdminNav } from "@/components/admin/admin-nav";
import { requireViewer } from "@/lib/auth";
import { Wordmark } from "@/components/ui/wordmark";

export const metadata = { title: { default: "Admin", template: "%s · Admin · Pretty Please" } };

// Non-admins get a 404 so the admin area isn't advertised. Every admin action is
// also checked again in the database.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer("/admin");
  if (!viewer.roles.includes("admin")) notFound();
  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4 md:px-8">
          <Wordmark href="/admin" />
          <span className="rounded-full bg-ink px-2.5 py-1 text-xs font-semibold text-bg">Admin</span>
        </div>
      </header>
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 md:grid-cols-[200px_1fr] md:gap-10 md:px-8 md:py-10">
        <aside className="min-w-0">
          <AdminNav />
        </aside>
        <main className="min-w-0">{children}</main>
      </div>
    </div>
  );
}
