"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { Heart } from "lucide-react";
import { clsx } from "clsx";
import { setFavorite } from "@/app/favorites";

/**
 * Heart toggle. Logged-out visitors get a link to log in instead, so the tap
 * is never lost. `variant="overlay"` sits on a photo.
 */
export function FavoriteButton({
  technicianId,
  name,
  initial,
  signedIn,
  next,
  variant = "plain",
}: {
  technicianId: string;
  name: string;
  initial: boolean;
  signedIn: boolean;
  next: string;
  variant?: "plain" | "overlay";
}) {
  const [saved, setSaved] = useState(initial);
  const [optimistic, setOptimistic] = useOptimistic(saved);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  const cls = clsx(
    "grid size-11 shrink-0 place-items-center rounded-full transition-colors",
    variant === "overlay" ? "bg-surface/90 shadow-sm backdrop-blur hover:bg-surface" : "border border-line bg-surface hover:bg-surface-muted",
  );
  const label = optimistic ? `Remove ${name} from Saved` : `Save ${name}`;
  if (!signedIn) {
    return (
      <Link href={`/login?next=${encodeURIComponent(next)}`} aria-label={`Log in to save ${name}`} className={cls}>
        <Heart aria-hidden className="size-5 text-ink" />
      </Link>
    );
  }
  return (
    <span className="relative">
      <button
        type="button"
        aria-pressed={optimistic}
        aria-label={label}
        title={error ?? label}
        className={cls}
        onClick={() => {
          const nextValue = !optimistic;
          setError(null);
          start(async () => {
            setOptimistic(nextValue);
            const res = await setFavorite(technicianId, nextValue);
            setSaved(res.saved);
            if (res.error) setError(res.error);
          });
        }}
      >
        <Heart aria-hidden className={clsx("size-5", optimistic ? "fill-blush-strong text-blush-strong" : "text-ink")} />
      </button>
      {error ? (
        <span role="alert" className="absolute top-12 right-0 z-10 w-48 rounded-lg bg-ink px-3 py-2 text-xs text-bg">
          {error}
        </span>
      ) : null}
    </span>
  );
}
