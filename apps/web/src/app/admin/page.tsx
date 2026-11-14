import { PageTitle } from "@/components/ui/states";

export const metadata = { title: "Overview" };

const METRICS = [
  "Registered customers",
  "Registered technicians",
  "Approved active technicians",
  "Booking requests",
  "Confirmed bookings",
  "Completed bookings",
];

export default function AdminOverview() {
  // TODO(milestone 12): live values from analytics views, with date and college filters.
  return (
    <>
      <PageTitle title="Overview" subtitle="Live once the database is connected. Demo data is never counted." />
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {METRICS.map((m) => (
          <div key={m} className="rounded-card border border-line bg-surface p-4">
            <dt className="text-sm text-ink-muted">{m}</dt>
            <dd className="mt-2 font-display text-3xl font-semibold text-ink-muted/50" aria-label="No data yet">
              –
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}
