import { AdminNav } from "@/components/admin/admin-nav";
import { Wordmark } from "@/components/ui/wordmark";

export const metadata = { title: { default: "Admin", template: "%s · Admin · Pretty Please" } };

// TODO(milestone 4): server-side admin role check (redirect non-admins). Until then
// these pages show no data, and every admin action is already enforced in SQL.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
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
