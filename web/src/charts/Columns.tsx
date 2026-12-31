import { useState } from 'react';
import { DASH, num } from '../format';
import { ChartTip, YAxis } from './frame';
import { axisWidth, namedColumns, niceScale } from './scale';
import { useWidth } from './useWidth';

/**
 * A column per period, from zero, and behind each, wider and grey, the same period of what it is
 * held against. So the grey shows on both sides of a shorter column and over the top of it.
 */
export function Columns({
  labels,
  short,
  name,
  values,
  colour,
  current,
  behind,
  unit,
  decimals = 1,
  usual,
  tipLabels = labels,
  summary,
  height: tallest = 300,
}: {
  labels: string[];
  /** What the axis says instead where the labels would touch. */
  short: string[];
  name: string;
  /** Null for a period still to come. */
  values: (number | null)[];
  colour: string;
  /** The one still in progress among finished ones, drawn in the accent. */
  current?: number;
  behind: { name: string; values: number[] } | null;
  unit: string;
  decimals?: number;
  /** A dashed line across the plot at what is usual. */
  usual?: number | null;
  /** What the hover tooltip names each column by; the axis labels when left out. */
  tipLabels?: string[];
  /** The chart in words, where every column read out would be too many. */
  summary?: string;
  height?: number;
}) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  /* A phone gets a shorter plot, as every chart does. */
  const height = width < 520 ? Math.min(tallest, 220) : tallest;
  const padRight = 8;
  const padTop = 10;
  const padBottom = 26;

  const all = [...values, ...(behind?.values ?? [])].filter((v): v is number => v != null);
  const { lo, hi, ticks } = niceScale(0, Math.max(0, usual ?? 0, ...all));
  const padLeft = axisWidth(ticks);
  const plotW = Math.max(1, width - padLeft - padRight);
  const plotH = height - padTop - padBottom;
  const y = (v: number) => padTop + plotH - ((v - lo) / (hi - lo)) * plotH;

  const band = plotW / labels.length;
  const centre = (i: number) => padLeft + (i + 0.5) * band;
  const wide = Math.min(48, band * 0.72);
  const narrow = behind == null ? wide : wide * 0.56;
  const onAxis = band < 36 ? short : labels;
  /* 12px figures and letters are about 7px each, and need some air between them. */
  const labelWidth = Math.max(0, ...onAxis.map((label) => label.length)) * 7;
  const named = namedColumns(labels.length, band, labelWidth + (onAxis === labels ? 14 : 8));
  const colourOf = (i: number) => (i === current ? 'var(--accent)' : colour);

  const column = (i: number, value: number, columnWidth: number) => {
    const top = y(value);
    const tall = y(0) - top;
    const r = Math.min(4, tall, columnWidth / 3);
    const left = centre(i) - columnWidth / 2;
    return `M${left} ${y(0)}V${top + r}q0 ${-r} ${r} ${-r}h${columnWidth - 2 * r}q${r} 0 ${r} ${r}V${y(0)}z`;
  };

  const text = (value: number | null | undefined) =>
    value == null ? DASH : `${num(value, decimals)}${unit && ` ${unit}`}`;
  const said = tipLabels
    .map((label, i) =>
      [`${label} ${values[i] == null ? 'still to come' : text(values[i])}`, behind && text(behind.values[i])]
        .filter(Boolean)
        .join(' against '),
    )
    .join(', ');

  function onMove(event: React.PointerEvent<SVGSVGElement>) {
    const px = event.clientX - event.currentTarget.getBoundingClientRect().left;
    const index = Math.floor((px - padLeft) / band);
    setHover(Math.max(0, Math.min(labels.length - 1, index)));
  }

  return (
    <div ref={ref} className="chart" style={{ width: '100%' }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width={width}
        height={height}
        style={{ display: 'block', touchAction: 'pan-y' }}
        role="img"
        aria-label={summary ?? `${behind ? `${name} against ${behind.name}` : name}: ${said}`}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        <YAxis ticks={ticks} baseline={0} y={y} left={padLeft} right={width - padRight} />
        {hover != null && (
          <rect
            x={padLeft + hover * band}
            y={padTop}
            width={band}
            height={plotH}
            fill="var(--grid)"
          />
        )}
        {behind?.values.map(
          (v, i) => v > 0 && <path key={i} d={column(i, v, wide)} fill="var(--chart-2-dim)" />,
        )}
        {values.map(
          (v, i) => v != null && v > 0 && <path key={i} d={column(i, v, narrow)} fill={colourOf(i)} />,
        )}
        {usual != null && (
          <line
            x1={padLeft}
            x2={width - padRight}
            y1={y(usual)}
            y2={y(usual)}
            stroke="var(--text)"
            strokeWidth="1.5"
            strokeDasharray="4 4"
          />
        )}
        {named.map((i) => (
          <text
            key={i}
            /* The last name would run past the edge, centred under a thin column. */
            x={Math.min(centre(i), width - labelWidth / 2)}
            y={height - 6}
            textAnchor="middle"
            fontSize="12"
            fill="var(--muted)"
          >
            {onAxis[i]}
          </text>
        ))}
      </svg>
      {hover != null && (
        <ChartTip
          x={centre(hover)}
          top={padTop}
          onLeft={hover >= labels.length / 2}
          title={tipLabels[hover]!}
          rows={[
            { name, colour: colourOf(hover), text: text(values[hover]) },
            ...(behind
              ? [{ name: behind.name, colour: 'var(--chart-2-dim)', text: text(behind.values[hover]) }]
              : []),
          ]}
        />
      )}
    </div>
  );
}

export function ColumnLegend({ marks }: { marks: { name: string; colour: string }[] }) {
  return (
    <div className="legend">
      {marks.map((m) => (
        <span key={m.name}>
          <svg width="10" height="12" aria-hidden="true">
            <rect width="10" height="12" rx="3" fill={m.colour} />
          </svg>
          {m.name}
        </span>
      ))}
    </div>
  );
}
