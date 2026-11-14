import { Search } from "lucide-react";

/** A plain GET form, so search works without JavaScript and URLs are shareable. */
export function SearchBar({ defaultValue = "" }: { defaultValue?: string }) {
  return (
    <form action="/search" role="search" className="relative">
      <label htmlFor="q" className="sr-only">
        Search services or technicians
      </label>
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-ink-muted" />
      <input
        id="q"
        name="q"
        type="search"
        defaultValue={defaultValue}
        placeholder="Search nails, lashes, makeup, or technicians..."
        className="h-13 w-full rounded-full border border-line bg-surface pr-4 pl-12 text-[15px] text-ink placeholder:text-ink-muted/80 focus:border-blush-strong focus:outline-none"
      />
    </form>
  );
}
