/** One metric per chart, one series: bars per day with a hover title and a table view. */
export function DailyBars({ title, rows, unit }: { title: string; rows: { day: string; value: number }[]; unit: string }) {
  const W = 640;
  const H = 160;
  const pad = { top: 8, bottom: 2, left: 0, right: 0 };
  const max = Math.max(1, ...rows.map((r) => r.value));
  const n = Math.max(rows.length, 1);
  const slot = (W - pad.left - pad.right) / n;
  const bar = Math.max(2, slot - 2);
  const h = H - pad.top - pad.bottom;
  const total = rows.reduce((s, r) => s + r.value, 0);
  const label = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const every = Math.ceil(n / 6);
  return (
    <figure className="rounded-card border border-line bg-surface p-4">
      <figcaption className="flex items-baseline justify-between gap-3">
        <span className="font-semibold">{title}</span>
        <span className="text-sm text-ink-muted tabular-nums">{total} {unit} total</span>
      </figcaption>
      <p className="mt-3 text-right text-xs text-ink-muted tabular-nums" aria-hidden>Top: {max}</p>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-36 w-full" role="img" aria-label={`${title}: ${total} ${unit} over ${n} days, most in one day ${max}.`} preserveAspectRatio="none">
        <line x1={pad.left} x2={W - pad.right} y1={pad.top} y2={pad.top} stroke="#E8DFD7" strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />
        <line x1={pad.left} x2={W - pad.right} y1={H - pad.bottom} y2={H - pad.bottom} stroke="#E8DFD7" vectorEffect="non-scaling-stroke" />
        {rows.map((r, i) => {
          const bh = (r.value / max) * h;
          const x = pad.left + i * slot + 1;
          const y = H - pad.bottom - bh;
          return (
            <g key={r.day}>
              <rect x={pad.left + i * slot} y={pad.top} width={slot} height={h} fill="transparent">
                <title>{`${label(r.day)}: ${r.value} ${unit}`}</title>
              </rect>
              {r.value ? (
                <path
                  d={`M${x},${H - pad.bottom} V${y + Math.min(4, bh)} q0,-${Math.min(4, bh)} ${Math.min(4, bar / 2)},-${Math.min(4, bh)} H${x + bar - Math.min(4, bar / 2)} q${Math.min(4, bar / 2)},0 ${Math.min(4, bar / 2)},${Math.min(4, bh)} V${H - pad.bottom} Z`}
                  fill="#3B2A20"
                  pointerEvents="none"
                />
              ) : null}
            </g>
          );
        })}
      </svg>
      <div aria-hidden className="relative mt-1 h-4 text-[11px] text-ink-muted">
        {rows.map((r, i) =>
          i % every === 0 ? (
            <span key={r.day} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${((i + 0.5) / n) * 100}%` }}>
              {label(r.day)}
            </span>
          ) : null,
        )}
      </div>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-ink-muted">Show as a table</summary>
        <table className="mt-2 w-full text-left tabular-nums">
          <thead><tr><th className="py-1 font-medium">Day</th><th className="py-1 text-right font-medium">{unit}</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.day} className="border-t border-line"><td className="py-1">{label(r.day)}</td><td className="py-1 text-right">{r.value}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}
