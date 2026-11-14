import { PageTitle } from "@/components/ui/states";

export const metadata = { title: "Applications" };

export default function AdminApplicationsPage() {
  return (
    <>
      <PageTitle title="Applications" />
      <p className="rounded-card border border-dashed border-line bg-surface px-5 py-8 text-sm text-ink-muted">
        Technician applications waiting for review will appear here.
      </p>
    </>
  );
}
