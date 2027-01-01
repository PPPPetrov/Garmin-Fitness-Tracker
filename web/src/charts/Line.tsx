import { useId, useState } from 'react';
import { DASH } from '../format';
import { ChartTip, YAxis } from './frame';
import { areaPath, linePath, lonePoints } from './linePath';
import { axisWidth, niceScale } from './scale';
import { useWidth } from './useWidth';

export interface Series {
  name: string;
  colour: string;
  width?: number;
  values: (number | null)[];
  /** The line this one is read against: dashed, so it is not told apart by colour alone. */
  dashed?: boolean;
  /**
   * The line the chart is about: a dot on its last value and, on a scale that reaches zero, a
   * soft fill down to it. Over a cut scale a fill would make a small change look like a big one.
   */
  lead?: boolean;
  /**
   * From this index on the series is a projection and is drawn in `dimColour`. The two
   * parts share the point at this index, so the line stays continuous.
   */
  dimFrom?: number;
  dimColour?: string;
}

export interface Annotation {
  index: number;
  value: number;
  label: string;
}

interface Props {
  labels: string[];
  series: Series[];
  height?: number;
  /** Index positions to label on the x axis. Four to eight, flat, never rotated. */
  xTicks?: number[];
  yUnit?: string;
  /** A 1px dashed horizontal reference, e.g. the zero line for form. */
  reference?: { value: number; label?: string };
  /** The event that matters: a 1px marker and a 12px label in a reserved row above. */
  annotations?: Annotation[];
  /** What the hover tooltip names each point by; the axis labels when left out. */
  tipLabels?: string[];
  /** How the hover tooltip prints a value. */
  format?: (value: number) => string;
  /**
   * Whether the scale reaches down to zero. On by default, so a load reads from nothing;
   * off for a ratio such as efficiency, whose whole range sits far above zero and whose
   * movement would flatten into a line against it.
   */
  includeZero?: boolean;
  /** The smallest step of the scale: 0.1 for a figure given to one decimal. Any step when left out. */
  finest?: number;
  /** Points resting on an estimate, marked by a thin band along the foot of the plot. */
  lessSure?: boolean[];
  /** The chart in words, for a screen reader. */
  summary?: string;
}

/** The runs of marked points, each by its first and last index. */
function runs(marks: readonly boolean[]): [number, number][] {
  const found: [number, number][] = [];
  marks.forEach((on, i) => {
    if (!on) return;
    const last = found.at(-1);
    if (last && last[1] === i - 1) last[1] = i;
    else found.push([i, i]);
  });
  return found;
}

export function LineChart({
  labels,
  series,
  height: tallest = 196,
  xTicks,
  yUnit,
  reference,
  annotations = [],
  tipLabels,
  format = (v) => String(Math.round(v)),
  includeZero = true,
  finest,
  lessSure,
  summary,
}: Props) {
  const clipId = useId();
  const fillId = useId();
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  /* A phone gets a shorter plot, so the next card starts on the same screen. */
  const height = width < 520 ? Math.min(tallest, 220) : tallest;
  const padRight = 8;
  /* The label row is reserved only when there is a label, so a chart without one has no
     dead band above it. */
  const padTop = annotations.length > 0 ? 26 : 10;
  const padBottom = 26;

  const all = series.flatMap((s) => s.values).filter((v): v is number => v != null);
  if (all.length === 0 || labels.length === 0) {
    return <p className="state">No data in this range.</p>;
  }

  const dataMin = Math.min(...all, reference ? reference.value : Infinity);
  const dataMax = Math.max(...all, reference ? reference.value : -Infinity);
  const { lo, hi, ticks } = niceScale(
    includeZero ? Math.min(dataMin, 0) : dataMin,
    dataMax,
    finest,
  );
  const padLeft = axisWidth(ticks);
  /* The heavy line is zero wherever zero is on the scale, not the lowest tick: a form
     chart that crosses zero reads from it, not from its floor. */
  const baseline = lo < 0 && hi > 0 ? 0 : lo;

  const plotW = Math.max(1, width - padLeft - padRight);
  const plotH = height - padTop - padBottom;
  const x = (i: number) =>
    padLeft + (labels.length === 1 ? plotW / 2 : (i / (labels.length - 1)) * plotW);
  const y = (v: number) => padTop + plotH - ((v - lo) / (hi - lo)) * plotH;

  /* 3 labels on a phone, 4 on a tablet, 5 on a wide plot: they never collide. */
  const wanted = plotW < 360 ? 3 : plotW < 620 ? 4 : 5;
  const tickCount = Math.min(wanted, labels.length);
  const tickIndices =
    xTicks ??
    Array.from({ length: tickCount }, (_, k) =>
      Math.round((k * (labels.length - 1)) / Math.max(1, tickCount - 1)),
    );

  const place = (values: (number | null)[]) =>
    values.map((v, i) => (v == null ? null : { x: x(i), y: y(v) }));

  /** Straight segments, broken wherever the data is missing rather than interpolated. */
  const path = (values: (number | null)[]) => linePath(place(values));

  function onMove(event: React.PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - box.left;
    const index = Math.round(((px - padLeft) / plotW) * (labels.length - 1));
    setHover(Math.max(0, Math.min(labels.length - 1, index)));
  }

  const hx = hover == null ? 0 : x(hover);

  return (
    <div ref={ref} className="chart" style={{ width: '100%' }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width={width}
        height={height}
        style={{ display: 'block', touchAction: 'pan-y' }}
        role="img"
        aria-label={
          summary ?? `${series.map((s) => s.name).join(', ')}${yUnit ? ` in ${yUnit}` : ''}`
        }
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        <defs>
          <clipPath id={clipId}>
            {/* Wide enough for the dot of a point that stands alone at either end. */}
            <rect x={padLeft - 4} y={padTop - 2} width={plotW + 8} height={plotH + 4} />
          </clipPath>
          {series.map(
            (s, k) =>
              s.lead && (
                <linearGradient key={s.name} id={`${fillId}-${k}`} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0" stopColor={s.colour} stopOpacity="0.2" />
                  <stop offset="1" stopColor={s.colour} stopOpacity="0" />
                </linearGradient>
              ),
          )}
        </defs>

        <YAxis ticks={ticks} baseline={baseline} y={y} left={padLeft} right={width - padRight} />

        {reference && (
          <g>
            <line
              x1={padLeft}
              x2={width - padRight}
              y1={y(reference.value)}
              y2={y(reference.value)}
              stroke="var(--muted)"
              strokeWidth="1"
              strokeDasharray="4 4"
              vectorEffect="non-scaling-stroke"
            />
            {reference.label && (
              <text
                x={width - padRight}
                y={y(reference.value) - 5}
                textAnchor="end"
                fontSize="12"
                fill="var(--muted)"
              >
                {reference.label}
              </text>
            )}
          </g>
        )}

        {annotations.map((a) => {
          const ax = x(a.index);
          /* The label sits on whichever side of its marker leaves it inside the plot. */
          const anchor =
            ax > padLeft + plotW * 0.72 ? 'end' : ax < padLeft + plotW * 0.1 ? 'start' : 'middle';
          return (
            <g key={a.label}>
              <line
                x1={ax}
                x2={ax}
                y1={padTop - 6}
                y2={padTop + plotH}
                stroke="var(--control)"
                strokeWidth="1"
              />
              <text
                x={ax}
                y={padTop - 12}
                textAnchor={anchor}
                fontSize="12"
                fontWeight="500"
                fill="var(--text)"
              >
                {a.label}
              </text>
            </g>
          );
        })}

        {lessSure &&
          runs(lessSure).map(([from, to]) => (
            <rect
              key={from}
              x={x(from) - 1}
              y={padTop + plotH + 4}
              width={Math.max(3, x(to) - x(from) + 2)}
              height="3"
              rx="1.5"
              fill="var(--chart-1-dim)"
            />
          ))}

        <g clipPath={`url(#${clipId})`}>
          {series.map(
            (s, k) =>
              s.lead &&
              includeZero && (
                <path
                  key={s.name}
                  d={areaPath(place(s.values), y(baseline))}
                  fill={`url(#${fillId}-${k})`}
                />
              ),
          )}
          {series.map((s) => {
            const line = (d: string, stroke: string, part: string) => (
              <path
                key={`${s.name}-${part}`}
                d={d}
                fill="none"
                stroke={stroke}
                strokeWidth={s.width ?? 2}
                strokeDasharray={s.dashed ? '4 4' : undefined}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            );
            const from = s.dimFrom;
            if (from === undefined) return line(path(s.values), s.colour, 'all');
            return [
              line(path(s.values.map((v, i) => (i > from ? null : v))), s.colour, 'measured'),
              line(
                path(s.values.map((v, i) => (i < from ? null : v))),
                s.dimColour ?? s.colour,
                'projected',
              ),
            ];
          })}
          {series.flatMap((s) =>
            lonePoints(place(s.values)).map((p) => (
              <circle key={`${s.name}-${p.x}`} cx={p.x} cy={p.y} r="3" fill={s.colour} />
            )),
          )}
        </g>

        {hover == null &&
          series.map((s) => {
            const last = s.lead ? place(s.values).filter((p) => p != null).at(-1) : null;
            return last && <circle key={s.name} cx={last.x} cy={last.y} r="4.5" fill={s.colour} />;
          })}

        {hover != null && (
          <g pointerEvents="none">
            <line
              x1={hx}
              x2={hx}
              y1={padTop}
              y2={padTop + plotH}
              stroke="var(--control)"
              strokeWidth="1"
            />
            {series.map((s) => {
              const v = s.values[hover];
              return v == null ? null : (
                <circle
                  key={s.name}
                  cx={hx}
                  cy={y(v)}
                  r="4"
                  fill="var(--surface)"
                  stroke={
                    s.dimFrom !== undefined && hover >= s.dimFrom
                      ? (s.dimColour ?? s.colour)
                      : s.colour
                  }
                  strokeWidth="2"
                />
              );
            })}
          </g>
        )}

        {tickIndices.map((i, k) => (
          <text
            key={`${labels[i]}-${i}`}
            x={x(i)}
            y={height - 6}
            textAnchor={k === 0 ? 'start' : k === tickIndices.length - 1 ? 'end' : 'middle'}
            fontSize="12"
            fill="var(--muted)"
          >
            {labels[i]}
          </text>
        ))}
      </svg>

      {hover != null && (
        <ChartTip
          x={hx}
          top={padTop}
          onLeft={hx > padLeft + plotW * 0.62}
          title={`${(tipLabels ?? labels)[hover]!}${lessSure?.[hover] ? ' · less sure' : ''}`}
          rows={[...series].reverse().map((s) => {
            const v = s.values[hover];
            return { name: s.name, colour: s.colour, text: v == null ? DASH : format(v) };
          })}
        />
      )}
    </div>
  );
}

/** A legend for the card header; each swatch is the line it explains. */
export function LineLegend({
  series,
}: {
  series: { name: string; colour: string; dashed?: boolean; title?: string }[];
}) {
  return (
    <div className="legend">
      {series.map((s) => (
        <span key={s.name} title={s.title}>
          <svg width="16" height="12" aria-hidden="true">
            <line
              x1="1.25"
              x2="14.75"
              y1="6"
              y2="6"
              stroke={s.colour}
              strokeWidth="2.5"
              strokeLinecap={s.dashed ? 'butt' : 'round'}
              strokeDasharray={s.dashed ? '3.5 2' : undefined}
            />
          </svg>
          {s.name}
        </span>
      ))}
    </div>
  );
}

/** The mark along the foot of a chart, for its legend. */
export const LESS_SURE = {
  name: 'Less sure',
  colour: 'var(--chart-1-dim)',
  title: 'A ride in the six weeks before was estimated from power, or not measured at all',
};
