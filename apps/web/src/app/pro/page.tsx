import Link from "next/link";
import { ChevronRight, Inbox } from "lucide-react";
import { EmptyState, PageTitle } from "@/components/ui/states";

export const metadata = { title: "Dashboard" };

// The application really is a sequence, so it is numbered.
const SETUP_STEPS = [
  { href: "/pro/profile", title: "Create your profile", body: "Name, photo, bio and where you work." },
  { href: "/pro/services", title: "Add services and prices", body: "What you offer, how long it takes, what it costs." },
  { href: "/pro/services#portfolio", title: "Upload your work", body: "Photos of sets you've done, with the price for each." },
  { href: "/pro/calendar", title: "Set your hours", body: "When clients can request appointments." },
  { href: "/pro/profile#submit", title: "Submit for review", body: "We check your profile, then you're bookable. Your free month starts then." },
];

export default function DashboardPage() {
  // TODO(milestone 3+): read real progress, pending requests, messages and stats.
  return (
    <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
      <section aria-labelledby="setup-title">
        <PageTitle title="Get bookable" subtitle="Five steps before clients can find you." />
        <h2 id="setup-title" className="sr-only">Application steps</h2>
        <ol className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
          {SETUP_STEPS.map((step, i) => (
            <li key={step.title}>
              <Link href={step.href} className="flex items-center gap-4 px-4 py-4 hover:bg-surface-muted md:px-5">
                <span className="grid size-8 shrink-0 place-items-center rounded-full border border-line font-display text-sm font-semibold text-ink-muted">
                  {i + 1}
                </span>
                <span className="flex-1">
                  <span className="block font-medium text-ink">{step.title}</span>
                  <span className="block text-sm text-ink-muted">{step.body}</span>
                </span>
                <ChevronRight aria-hidden className="size-5 text-ink-muted" />
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="actions-title" className="lg:pt-[76px]">
        <h2 id="actions-title" className="mb-3 text-lg font-semibold">Needs your attention</h2>
        <EmptyState
          icon={Inbox}
          title="Nothing waiting"
          body="New booking requests, unread messages and schedule changes will collect here."
        />
      </section>
    </div>
  );
}
