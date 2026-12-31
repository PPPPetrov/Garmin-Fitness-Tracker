import type Database from 'better-sqlite3';
import { config } from '../config.js';
import { db } from '../db/index.js';
import { estimateRideLoads, LOAD_SQL, UNMEASURED_LOAD_SQL } from './rideLoad.js';

/**
 * Bump this whenever the maths below changes, so stored rows can be told apart
 * from rows computed by an earlier version.
 */
export const FORMULA_VERSION = 'ewma-atl7-ctl42-v3';

export const FITNESS_TIME_CONSTANT_DAYS = 42;
export const FATIGUE_TIME_CONSTANT_DAYS = 7;

/** The curve is not meaningful until it has had a fitness time constant to settle. */
export const WARMUP_DAYS = FITNESS_TIME_CONSTANT_DAYS;

export function addDays(date: string, days: number): string {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** An instant's date in a time zone, as `YYYY-MM-DD`. */
function dateIn(instant: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** The rider's calendar day. In UTC it would still be yesterday for the first hours of the night. */
export function today(now: Date = new Date(), timeZone: string = config.displayTimeZone): string {
  return dateIn(now, timeZone);
}

/**
 * The local day of the last sync that finished, or null before the first one.
 *
 * Days after it are unknown rather than ridden or rested: the model reads them as rest, so
 * whoever shows today's figures has to say how old the data under them is.
 */
export function lastSyncedOn(
  database: Database.Database = db(),
  timeZone: string = config.displayTimeZone,
): string | null {
  const row = database
    .prepare(`SELECT started_at FROM sync_run WHERE status = 'ok' ORDER BY id DESC LIMIT 1`)
    .get() as { started_at: string } | undefined;
  return row ? dateIn(new Date(row.started_at), timeZone) : null;
}

/** What one calendar day contributes to the curve. */
export interface DayInput {
  load: number;
  rides: number;
  /** Rides with no usable load, not even an estimated one. See UNMEASURED_LOAD_SQL. */
  unmeasured: number;
  /** Rides whose load was worked out from power. See estimateRideLoads. */
  estimated: number;
}

export interface SeriesRow {
  date: string;
  load: number;
  rides: number;
  unmeasured: number;
  estimated: number;
  fitness: number;
  fatigue: number;
  form: number;
  isWarmup: boolean;
  /** The 42-day window ending here holds a ride that was estimated or not measured at all. */
  isEstimated: boolean;
}

/**
 * The fitness / fatigue / form series, as pure arithmetic over a continuous date spine.
 *
 *   load(d)    = sum of the rides' training load on day d, 0 on a rest day
 *   fitness(d) = fitness(d-1) + (load(d) - fitness(d-1)) / 42
 *   fatigue(d) = fatigue(d-1) + (load(d) - fatigue(d-1)) / 7
 *   form(d)    = fitness(d-1) - fatigue(d-1)
 *
 * The input is Garmin's `activityTrainingLoad`, not TSS. Training load is derived from
 * heart rate and EPOC and is present on most rides; TSS needs a power meter and is
 * missing from roughly two thirds of this history. Mixing the two scales would put a step
 * change in the curve wherever the bike changed, so where power is all there is, it is first
 * brought to the scale of training load (rideLoad.ts).
 *
 * Every day between `from` and `to` gets a row, so a rest day is a genuine zero input
 * rather than a missing point. A day whose rides have no usable load is a different
 * thing again: it is counted in `unmeasured`, one with an estimated load in `estimated`,
 * and either shades the next 42 days.
 */
export function computeLoadSeries(
  perDay: ReadonlyMap<string, DayInput>,
  from: string,
  to: string,
): SeriesRow[] {
  const series: SeriesRow[] = [];
  let fitness = 0;
  let fatigue = 0;
  // The last day with a ride that was not measured. Every fitness value for the next 42 days
  // is built on a window with an estimate or a hole in it.
  let lastUnsure: string | null = null;

  for (let date = from; date <= to; date = addDays(date, 1)) {
    const entry = perDay.get(date);
    const load = entry?.load ?? 0;
    const unmeasured = entry?.unmeasured ?? 0;
    const estimated = entry?.estimated ?? 0;
    if (unmeasured + estimated > 0) lastUnsure = date;

    // form is yesterday's state: how fresh you are going into today.
    const form = fitness - fatigue;

    fitness += (load - fitness) / FITNESS_TIME_CONSTANT_DAYS;
    fatigue += (load - fatigue) / FATIGUE_TIME_CONSTANT_DAYS;

    series.push({
      date,
      load,
      rides: entry?.rides ?? 0,
      unmeasured,
      estimated,
      fitness: Math.round(fitness * 100) / 100,
      fatigue: Math.round(fatigue * 100) / 100,
      form: Math.round(form * 100) / 100,
      isWarmup: date < addDays(from, WARMUP_DAYS),
      isEstimated:
        lastUnsure !== null && date < addDays(lastUnsure, FITNESS_TIME_CONSTANT_DAYS),
    });
  }

  return series;
}

/**
 * What each day with a ride contributed, and the first such day.
 *
 * Shared by the stored series and the projection, so both start from the same inputs.
 * Null when there are no rides at all.
 */
export function dailyInputs(
  database: Database.Database = db(),
): { from: string; perDay: Map<string, DayInput> } | null {
  const bounds = database
    .prepare(`SELECT MIN(local_date) AS lo FROM ride`)
    .get() as { lo: string | null };
  if (!bounds.lo) return null;

  const perDay = new Map<string, DayInput>();
  const rows = database
    .prepare(
      `SELECT local_date,
              SUM(COALESCE(${LOAD_SQL}, 0)) AS load_points,
              COUNT(*) AS ride_count,
              SUM(${UNMEASURED_LOAD_SQL}) AS unmeasured,
              SUM(estimated_load IS NOT NULL) AS estimated
         FROM ride
        GROUP BY local_date`,
    )
    .all() as {
    local_date: string;
    load_points: number;
    ride_count: number;
    unmeasured: number;
    estimated: number;
  }[];
  for (const row of rows) {
    perDay.set(row.local_date, {
      load: row.load_points,
      rides: row.ride_count,
      unmeasured: row.unmeasured,
      estimated: row.estimated,
    });
  }

  return { from: bounds.lo, perDay };
}

/** Recompute the stored series from the rides, their estimated loads first. */
export function recomputeDailyLoad(
  database: Database.Database = db(),
  to: string = today(),
): { days: number; from: string; to: string } | null {
  estimateRideLoads(database);
  const inputs = dailyInputs(database);
  if (!inputs) {
    database.exec('DELETE FROM daily_load');
    return null;
  }

  const { from, perDay } = inputs;

  const computedAt = new Date().toISOString();
  const insert = database.prepare(
    `INSERT INTO daily_load (local_date, load_points, ride_count, fitness, fatigue, form,
                             is_warmup, unmeasured_rides, estimated_rides, is_estimated,
                             formula_version, computed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(local_date) DO UPDATE SET
       load_points = excluded.load_points, ride_count = excluded.ride_count,
       fitness = excluded.fitness, fatigue = excluded.fatigue, form = excluded.form,
       is_warmup = excluded.is_warmup, unmeasured_rides = excluded.unmeasured_rides,
       estimated_rides = excluded.estimated_rides, is_estimated = excluded.is_estimated,
       formula_version = excluded.formula_version, computed_at = excluded.computed_at`,
  );

  const series = computeLoadSeries(perDay, from, to);

  database.transaction(() => {
    /* A first day that has moved later leaves rows behind that nothing would write over. */
    database.prepare('DELETE FROM daily_load WHERE local_date < ?').run(from);
    for (const row of series) {
      insert.run(
        row.date,
        row.load,
        row.rides,
        row.fitness,
        row.fatigue,
        row.form,
        row.isWarmup ? 1 : 0,
        row.unmeasured,
        row.estimated,
        row.isEstimated ? 1 : 0,
        FORMULA_VERSION,
        computedAt,
      );
    }
  })();

  return { days: series.length, from, to };
}

/**
 * Carry the stored series on to today when it stops short of it, or when an earlier version
 * of the formula left it.
 *
 * A sync is what computes the series, so without this its last row is the day of the last
 * sync, and every "today" on screen is that day. Returns whether anything was computed.
 */
export function ensureCurrentLoad(
  database: Database.Database = db(),
  day: string = today(),
): boolean {
  const newest = database
    .prepare('SELECT local_date, formula_version FROM daily_load ORDER BY local_date DESC LIMIT 1')
    .get() as { local_date: string; formula_version: string } | undefined;
  if (newest && newest.local_date >= day && newest.formula_version === FORMULA_VERSION) return false;
  return recomputeDailyLoad(database, day) !== null;
}

/** Activities of other sports: stored, and in none of the figures. */
export function otherSports(database: Database.Database = db()): number {
  return database.prepare('SELECT COUNT(*) FROM activity WHERE is_ride = 0').pluck().get() as number;
}

/** How much of the history each metric actually covers. */
export function loadCoverage(): {
  total: number;
  withLoad: number;
  withTss: number;
  estimatedLoad: number;
  unmeasuredLoad: number;
} {
  return db()
    .prepare(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN activity_training_load IS NOT NULL THEN 1 ELSE 0 END) AS withLoad,
              SUM(CASE WHEN training_stress_score IS NOT NULL THEN 1 ELSE 0 END) AS withTss,
              COUNT(estimated_load) AS estimatedLoad,
              SUM(${UNMEASURED_LOAD_SQL}) AS unmeasuredLoad
         FROM ride`,
    )
    .get() as {
    total: number;
    withLoad: number;
    withTss: number;
    estimatedLoad: number;
    unmeasuredLoad: number;
  };
}

/**
 * The best power recorded at each duration, with the ride it came from.
 *
 * Both bounds are optional, and a season is compared with the same span of the season
 * before it: a peak held over ten months against one held over twelve is not a
 * comparison, it is a longer dice roll.
 *
 * Only rides whose file is `parsed` count. One the Garmin cross-check flagged is back
 * to `pending`, and a record it holds would be a parser fault, not an effort.
 */
export function bestPowerCurve(
  sinceDate?: string,
  untilDate?: string,
): {
  duration_s: number;
  watts: number;
  activity_id: number;
  local_date: string;
}[] {
  const since = sinceDate ?? null;
  const until = untilDate ?? null;
  return db()
    .prepare(
      `SELECT p.duration_s, p.watts, p.activity_id, a.local_date
         FROM power_curve p
         JOIN ride a ON a.activity_id = p.activity_id
         JOIN fit_file f ON f.activity_id = p.activity_id AND f.status = 'parsed'
        WHERE (? IS NULL OR a.local_date >= ?)
          AND (? IS NULL OR a.local_date <= ?)
          AND p.watts = (
            SELECT MAX(p2.watts) FROM power_curve p2
            JOIN ride a2 ON a2.activity_id = p2.activity_id
            JOIN fit_file f2 ON f2.activity_id = p2.activity_id AND f2.status = 'parsed'
            WHERE p2.duration_s = p.duration_s
              AND (? IS NULL OR a2.local_date >= ?)
              AND (? IS NULL OR a2.local_date <= ?)
          )
        GROUP BY p.duration_s
        ORDER BY p.duration_s`,
    )
    .all(since, since, until, until, since, since, until, until) as {
    duration_s: number;
    watts: number;
    activity_id: number;
    local_date: string;
  }[];
}

/** Rides in the range that have a power curve on file but are left out of the records. */
export function powerCurveHeldBack(
  sinceDate?: string,
  untilDate?: string,
  database: Database.Database = db(),
): number {
  const since = sinceDate ?? null;
  const until = untilDate ?? null;
  const row = database
    .prepare(
      `SELECT COUNT(*) AS n
         FROM fit_file f
         JOIN ride a ON a.activity_id = f.activity_id
        WHERE f.status <> 'parsed'
          AND EXISTS (SELECT 1 FROM power_curve p WHERE p.activity_id = f.activity_id)
          AND (? IS NULL OR a.local_date >= ?)
          AND (? IS NULL OR a.local_date <= ?)`,
    )
    .get(since, since, until, until) as { n: number };
  return row.n;
}
