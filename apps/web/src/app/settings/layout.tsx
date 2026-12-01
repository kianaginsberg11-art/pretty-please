import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { Wordmark } from "@/components/ui/wordmark";
import { requireViewer } from "@/lib/auth";
import { PROFILE_BY_ROLE } from "@/lib/nav";

/** Account settings shared by both sides of the app. */
export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer("/settings/community");
  return (
    <div className="mx-auto min-h-dvh max-w-lg px-5 py-5">
      <div className="flex items-center justify-between">
        <Wordmark href={PROFILE_BY_ROLE[viewer.activeRole]} />
      </div>
      <Link
        href={PROFILE_BY_ROLE[viewer.activeRole]}
        className="mt-6 -ml-2 inline-flex min-h-11 items-center gap-1 rounded-none px-2 text-sm font-medium text-ink-muted hover:text-ink"
      >
        <ChevronLeft aria-hidden className="size-4" />
        Back to profile
      </Link>
      <main className="pt-2 pb-10">{children}</main>
    </div>
  );
}
