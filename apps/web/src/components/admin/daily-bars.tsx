/** One metric per chart, one series: bars per day with a hover title and a table view. */
export function DailyBars({ title, rows, unit }: { title: string; rows: { day: string; value: number }[]; unit: string }) {
  const W = 640;
  const H = 160;
  const pad = { top: 16, bottom: 22, left: 4, right: 4 };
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
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 h-40 w-full" role="img" aria-label={`${title}: ${total} ${unit} over ${n} days, most in one day ${max}.`} preserveAspectRatio="none">
        <line x1={pad.left} x2={W - pad.right} y1={pad.top} y2={pad.top} stroke="var(--pp-line, #E8DFD7)" strokeDasharray="2 4" />
        <text x={W - pad.right} y={pad.top - 4} textAnchor="end" fontSize="10" fill="#6B6670">{max}</text>
        <line x1={pad.left} x2={W - pad.right} y1={H - pad.bottom} y2={H - pad.bottom} stroke="#E8DFD7" />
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
                  fill="#A84D5D"
                  pointerEvents="none"
                />
              ) : null}
              {i % every === 0 ? (
                <text x={x + bar / 2} y={H - 6} textAnchor="middle" fontSize="10" fill="#6B6670">{label(r.day)}</text>
              ) : null}
            </g>
          );
        })}
      </svg>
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
