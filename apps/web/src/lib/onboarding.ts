import type { AppRole } from "@pp/core";

export type OnboardingStep = "start" | "community" | "preferences" | "pro";

/** Steps after the account basics, in order, for these roles. */
export function stepsFor(roles: readonly AppRole[]): Exclude<OnboardingStep, "start">[] {
  return [
    "community",
    ...(roles.includes("customer") ? (["preferences"] as const) : []),
    ...(roles.includes("technician") ? (["pro"] as const) : []),
  ];
}

/** The page after `step`, or null when onboarding is finished. */
export function nextStepPath(roles: readonly AppRole[], step: OnboardingStep): string | null {
  const order = stepsFor(roles);
  const from = step === "start" ? -1 : order.indexOf(step);
  const next = order[from + 1];
  return next ? `/onboarding/${next}` : null;
}
