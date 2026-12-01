import Link from "next/link";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { HOME_BY_ROLE } from "@/lib/nav";
import { ButtonLink } from "@/components/ui/button";
import { Wordmark } from "@/components/ui/wordmark";

// The services Pretty Please launches with, set as the page's one big gesture.
const SERVICES = ["nails", "lashes", "brows", "hair", "makeup", "skincare"];

export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const viewer = await getViewer();
  if (viewer) redirect(viewer.onboardingDone ? HOME_BY_ROLE[viewer.activeRole] : "/onboarding");
  const { deleted } = await searchParams;
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 pt-5 md:px-8 md:pt-8">
        <Wordmark />
        <Link href="/login" className="rounded-none px-4 py-2 text-sm font-medium text-ink hover:bg-surface-muted">
          Log in
        </Link>
      </header>

      <main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-10 px-5 py-10 md:grid-cols-[1.1fr_1fr] md:gap-16 md:px-8">
        <section aria-labelledby="welcome-title" className="order-2 md:order-1">
          {deleted ? (
            <p role="status" className="mb-6 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink">
              Your account has been deleted.
            </p>
          ) : null}
          <h1
            id="welcome-title"
            className="max-w-[14ch] font-display text-[40px] font-semibold leading-[1.02] tracking-[-0.03em] text-ink sm:text-[52px] md:text-[64px]"
          >
            Your campus, booked beautifully.
          </h1>
          <p className="mt-5 max-w-[42ch] text-[17px] leading-relaxed text-ink-muted">
            Discover beauty services around your campus. See real work, real prices and reviews from real
            appointments, then book in a few taps.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <ButtonLink href="/onboarding/role" size="lg">
              Get started
            </ButtonLink>
            <ButtonLink href="/explore" variant="secondary" size="lg">
              Browse without an account
            </ButtonLink>
          </div>
          <p className="mt-6 text-sm text-ink-muted">
            Starting at Cal Poly San Luis Obispo.
          </p>
        </section>

        <ul
          aria-label="Services you can book"
          className="order-1 select-none font-display leading-[0.92] tracking-[-0.04em] md:order-2"
        >
          {SERVICES.map((s, i) => (
            <li
              key={s}
              className="text-[44px] font-medium sm:text-[64px] md:text-[84px]"
              style={{
                // A fade from blush-strong toward the blush tint: each line a little quieter,
                // never below 3:1 contrast for large text.
                color: `color-mix(in oklab, var(--pp-blush-strong) ${100 - i * 4.5}%, var(--pp-blush-tint))`,
                fontVariationSettings: `"SOFT" 100, "opsz" 144`,
                fontStyle: i % 2 ? "italic" : "normal",
              }}
            >
              {s}
            </li>
          ))}
        </ul>
      </main>

      <footer className="mx-auto flex w-full max-w-6xl gap-5 px-5 pb-5 text-xs text-ink-muted md:px-8">
        <Link href="/legal/terms" className="py-3 hover:text-ink">Terms of Service</Link>
        <Link href="/legal/privacy" className="py-3 hover:text-ink">Privacy Policy</Link>
      </footer>
    </div>
  );
}
