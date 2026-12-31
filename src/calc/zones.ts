/**
 * Time in zone, by heart rate and by power, summed over a set of rides.
 *
 * Garmin reports the buckets per ride in the activity list response. They are the only
 * measure in this project that says what *kind* of riding was done rather than how much, and
 * it takes both to say it of all the riding: the mountain bike has no power meter, and the
 * trainer is ridden without a heart-rate strap.
 *
 * The two are never added together. Five heart-rate zones and seven power zones are cut at
 * different places, and an hour in the third of one is not an hour in the third of the other.
 *
 * Two things the arithmetic has to be careful about, both of them the same instinct that
 * governs the load model: a gap is not a zero, and a ratio needs an honest denominator.
 */

import type Database from 'better-sqlite3';
import { addDays } from './load.js';
import { db } from '../db/index.js';

export const ZONE_COUNT = { heartRate: 5, power: 7 } as const;

export type ZoneKind = keyof typeof ZONE_COUNT;

/** The columns of `activity` that hold the buckets, first zone first. */
export const ZONE_COLUMNS: Record<ZoneKind, string[]> = {
  heartRate: Array.from({ length: ZONE_COUNT.heartRate }, (_, i) => `hr_zone_${i + 1}_s`),
  power: Array.from({ length: ZONE_COUNT.power }, (_, i) => `power_zone_${i + 1}_s`),
};

export interface ZoneRide {
  durationS: number | null;
  /** One bucket per zone, in seconds. */
  zones: (number | null)[];
}

export interface ZoneTotals {
  /** Seconds in each zone, summed over the rides that carried them. */
  seconds: number[];
  zoneSeconds: number;
  /** Rides that carried every bucket, with time in at least one. */
  rides: number;
  /** Rides offered, whether they carried them or not. */
  ridesTotal: number;
  /**
   * Zone seconds over the duration of the rides that carried zones. For heart rate it is
   * about 0.80 across this history, because paused time falls into no bucket. It is why the
   * shares are drawn as a share of recorded time and never as a share of the ride.
   */
  coverage: number | null;
}

export function zoneTotals(kind: ZoneKind, rides: readonly ZoneRide[]): ZoneTotals {
  const count = ZONE_COUNT[kind];
  const seconds: number[] = new Array(count).fill(0);
  let counted = 0;
  let durationWithZones = 0;

  for (const ride of rides) {
    /* All of them or none. A ride with a partial set is a ride we do not understand, and
       reading its missing buckets as zero would claim the rider spent that time in Z1. */
    if (ride.zones.length !== count || ride.zones.some((z) => z == null)) continue;
    /* Garmin sends a virtual ride without a strap as five zeros, not as five gaps. A ride
       with no time in any zone recorded nothing. */
    if (ride.zones.every((z) => z === 0)) continue;

    counted++;
    for (let i = 0; i < count; i++) seconds[i]! += ride.zones[i]!;
    if (ride.durationS != null) durationWithZones += ride.durationS;
  }

  const zoneSeconds = seconds.reduce((a, b) => a + b, 0);

  return {
    seconds,
    zoneSeconds,
    rides: counted,
    ridesTotal: rides.length,
    /* Measured against the rides that carried zones, never against every ride offered:
       a strapless ride is not evidence that the zones are incomplete. */
    coverage:
      durationWithZones > 0 ? Math.round((zoneSeconds / durationWithZones) * 100) / 100 : null,
  };
}

function daysBetween(from: string, to: string): number {
  return Math.round(
    (Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86_400_000,
  );
}

function totalsForRange(
  kind: ZoneKind,
  from: string,
  to: string,
  database: Database.Database,
): ZoneTotals {
  const columns = ZONE_COLUMNS[kind];
  const rows = database
    .prepare(
      `SELECT duration_s, ${columns.join(', ')} FROM activity WHERE local_date BETWEEN ? AND ?`,
    )
    .all(from, to) as Record<string, number | null>[];

  return zoneTotals(
    kind,
    rows.map((row) => ({
      durationS: row.duration_s ?? null,
      zones: columns.map((column) => row[column] ?? null),
    })),
  );
}

export interface ZoneReading {
  period: ZoneTotals & { from: string; to: string };
  /** The span of equal length immediately before it, so the two are comparable. */
  previous: ZoneTotals & { from: string; to: string };
}

/**
 * The period and the one before it, for each kind of zone. A share on its own says what the
 * riding looked like; it takes the previous span of the same length to say whether that has
 * changed, which is the same comparison the season table makes.
 */
export function zonesInRange(
  from: string,
  to: string,
  database: Database.Database = db(),
): Record<ZoneKind, ZoneReading> {
  const span = Math.max(1, daysBetween(from, to) + 1);
  const previousTo = addDays(from, -1);
  const previousFrom = addDays(previousTo, -(span - 1));

  const reading = (kind: ZoneKind): ZoneReading => ({
    period: { ...totalsForRange(kind, from, to, database), from, to },
    previous: {
      ...totalsForRange(kind, previousFrom, previousTo, database),
      from: previousFrom,
      to: previousTo,
    },
  });

  return { heartRate: reading('heartRate'), power: reading('power') };
}
