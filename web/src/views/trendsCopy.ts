import type { RideType, Week } from '../api';
import type { WeekTotal } from './ranges';

/** The five totals Trends can draw by week, each with how it is printed. */
export const TOTALS = [
  { id: 'hours', name: 'Hours', unit: 'h', decimals: 1 },
  { id: 'km', name: 'Distance', unit: 'km', decimals: 0 },
  { id: 'elevation_m', name: 'Climb', unit: 'm', decimals: 0 },
  { id: 'rides', name: 'Rides', unit: '', decimals: 0 },
  { id: 'load_points', name: 'Load', unit: 'points', decimals: 0 },
] as const satisfies readonly { id: keyof WeekTotal; name: string; unit: string; decimals: number }[];

export type TotalId = (typeof TOTALS)[number]['id'];

/** Under this many rides a percentage says more than there is: two rides on one are not "100% more". */
const MIN_COMPARED = 5;

/**
 * How a total stands against the same weeks a year before. More riding is neither better nor
 * worse, so the caller draws it in grey. Null when that year has too little riding to compare.
 */
export function onYearBefore(
  now: WeekTotal,
  before: WeekTotal,
  id: TotalId,
): { value: number; text: string } | null {
  if (before.rides < MIN_COMPARED || before[id] === 0) return null;
  const share = Math.round(((now[id] - before[id]) / before[id]) * 100);
  if (share === 0) return { value: 0, text: 'level' };
  return { value: share, text: share > 999 ? 'over 10×' : `${Math.abs(share)}%` };
}

/** Which rows of the biggest weeks to list: the longest first, and none without a ride. */
export function biggestWeeks(rows: readonly Week[], count: number): Week[] {
  return rows
    .filter((w) => w.rides > 0)
    .sort((a, b) => b.hours - a.hours)
    .slice(0, count);
}

/** Every ride by how its load came to be, over all types. */
export function loadSources(types: readonly RideType[]): {
  total: number;
  measured: number;
  estimated: number;
  unmeasured: number;
} {
  const sum = (pick: (t: RideType) => number) => types.reduce((n, t) => n + pick(t), 0);
  const total = sum((t) => t.n);
  const estimated = sum((t) => t.estimated);
  const unmeasured = sum((t) => t.unmeasured);
  return { total, measured: total - estimated - unmeasured, estimated, unmeasured };
}
