import { PageTitle } from "@/components/ui/states";

export const metadata = { title: "Users" };

export default function AdminUsersPage() {
  return (
    <>
      <PageTitle title="Users" />
      <p className="rounded-card border border-dashed border-line bg-surface px-5 py-8 text-sm text-ink-muted">
        Search accounts, review status, suspend or restore.
      </p>
    </>
  );
}
