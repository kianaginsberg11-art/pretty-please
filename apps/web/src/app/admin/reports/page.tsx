import { PageTitle } from "@/components/ui/states";

export const metadata = { title: "Reports" };

export default function AdminReportsPage() {
  return (
    <>
      <PageTitle title="Reports" />
      <p className="rounded-card border border-dashed border-line bg-surface px-5 py-8 text-sm text-ink-muted">
        Reported accounts, reviews, conversations and booking disputes.
      </p>
    </>
  );
}
