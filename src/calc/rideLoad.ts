import type Database from 'better-sqlite3';
import { db } from '../db/index.js';

/**
 * A ride whose training load from Garmin cannot be trusted.
 *
 * Two cases, and the second is the dangerous one:
 *
 *  - Garmin gave no load at all (NULL). Easy to spot.
 *  - The ride was recorded without a heart-rate strap. Garmin still reports a load,
 *    but `activityTrainingLoad` is EPOC-derived, so without heart rate it comes out
 *    about eight times too low: across this history, rides with heart rate average
 *    67 load points per hour and rides without average 8. The road ride of
 *    19 Oct 2026 scored TSS 91 — harder, by power, than the 8 Oct ride's 77 — yet
 *    was given a load of 22 against that ride's 105, purely because the strap was off.
 *
 * A NULL announces itself. A plausible-looking wrong number does not, so both are
 * caught here. Those with power are then estimated; the rest are counted and marked.
 */
export const UNRELIABLE_LOAD_SQL = `(activity_training_load IS NULL
   OR (avg_hr IS NULL AND COALESCE(duration_s, 0) > 600))`;

/** The load a ride counts for: the estimate where there is one, Garmin's figure otherwise. */
export const LOAD_SQL = `COALESCE(estimated_load, activity_training_load)`;

/** A ride the model still cannot see: no usable load, and nothing to estimate one from. */
export const UNMEASURED_LOAD_SQL = `(estimated_load IS NULL AND ${UNRELIABLE_LOAD_SQL})`;

/** Rides with both figures needed before their ratio is worth more than no estimate at all. */
export const MIN_CALIBRATION_RIDES = 10;

function median(sorted: readonly number[]): number {
  const middle = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/**
 * Garmin load points for one point of TSS, by this rider's own rides that have both. The
 * median, so that one ride with a slipping strap cannot move it. Null until there are enough.
 */
function pointsPerTss(database: Database.Database): number | null {
  const ratios = database
    .prepare(
      `SELECT activity_training_load / training_stress_score AS ratio
         FROM activity
        WHERE avg_hr IS NOT NULL AND activity_training_load > 0 AND training_stress_score > 0
        ORDER BY ratio`,
    )
    .pluck()
    .all() as number[];
  return ratios.length < MIN_CALIBRATION_RIDES ? null : median(ratios);
}

/**
 * Work out `estimated_load` for every ride whose own load is unreliable but which has power.
 *
 * TSS measures the same thing from power, on another scale, so the estimate is TSS times the
 * rider's own points per TSS. Garmin leaves TSS out of virtual rides; there it comes from
 * normalized power against the last FTP known by that day. A ride with no FTP before it stays
 * unmeasured rather than being held against one from its future.
 *
 * Always from scratch: a ride can gain a measured load, and every new ride moves the ratio.
 */
export function estimateRideLoads(database: Database.Database = db()): void {
  const ratio = pointsPerTss(database);
  const store = database.prepare('UPDATE activity SET estimated_load = ? WHERE activity_id = ?');

  database.transaction(() => {
    database.exec('UPDATE activity SET estimated_load = NULL WHERE estimated_load IS NOT NULL');
    if (ratio == null) return;

    const rides = database
      .prepare(
        `SELECT activity_id, training_stress_score AS tss, normalized_power AS power,
                duration_s / 3600.0 AS hours,
                (SELECT known.ftp_at_ride FROM activity known
                  WHERE known.ftp_at_ride > 0 AND known.local_date <= activity.local_date
                  ORDER BY known.local_date DESC LIMIT 1) AS ftp
           FROM activity WHERE ${UNRELIABLE_LOAD_SQL}`,
      )
      .all() as {
      activity_id: number;
      tss: number | null;
      power: number | null;
      hours: number | null;
      ftp: number | null;
    }[];

    for (const { activity_id, tss, power, hours, ftp } of rides) {
      const stress =
        tss ?? (power != null && hours != null && ftp != null ? 100 * hours * (power / ftp) ** 2 : 0);
      if (stress > 0) store.run(Math.round(ratio * stress * 10) / 10, activity_id);
    }
  })();
}
