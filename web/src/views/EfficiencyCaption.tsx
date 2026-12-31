import type { PerformanceReport } from '../api';
import { thisYear } from '../format';
import { Delta } from '../ui';
import { spanLabel } from './performanceCopy';

/**
 * What an efficiency figure covers and how it moved. The months are always named: after a
 * winter without heart rate the latest span is not the last three months, and the one it is
 * held against is not the three before.
 */
export function EfficiencyCaption({ efficiency }: { efficiency: PerformanceReport['efficiency'] }) {
  const { recent, change, recentSpan, beforeSpan } = efficiency;
  if (recent == null) return <>Needs 5 road rides with heart rate within three months</>;

  const span = spanLabel(recentSpan, thisYear());
  if (change == null) return <>{span}, with nothing earlier to compare</>;
  return (
    <>
      {span},{' '}
      <Delta
        value={change}
        text={`${Math.round(Math.abs(change) * 100)}%`}
        tone={change < 0 ? 'bad' : 'good'}
      />{' '}
      on {spanLabel(beforeSpan, thisYear())}
    </>
  );
}
