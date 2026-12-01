import Link from "next/link";
import { clsx } from "clsx";

/** The "pp" monogram tile: app icon and compact mark. */
export function Monogram({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={clsx(
        "inline-grid size-8 place-items-center bg-blush-strong font-display text-[15px] italic leading-none text-bg",
        className,
      )}
    >
      pp
    </span>
  );
}

/** The Pretty Please script logo (espresso on light backgrounds). */
export function Wordmark({ href = "/", size = "md" }: { href?: string; size?: "md" | "lg" }) {
  return (
    <Link href={href} className="inline-flex shrink-0 items-center" aria-label="Pretty Please home">
      {/* eslint-disable-next-line @next/next/no-img-element -- small static logo; no optimisation needed */}
      <img
        src="/logo.png"
        alt=""
        width={480}
        height={282}
        className={clsx("block w-auto", size === "lg" ? "h-16" : "h-11")}
      />
    </Link>
  );
}
