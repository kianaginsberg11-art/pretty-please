"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import { clsx } from "clsx";

const WORDS = ["", "Poor", "Fair", "Good", "Great", "Excellent"];

/** Five radio buttons drawn as stars; works with the keyboard like any radio group. */
export function StarInput({ name = "rating", initial, error, label }: { name?: string; initial?: number; error?: string; label: string }) {
  const [value, setValue] = useState(initial ?? 0);
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <fieldset aria-describedby={error ? `${name}-error` : undefined}>
      <legend className="mb-2 font-medium">{label}</legend>
      <div className="flex items-center gap-1" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="cursor-pointer rounded-none p-1 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-blush-strong" onMouseEnter={() => setHover(n)}>
            <input type="radio" name={name} value={n} checked={value === n} onChange={() => setValue(n)} className="sr-only" />
            <Star aria-hidden className={clsx("size-9", n <= shown ? "fill-blush-strong text-blush-strong" : "text-line")} strokeWidth={1.5} />
            <span className="sr-only">{n} {n === 1 ? "star" : "stars"}, {WORDS[n]}</span>
          </label>
        ))}
        <span className="ml-2 text-sm text-ink-muted" aria-hidden>{WORDS[shown]}</span>
      </div>
      {error ? <p id={`${name}-error`} className="mt-1 text-sm text-danger">{error}</p> : null}
    </fieldset>
  );
}
