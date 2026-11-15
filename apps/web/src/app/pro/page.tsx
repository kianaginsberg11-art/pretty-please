import Link from "next/link";
import { Check, ChevronRight, Inbox } from "lucide-react";
import { clsx } from "clsx";
import type { ChecklistKey } from "@pp/core";
import { StatusBanner } from "@/components/pro/status-banner";
import { SubmitApplication } from "@/components/pro/submit-button";
import { EmptyState, PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { getMyTechnician } from "@/lib/pro";
import { ApprovedDashboard } from "@/components/pro/dashboard";

export const metadata = { title: "Dashboard" };

// The application really is a sequence, so it is numbered.
const STEPS: { key: ChecklistKey; href: string; title: string; body: string }[] = [
  { key: "photo", href: "/pro/profile/edit", title: "Add a profile photo", body: "A clear photo of you." },
  { key: "about", href: "/pro/profile/edit", title: "Tell clients about you", body: "Your specialty and a short bio." },
  { key: "services", href: "/pro/services/new", title: "Add services and prices", body: "What you offer, how long it takes, what it costs." },
  { key: "portfolio", href: "/pro/portfolio", title: "Upload your work", body: "Photos of sets you've done." },
  { key: "areas", href: "/pro/profile/areas", title: "Say where you work", body: "A general area, never your address." },
  { key: "hours", href: "/pro/calendar/hours", title: "Set your hours", body: "When clients can request appointments." },
];

export default async function DashboardPage() {
  const viewer = await requireViewer("/pro");
  const tech = (await getMyTechnician(viewer.id))!;
  if (tech.status === "approved") return <ApprovedDashboard firstName={viewer.firstName} tech={tech} />;
  const done = STEPS.filter((s) => tech.checklist[s.key]).length;
  const canSubmit = tech.status === "draft" || tech.status === "rejected";

  return (
    <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
      <section aria-labelledby="setup-title" className="flex flex-col gap-5">
        <PageTitle
          title="Get bookable"
          subtitle={`${done} of ${STEPS.length} steps done`}
        />
        <StatusBanner status={tech.status} reason={tech.statusReason} slug={tech.slug} />
        <h2 id="setup-title" className="sr-only">
          Profile checklist
        </h2>
        <ol className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
          {STEPS.map((step, i) => {
            const ok = tech.checklist[step.key];
            return (
              <li key={step.key}>
                <Link href={step.href} className="flex items-center gap-4 px-4 py-4 hover:bg-surface-muted md:px-5">
                  <span
                    className={clsx(
                      "grid size-8 shrink-0 place-items-center rounded-full font-display text-sm font-semibold",
                      ok ? "bg-success text-white" : "border border-line text-ink-muted",
                    )}
                  >
                    {ok ? <Check aria-hidden className="size-4" strokeWidth={3} /> : i + 1}
                  </span>
                  <span className="flex-1">
                    <span className={clsx("block font-medium", ok ? "text-ink-muted" : "text-ink")}>
                      {step.title}
                      <span className="sr-only">{ok ? " (done)" : " (to do)"}</span>
                    </span>
                    <span className="block text-sm text-ink-muted">{step.body}</span>
                  </span>
                  <ChevronRight aria-hidden className="size-5 text-ink-muted" />
                </Link>
              </li>
            );
          })}
        </ol>
        {canSubmit ? <SubmitApplication ready={done === STEPS.length} /> : null}
      </section>

      <section aria-labelledby="actions-title" className="lg:pt-[76px]">
        <h2 id="actions-title" className="mb-3 text-lg font-semibold">
          Needs your attention
        </h2>
        <EmptyState icon={Inbox} title="Nothing waiting" body="New booking requests, unread messages and schedule changes will collect here." />
      </section>
    </div>
  );
}
