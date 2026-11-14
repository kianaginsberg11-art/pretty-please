import Link from "next/link";
import { Search, Sparkles, Users } from "lucide-react";
import { Wordmark } from "@/components/ui/wordmark";

export const metadata = { title: "How will you use Pretty Please?" };

const OPTIONS = [
  {
    role: "customer",
    title: "I'm looking for beauty services.",
    body: "Find technicians near campus, compare prices and book appointments.",
    icon: Search,
  },
  {
    role: "technician",
    title: "I offer beauty services.",
    body: "Show your work, set your prices and manage bookings in one place.",
    icon: Sparkles,
  },
  {
    role: "both",
    title: "Both!",
    body: "Book appointments and run your own services. Switch anytime.",
    icon: Users,
  },
] as const;

export default function RoleStep() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col px-5 py-6">
      <Wordmark />
      <main className="flex flex-1 flex-col justify-center py-10">
        <h1 className="font-display text-[32px] font-semibold leading-tight tracking-[-0.02em]">
          How will you use Pretty Please?
        </h1>
        <p className="mt-2 text-ink-muted">You can add the other role later in settings.</p>
        <ul className="mt-8 flex flex-col gap-3">
          {OPTIONS.map(({ role, title, body, icon: Icon }) => (
            <li key={role}>
              {/* TODO(milestone 2): the chosen role is saved during sign-up. */}
              <Link
                href={`/signup?role=${role}`}
                className="flex items-start gap-4 rounded-card border border-line bg-surface p-4 transition-colors hover:border-blush hover:bg-blush-tint/40"
              >
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-blush-tint text-blush-strong">
                  <Icon aria-hidden className="size-5" />
                </span>
                <span>
                  <span className="block font-semibold text-ink">{title}</span>
                  <span className="mt-0.5 block text-sm text-ink-muted">{body}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
