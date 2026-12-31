import type { Week } from '../api';
import { addDays, mondayOf } from '../format';

/** The spans a chart can cover, the same three on every screen that has a choice of them. */
export const RANGES = [
  { id: '12w', label: '12 weeks', weeks: 12, before: 'the 12 weeks before' },
  { id: '1y', label: '1 year', weeks: 52, before: 'the year before' },
  { id: 'all', label: 'All', weeks: null, before: '' },
] as const;

export type Range = (typeof RANGES)[number];

/** Exactly this far back, Mondays fall on Mondays, so a week is held against a whole week. */
export const YEAR_OF_WEEKS = 52 * 7;

/** The Monday a range opens on, this week counted as one of its weeks. Null for all of it. */
export function firstMonday(range: Range, today: string): string | null {
  return range.weeks == null ? null : addDays(mondayOf(today), -7 * (range.weeks - 1));
}

const EMPTY = { rides: 0, hours: 0, km: 0, elevation_m: 0, load_points: 0 };

/**
 * Every week from one Monday to another, both included. The rollup leaves out a week without a
 * ride, and a chart that did the same would close the gap up.
 */
export function everyWeek(rows: readonly Week[], first: string, last: string): Week[] {
  const known = new Map(rows.map((w) => [w.week_start, w]));
  const weeks: Week[] = [];
  for (let monday = first; monday <= last; monday = addDays(monday, 7)) {
    weeks.push(known.get(monday) ?? { week_start: monday, ...EMPTY });
  }
  return weeks;
}

export type WeekTotal = Omit<Week, 'week_start'>;

export function totalOf(rows: readonly Week[]): WeekTotal {
  return rows.reduce<WeekTotal>(
    (sum, w) => ({
      rides: sum.rides + w.rides,
      hours: sum.hours + w.hours,
      km: sum.km + w.km,
      elevation_m: sum.elevation_m + w.elevation_m,
      load_points: sum.load_points + w.load_points,
    }),
    { ...EMPTY },
  );
}

/** How many finished weeks the usual one is taken from: about half a year. */
const USUAL_WEEKS = 25;

/**
 * Hours in a usual week: the mean of the finished weeks before this one, empty ones included.
 * Counted from the first ride on, so that a new rider's is not watered down by weeks before it.
 */
export function usualHours(rows: readonly Week[], monday: string): number | null {
  const first = rows[0]?.week_start;
  if (first == null || first >= monday) return null;
  const from = addDays(monday, -7 * USUAL_WEEKS);
  const weeks = everyWeek(rows, first > from ? first : from, addDays(monday, -7));
  return totalOf(weeks).hours / weeks.length;
}
