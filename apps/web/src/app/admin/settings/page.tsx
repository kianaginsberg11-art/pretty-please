import { PageTitle } from "@/components/ui/states";

export const metadata = { title: "Settings" };

export default function AdminSettingsPage() {
  return (
    <>
      <PageTitle title="Settings" />
      <p className="rounded-card border border-dashed border-line bg-surface px-5 py-8 text-sm text-ink-muted">
        Colleges, service categories, cancellation defaults and the subscription switch (off, $5/month when on).
      </p>
    </>
  );
}
