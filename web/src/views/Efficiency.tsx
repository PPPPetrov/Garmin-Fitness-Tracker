import type { EfficiencyMonth, PerformanceReport } from '../api';
import { LineChart } from '../charts/Line';
import { monthYear, thisYear } from '../format';
import { Delta } from '../ui';
import { spanLabel } from './performanceCopy';

/**
 * What an efficiency figure covers and how it moved. The months are always named: after a
 * winter without heart rate the latest span is not the last three months, and the one it is
 * held against is not the three before.
 */
export function EfficiencyCaption({ efficiency }: { efficiency: PerformanceReport['efficiency'] }) {
  const { recent, change, recentSpan, beforeSpan } = efficiency;
  if (recent == null) return <>Too few rides yet</>;

  const span = spanLabel(recentSpan, thisYear());
  if (change == null) return <>{span}</>;
  return (
    <>
      {span} ·{' '}
      <Delta
        value={change}
        text={`${Math.round(Math.abs(change) * 100)}%`}
        tone={change < 0 ? 'bad' : 'good'}
      />{' '}
      on {spanLabel(beforeSpan, thisYear())}
    </>
  );
}

/** A point a month, on a scale cut close around them: the movement is small beside the figure. */
export function EfficiencyChart({ months, height }: { months: EfficiencyMonth[]; height: number }) {
  const name = (m: EfficiencyMonth) => monthYear(`${m.month}-01`, true);
  const known = months.filter((m) => m.median != null);
  const [first, last] = [known[0], known.at(-1)];
  if (first == null || last == null) {
    return <p className="state">No month here has 3 road rides with power and heart rate.</p>;
  }
  return (
    <LineChart
      labels={months.map((m) => monthYear(`${m.month}-01`))}
      tipLabels={months.map(name)}
      height={height}
      includeZero={false}
      format={(v) => v.toFixed(2)}
      series={[
        {
          name: 'Efficiency',
          colour: 'var(--chart-1)',
          width: 2.5,
          lead: true,
          values: months.map((m) => m.median),
        },
      ]}
      summary={`Efficiency by month, ${first.median!.toFixed(2)} in ${name(first)}, ${last.median!.toFixed(2)} in ${name(last)}`}
    />
  );
}
