import { linePath, lonePoints } from './linePath';
import { useWidth } from './useWidth';

/**
 * The small pictures on Overview's cards. They carry the shape and no axes: the figure beside
 * each one is the value, and the card links to the full chart.
 */

export interface MiniSeries {
  name: string;
  colour: string;
  /** Dashed as well as grey, so the second line is not told apart by colour alone. */
  dashed?: boolean;
  values: (number | null)[];
}

export function MiniLines({
  series,
  label,
  height = 72,
  includeZero = true,
}: {
  series: MiniSeries[];
  label: string;
  height?: number;
  includeZero?: boolean;
}) {
  const [ref, width] = useWidth(240);
  const all = series.flatMap((s) => s.values).filter((v): v is number => v != null);
  const count = Math.max(0, ...series.map((s) => s.values.length));

  const lo = Math.min(...all, includeZero ? 0 : Infinity);
  const hi = Math.max(...all);
  const pad = 5;
  const x = (i: number) => pad + (count < 2 ? 0.5 : i / (count - 1)) * (width - 2 * pad);
  /* Without a zero to stand on, a level line goes through the middle and not along the foot. */
  const share = (v: number) => (hi === lo && !includeZero ? 0.5 : (v - lo) / (hi - lo || 1));
  const y = (v: number) => height - pad - share(v) * (height - 2 * pad);

  return (
    <div ref={ref} className="mini">
      {all.length > 0 && (
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
          {includeZero && (
            <line x1="0" x2={width} y1={y(0)} y2={y(0)} stroke="var(--grid)" strokeWidth="1" />
          )}
          {series.map((s) => {
            const points = s.values.map((v, i) => (v == null ? null : { x: x(i), y: y(v) }));
            const last = points.filter((p) => p != null).at(-1);
            return (
              <g key={s.name}>
                <path
                  d={linePath(points)}
                  fill="none"
                  stroke={s.colour}
                  strokeWidth={s.dashed ? 1.5 : 2.25}
                  strokeDasharray={s.dashed ? '4 4' : undefined}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {lonePoints(points).map((p) => (
                  <circle key={p.x} cx={p.x} cy={p.y} r="2.5" fill={s.colour} />
                ))}
                {!s.dashed && last && <circle cx={last.x} cy={last.y} r="4" fill={s.colour} />}
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

/**
 * Where one ride stands among the others: a line from the lowest of them to the highest, a grey
 * mark at the usual one, and this one as a dot. `dot` and `mark` are shares of the line, 0 to 1.
 */
export function RangeTrack({ dot, mark, label }: { dot: number; mark: number; label: string }) {
  return (
    <div className="range" role="img" aria-label={label} title={label}>
      <div className="range-line">
        <i className="range-mark" style={{ left: `${mark * 100}%` }} />
        <i className="range-dot" style={{ left: `${dot * 100}%` }} />
      </div>
    </div>
  );
}

/** A column per period on its own track, the last one, still in progress, in the accent. */
export function MiniBars({
  values,
  titles,
  label,
}: {
  values: number[];
  titles: string[];
  label: string;
}) {
  const top = Math.max(1, ...values);
  return (
    <div className="mini-bars" role="img" aria-label={label}>
      {values.map((v, i) => (
        <span key={i} title={titles[i]} className={i === values.length - 1 ? 'now' : undefined}>
          <i style={{ height: `${(v / top) * 100}%` }} />
        </span>
      ))}
    </div>
  );
}

/**
 * A column per zone, filled to its share of the recorded time. With `values` it is the picture of
 * a whole card, tall, each column with its own time over it.
 */
export function ZoneColumns({ shares, values }: { shares: number[]; values?: string[] }) {
  const top = Math.max(0.01, ...shares);
  const said = shares
    .map((s, i) => [`zone ${i + 1}`, values?.[i], `${Math.round(s * 100)}%`].filter(Boolean).join(' '))
    .join(', ');
  return (
    <div
      className={values ? 'zone-columns zone-columns-tall' : 'zone-columns'}
      role="img"
      aria-label={`${values ? 'Time in each zone' : 'Share of recorded time'}: ${said}`}
    >
      {shares.map((s, i) => (
        <span key={i} title={`Zone ${i + 1} · ${Math.round(s * 100)}% of recorded time`}>
          {values && <em>{values[i]}</em>}
          <b>
            <i style={{ height: `${(s / top) * 100}%`, background: `var(--zone-${i + 1})` }} />
          </b>
          {i + 1}
        </span>
      ))}
    </div>
  );
}
