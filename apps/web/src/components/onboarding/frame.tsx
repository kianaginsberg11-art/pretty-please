import type { ReactNode } from "react";
import type { AppRole } from "@pp/core";
import { Wordmark } from "@/components/ui/wordmark";
import { stepsFor, type OnboardingStep } from "@/lib/onboarding";

export function OnboardingFrame({
  step,
  roles,
  title,
  subtitle,
  children,
}: {
  step: OnboardingStep;
  roles: readonly AppRole[];
  title: React.ReactNode;
  subtitle?: string;
  children: ReactNode;
}) {
  const steps = stepsFor(roles);
  const index = step === "start" ? -1 : steps.indexOf(step);
  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col px-5 py-6">
      <Wordmark href="/onboarding" />
      <main className="flex flex-1 flex-col justify-center py-10">
        {index >= 0 ? (
          <div className="mb-6">
            <p className="text-sm text-ink-muted">
              Step {index + 1} of {steps.length}
            </p>
            <div className="mt-2 flex gap-1.5" aria-hidden>
              {steps.map((s, i) => (
                <span key={s} className={`h-1 flex-1 rounded-none ${i <= index ? "bg-accent" : "bg-line"}`} />
              ))}
            </div>
          </div>
        ) : null}
        <h1 className="font-display text-[30px] font-semibold leading-tight tracking-[-0.02em]">{title}</h1>
        {subtitle ? <p className="mt-2 text-ink-muted">{subtitle}</p> : null}
        <div className="mt-8">{children}</div>
      </main>
    </div>
  );
}
