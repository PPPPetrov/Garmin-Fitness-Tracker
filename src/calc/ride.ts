/**
 * One ride, beside the rider's usual one of its kind.
 *
 * A load of 100 says nothing alone. Held against the rides of the same type in the year before
 * it, it says whether this was a hard one for this rider, which is the same reading the form
 * card makes: never a generic scale, always the rider's own history.
 *
 * Only earlier rides count, so riding more does not move what a ride is held against. An estimated
 * load can still move a little: its scale is taken from every ride with both figures (rideLoad.ts).
 */

import type Database from 'better-sqlite3';
import { db } from '../db/index.js';
import { addDays } from './load.js';
import { median } from './performance.js';
import { LOAD_SQL, UNMEASURED_LOAD_SQL } from './rideLoad.js';
import { ZONE_COLUMNS, zoneTotals, type ZoneKind } from './zones.js';

/** How far back a ride looks for others to be held against. */
export const COMPARED_DAYS = 365;

/** Earlier rides that must have a figure before their middle one can be called usual. */
export const MIN_COMPARED = 5;

export interface Usual {
  median: number;
  low: number;
  high: number;
}

export interface Measure {
  value: number | null;
  usual: Usual | null;
}

export type MeasureName = 'time' | 'distance' | 'climb' | 'load';

export interface DayFigures {
  fitness: number;
  fatigue: number;
}

export interface RideDetail {
  /** Every column of the ride, as Garmin sent it. */
  activity: Record<string, unknown>;
  /** Rides of its type in the year before it, whichever figures they have. */
  compared: number;
  measures: Record<MeasureName, Measure>;
  /** Null for a kind that recorded no time in any zone. */
  zones: Record<ZoneKind, { seconds: number[]; zoneSeconds: number } | null>;
  /** `year_best` is the most held for as long in the year before, on a ride of any type. */
  powerCurve: { duration_s: number; watts: number; year_best: number | null }[];
  /** Null while the curve still settles. The figures are the day's, whatever it held. */
  day: { rides: number; before: DayFigures; after: DayFigures } | null;
  fit: Record<string, unknown> | null;
}

export function usualOf(values: readonly number[]): Usual | null {
  if (values.length < MIN_COMPARED) return null;
  return { median: median(values)!, low: Math.min(...values), high: Math.max(...values) };
}

/**
 * The four figures of a ride, for itself and for the rides it is held against.
 *
 * A distance of zero is a sensor that was not there. A load that neither heart rate nor power
 * measured is about eight times too low (see rideLoad.ts), so it is no load: not this ride's,
 * and not part of anyone's usual.
 */
const MEASURES_SQL = `duration_s AS time,
       NULLIF(distance_m, 0) AS distance,
       elevation_gain_m AS climb,
       CASE WHEN ${UNMEASURED_LOAD_SQL} THEN NULL ELSE ${LOAD_SQL} END AS load`;

type Measured = Record<MeasureName, number | null>;

function measures(own: Measured, earlier: readonly Measured[]): Record<MeasureName, Measure> {
  const measure = (name: MeasureName): Measure => ({
    value: own[name],
    usual: usualOf(earlier.map((ride) => ride[name]).filter((v): v is number => v != null)),
  });
  return {
    time: measure('time'),
    distance: measure('distance'),
    climb: measure('climb'),
    load: measure('load'),
  };
}

function zones(ride: Record<string, unknown>, kind: ZoneKind): RideDetail['zones'][ZoneKind] {
  const { rides, seconds, zoneSeconds } = zoneTotals(kind, [
    {
      durationS: ride.duration_s as number | null,
      zones: ZONE_COLUMNS[kind].map((column) => (ride[column] ?? null) as number | null),
    },
  ]);
  return rides === 0 ? null : { seconds, zoneSeconds };
}

/** Everything the screen for one ride shows, or null when there is no such ride. */
export function rideDetail(id: number, database: Database.Database = db()): RideDetail | null {
  const activity = database.prepare('SELECT * FROM activity WHERE activity_id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!activity) return null;

  const date = activity.local_date as string;
  const since = addDays(date, -COMPARED_DAYS);
  const startedAt = activity.start_time_local as string;

  const own = database
    .prepare(`SELECT ${MEASURES_SQL} FROM activity WHERE activity_id = ?`)
    .get(id) as Measured;
  const earlier = database
    .prepare(
      `SELECT ${MEASURES_SQL} FROM activity
        WHERE activity_type = ? AND local_date >= ? AND start_time_local < ?`,
    )
    .all(activity.activity_type, since, startedAt) as Measured[];

  /* Only files that agree with Garmin's own figures, as for the records (bestPowerCurve). */
  const powerCurve = database
    .prepare(
      `SELECT p.duration_s, p.watts,
              (SELECT CASE WHEN COUNT(*) >= ? THEN MAX(before.watts) END
                 FROM power_curve before
                 JOIN activity a ON a.activity_id = before.activity_id
                 JOIN fit_file f ON f.activity_id = before.activity_id AND f.status = 'parsed'
                WHERE before.duration_s = p.duration_s
                  AND a.local_date >= ? AND a.start_time_local < ?) AS year_best
         FROM power_curve p
         JOIN fit_file own ON own.activity_id = p.activity_id AND own.status = 'parsed'
        WHERE p.activity_id = ?
        ORDER BY p.duration_s`,
    )
    .all(MIN_COMPARED, since, startedAt, id) as RideDetail['powerCurve'];

  return {
    activity,
    compared: earlier.length,
    measures: measures(own, earlier),
    zones: { heartRate: zones(activity, 'heartRate'), power: zones(activity, 'power') },
    powerCurve,
    day: dayOf(date, database),
    fit: (database.prepare('SELECT * FROM fit_file WHERE activity_id = ?').get(id) ??
      null) as RideDetail['fit'],
  };
}

function dayOf(date: string, database: Database.Database): RideDetail['day'] {
  const read = database.prepare(
    'SELECT ride_count, fitness, fatigue, is_warmup FROM daily_load WHERE local_date = ?',
  );
  type Day = DayFigures & { ride_count: number; is_warmup: number };
  const after = read.get(date) as Day | undefined;
  const before = read.get(addDays(date, -1)) as Day | undefined;
  if (!before || !after || after.is_warmup === 1) return null;

  return {
    rides: after.ride_count,
    before: { fitness: before.fitness, fatigue: before.fatigue },
    after: { fitness: after.fitness, fatigue: after.fatigue },
  };
}
