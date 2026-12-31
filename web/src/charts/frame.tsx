import { tickText } from './scale';

/** What every full chart has around its marks: the scale on its left and the tooltip. */

export function YAxis({
  ticks,
  baseline,
  y,
  left,
  right,
}: {
  ticks: number[];
  /** The tick drawn as the heavy line. */
  baseline: number;
  y: (value: number) => number;
  left: number;
  right: number;
}) {
  return (
    <>
      {ticks.map((t) => (
        <g key={t}>
          <line
            x1={left}
            x2={right}
            y1={y(t)}
            y2={y(t)}
            stroke={t === baseline ? 'var(--control)' : 'var(--grid)'}
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          />
          <text
            x={left - 10}
            y={y(t) + 4}
            textAnchor="end"
            fontSize="12"
            fill="var(--muted)"
            style={{ fontVariantNumeric: 'tabular-nums' }}
          >
            {tickText(t)}
          </text>
        </g>
      ))}
    </>
  );
}

/** Sits beside `x`, on whichever side of it has room. */
export function ChartTip({
  x,
  top,
  onLeft,
  title,
  rows,
}: {
  x: number;
  top: number;
  onLeft: boolean;
  title: string;
  rows: { name: string; colour: string; text: string }[];
}) {
  return (
    <div
      className="chart-tip"
      style={{
        left: onLeft ? x - 12 : x + 12,
        top,
        transform: onLeft ? 'translateX(-100%)' : undefined,
      }}
    >
      <div className="chart-tip-date">{title}</div>
      {rows.map((r) => (
        <div className="chart-tip-row" key={r.name}>
          <i style={{ background: r.colour }} />
          {r.name}
          <b>{r.text}</b>
        </div>
      ))}
    </div>
  );
}
