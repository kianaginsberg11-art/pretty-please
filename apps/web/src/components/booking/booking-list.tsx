import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { formatCents } from "@pp/core";
import { StatusPill } from "@/components/ui/badges";
import type { BookingRow } from "@/lib/bookings";
import { formatClock, formatDay } from "@/lib/format";

export function BookingList({ rows, hrefBase, who }: { rows: (BookingRow & { who?: string })[]; hrefBase: string; who: "technician" | "customer" }) {
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
      {rows.map((b) => {
        const tz = b.service_snapshot.timezone ?? "America/Los_Angeles";
        return (
          <li key={b.id}>
            <Link href={`${hrefBase}/${b.id}`} className="flex items-center gap-4 px-4 py-4 hover:bg-surface-muted md:px-5">
              <span className="w-14 shrink-0 text-center">
                <span className="block text-xs font-medium text-ink-muted uppercase">{formatDay(b.starts_at, tz).split(",")[0]}</span>
                <span className="block font-display text-2xl leading-none font-semibold">{new Date(b.starts_at).toLocaleDateString("en-US", { day: "numeric", timeZone: tz })}</span>
                <span className="block text-xs text-ink-muted">{new Date(b.starts_at).toLocaleDateString("en-US", { month: "short", timeZone: tz })}</span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{b.service_snapshot.title}</span>
                <span className="block truncate text-sm text-ink-muted">
                  {formatClock(b.starts_at, tz)} · {who === "technician" ? b.service_snapshot.technician_name : b.who} · {formatCents(b.total_cents)}
                </span>
                <span className="mt-1.5 flex flex-wrap gap-1.5">
                  <StatusPill status={b.status} />
                  {b.proposed_starts_at && b.status === "confirmed" ? <span className="rounded-full bg-[#E3ECF3] px-2.5 py-1 text-xs font-medium text-[#2D4F69]">New time suggested</span> : null}
                </span>
              </span>
              <ChevronRight aria-hidden className="size-5 shrink-0 text-ink-muted" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
