import { clsx } from "clsx";
import { publicUrl } from "@/lib/storage";

/** Profile photo, or initials on blush when there isn't one yet. */
export function Avatar({ path, name, size = 64, className }: { path: string | null; name: string; size?: number; className?: string }) {
  const url = publicUrl("avatars", path);
  const initials = name
    .split(/\s+/)
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" width={size} height={size} className={clsx("shrink-0 rounded-full object-cover", className)} style={{ width: size, height: size }} />
  ) : (
    <span
      aria-hidden
      className={clsx("grid shrink-0 place-items-center rounded-full bg-blush-tint font-display font-semibold text-blush-strong", className)}
      style={{ width: size, height: size, fontSize: size * 0.36 }}
    >
      {initials || "?"}
    </span>
  );
}
