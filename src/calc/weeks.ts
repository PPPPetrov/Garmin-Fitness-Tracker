import type Database from 'better-sqlite3';
import { db } from '../db/index.js';
import { LOAD_SQL } from './rideLoad.js';

/**
 * The Monday of a ride's week, as the key of that week. A week number within a year would cut the
 * week around New Year in two.
 */
export const MONDAY_SQL = `date(local_date, 'weekday 0', '-6 days')`;

export interface Week {
  week_start: string;
  rides: number;
  hours: number;
  km: number;
  elevation_m: number;
  load_points: number;
}

/** The weeks with a ride in a range of days, oldest first. Only rides inside the range count. */
export function weeksInRange(
  from: string,
  to: string,
  database: Database.Database = db(),
): Week[] {
  return database
    .prepare(
      `SELECT ${MONDAY_SQL} AS week_start,
              COUNT(*) AS rides,
              ROUND(SUM(COALESCE(duration_s,0))/3600.0, 2) AS hours,
              ROUND(SUM(COALESCE(distance_m,0))/1000.0, 1) AS km,
              ROUND(SUM(COALESCE(elevation_gain_m,0))) AS elevation_m,
              ROUND(SUM(COALESCE(${LOAD_SQL},0))) AS load_points
         FROM activity
        WHERE local_date BETWEEN ? AND ?
        GROUP BY week_start ORDER BY week_start`,
    )
    .all(from, to) as Week[];
}
