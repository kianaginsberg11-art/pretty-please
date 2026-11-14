import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { logOut } from "@/app/auth/actions";
import { buttonClass } from "@/components/ui/button";
import { supportEmail } from "@/lib/env";
import { formatDate } from "@/lib/format";

/** Shown in place of the app to people whose account an admin has suspended. */
export function SuspendedNotice({ at, reason }: { at: string; reason: string | null }) {
  const email = supportEmail();
  return (
    <section aria-labelledby="suspended-title" className="mx-auto flex max-w-lg flex-col items-center py-10 text-center">
      <span className="mb-4 grid size-12 place-items-center rounded-full bg-[#FBEDEF] text-danger">
        <ShieldAlert aria-hidden className="size-6" strokeWidth={1.75} />
      </span>
      <h1 id="suspended-title" className="font-display text-[28px] font-semibold leading-tight tracking-[-0.02em]">
        Your account is suspended
      </h1>
      <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">
        Since {formatDate(at)}, you can&apos;t book, message or report, and your technician profile is hidden from clients.
      </p>
      {reason ? (
        <p className="mt-5 w-full rounded-card border border-line bg-surface px-4 py-3 text-left text-sm">
          <span className="font-medium">Reason:</span> {reason}
        </p>
      ) : null}
      <p className="mt-5 text-sm text-ink-muted">
        {email ? (
          <>
            If you think this is a mistake, email{" "}
            <a href={`mailto:${email}`} className="font-medium text-blush-strong underline underline-offset-4">
              {email}
            </a>
            .
          </>
        ) : (
          "If you think this is a mistake, contact Pretty Please support."
        )}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <form action={logOut}>
          <button type="submit" className={buttonClass("secondary")}>
            Log out
          </button>
        </form>
        <Link href="/settings/delete" className={buttonClass("ghost")}>
          Delete account
        </Link>
      </div>
    </section>
  );
}
