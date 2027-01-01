import type Database from 'better-sqlite3';
import { RESYNC_WINDOW_DAYS } from '../config.js';
import { addDays, today } from '../calc/load.js';
import { db } from '../db/index.js';
import { getDailyVo2max } from '../garmin/client.js';

/** Observed, undocumented: Garmin answers for a year at a time, and gives HTTP 400 for two. */
const SPAN_DAYS = 365;

/**
 * The first day to ask for, or null while there is no ride.
 *
 * Once there are values it is 30 days back, for what Garmin has corrected since. After months
 * without a sync it is the last value there is, or the days between would be missing for good.
 */
function firstDay(database: Database.Database, everything: boolean, day: string): string | null {
  const last = database.prepare('SELECT MAX(local_date) FROM daily_vo2max').pluck().get() as
    | string
    | null;
  if (everything || last == null) {
    return database.prepare('SELECT MIN(local_date) FROM ride').pluck().get() as string | null;
  }
  const lookBackTo = addDays(day, -RESYNC_WINDOW_DAYS);
  return last < lookBackTo ? last : lookBackTo;
}

/**
 * Bring in Garmin's VO2 max for cycling, one value per day.
 *
 * What was asked for replaces what was stored for the same days, and only once every answer is
 * here: a read that is cut off must not leave a hole that later syncs would never look at.
 */
export async function syncVo2max(
  { everything = false, day = today() }: { everything?: boolean; day?: string } = {},
  database: Database.Database = db(),
  fetchSpan: typeof getDailyVo2max = getDailyVo2max,
): Promise<{ days: number }> {
  const first = firstDay(database, everything, day);
  if (first == null) return { days: 0 };

  const values = new Map<string, number>();
  for (let from = first; from <= day; from = addDays(from, SPAN_DAYS)) {
    const spanEnd = addDays(from, SPAN_DAYS - 1);
    for (const { cycling } of (await fetchSpan(from, spanEnd < day ? spanEnd : day)) ?? []) {
      const value = cycling?.vo2MaxPreciseValue ?? cycling?.vo2MaxValue;
      if (cycling?.calendarDate && value) values.set(cycling.calendarDate, value);
    }
  }

  const readAt = new Date().toISOString();
  database.transaction(() => {
    database.prepare('DELETE FROM daily_vo2max WHERE local_date BETWEEN ? AND ?').run(first, day);
    const store = database.prepare(
      'INSERT OR REPLACE INTO daily_vo2max (local_date, value, read_at) VALUES (?, ?, ?)',
    );
    for (const [date, value] of values) store.run(date, value, readAt);
  })();
  return { days: values.size };
}
