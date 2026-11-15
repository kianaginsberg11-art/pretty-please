import { RANGES } from "@/lib/admin-range";

const select = "h-11 rounded-xl border border-line bg-surface px-3 text-[16px]";

/** Dates and college filter shared by the analytics and finance pages (a plain GET form). */
export function RangeFilter({
  action,
  today,
  custom,
  days,
  from,
  to,
  college,
  colleges,
}: {
  action: string;
  today: string;
  custom: boolean;
  days: number;
  from?: string;
  to?: string;
  college: string | null;
  colleges: { id: string; name: string; short_name: string | null }[];
}) {
  return (
    <form action={action} className="mb-6 flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1 text-sm font-medium">
        Dates
        <select name="range" defaultValue={custom ? "" : String(days)} className={select}>
          {RANGES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          <option value="">Custom (use the dates)</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">From<input type="date" name="from" max={today} defaultValue={from} className={select} /></label>
      <label className="flex flex-col gap-1 text-sm font-medium">To<input type="date" name="to" max={today} defaultValue={to} className={select} /></label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        College
        <select name="college" defaultValue={college ?? ""} className={select}>
          <option value="">All colleges</option>
          {colleges.map((c) => <option key={c.id} value={c.id}>{c.short_name ?? c.name}</option>)}
        </select>
      </label>
      <button type="submit" className="h-11 rounded-full bg-ink px-5 text-sm font-medium text-bg">Update</button>
    </form>
  );
}
