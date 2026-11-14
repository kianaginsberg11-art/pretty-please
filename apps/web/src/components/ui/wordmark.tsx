import Link from "next/link";
import { clsx } from "clsx";

/** The "pp" monogram tile: app icon, favicon, compact header mark. */
export function Monogram({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={clsx(
        "inline-grid size-8 place-items-center rounded-[10px] bg-blush-strong font-display text-[15px] font-semibold leading-none tracking-tight text-bg",
        className,
      )}
    >
      pp
    </span>
  );
}

export function Wordmark({ href = "/", size = "md" }: { href?: string; size?: "md" | "lg" }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2 rounded-md" aria-label="Pretty Please home">
      <Monogram className={size === "lg" ? "size-10 text-lg" : undefined} />
      <span
        className={clsx(
          "whitespace-nowrap font-display font-semibold tracking-[-0.02em] text-ink",
          size === "lg" ? "text-2xl" : "text-xl",
        )}
      >
        pretty please
      </span>
    </Link>
  );
}
