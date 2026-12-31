/**
 * One season, or the whole history: what was ridden, its records and the Eddington number.
 *
 * A season is a calendar year. One in progress is held against the same days of the year before
 * it, a finished one against the whole of it.
 */

import type Database from 'better-sqlite3';
import { db } from '../db/index.js';
import { today } from './load.js';
import { MONDAY_SQL } from './weeks.js';

/** The bikes with records of their own. A trainer ride counts among all of them. */
export const RECORD_TYPES = ['road_biking', 'mountain_biking'] as const;

export interface Totals {
  rides: number;
  hours: number;
  km: number;
  elevation_m: number;
}

export interface SeasonTotals extends Totals {
  year: number;
}

export interface RideRecord {
  activity_id: number;
  activity_name: string | null;
  activity_type: string;
  local_date: string;
  /** In the unit it is stored in: metres, or seconds. */
  value: number;
}

export interface WeekRecord {
  week_start: string;
  rides: number;
  hours: number;
}

export interface Records {
  /** Null for every ride of the season, whichever type. */
  type: string | null;
  distance: RideRecord | null;
  time: RideRecord | null;
  climb: RideRecord | null;
  week: WeekRecord | null;
}

export interface Eddington {
  number: number;
  /** The number when the season began. Null when there was no ride before it, and for all time. */
  was: number | null;
  /** The days of `km` or more still missing for the next number. Null once a season is over. */
  next: { km: number; days: number } | null;
}

export interface SeasonReview {
  /** Null for the whole history. */
  season: number | null;
  /** The day a season in progress is read to, on both sides of the comparison. */
  through: string | null;
  /** The day of the first ride in the history. */
  since: string;
  /** Every season with a ride, whole, newest first. */
  seasons: SeasonTotals[];
  totals: Totals;
  /** Null when there is no such ride, or that year is no yardstick. */
  before: SeasonTotals | null;
  /**
   * Twelve months, `before` being the whole month a year earlier, also while that year has no ride by
   * this day yet. Null for all time.
   */
  months: { hours: number; before: number | null }[] | null;
  records: Records[];
  eddington: Eddington;
}

/** What a set of rides adds up to, the same way on every screen that totals a season. */
export const TOTALS_SQL = `COUNT(*) AS rides,
              ROUND(SUM(COALESCE(duration_s,0))/3600.0, 1) AS hours,
              ROUND(SUM(COALESCE(distance_m,0))/1000.0) AS km,
              ROUND(SUM(COALESCE(elevation_gain_m,0))) AS elevation_m`;

const YEAR_SQL = `CAST(strftime('%Y', local_date) AS INTEGER)`;

/** The biggest number E of days that were each at least E kilometres long. */
export function eddingtonOf(dayMetres: readonly number[]): number {
  const longest = [...dayMetres].sort((a, b) => b - a);
  let number = 0;
  while (number < longest.length && longest[number]! >= (number + 1) * 1000) number++;
  return number;
}

/** Null when the season has no ride, or the history none at all. */
export function seasonReview(
  season: number | 'all' | 'latest',
  database: Database.Database = db(),
  now: string = today(),
): SeasonReview | null {
  const seasons = database
    .prepare(
      `SELECT ${YEAR_SQL} AS year, ${TOTALS_SQL} FROM activity GROUP BY year ORDER BY year DESC`,
    )
    .all() as SeasonTotals[];
  if (seasons.length === 0) return null;

  const year = season === 'all' ? null : season === 'latest' ? seasons[0]!.year : season;
  if (year != null && !seasons.some((s) => s.year === year)) return null;

  const { since } = database.prepare('SELECT MIN(local_date) AS since FROM activity').get() as {
    since: string;
  };
  const inProgress = year === Number(now.slice(0, 4));
  /* A history that begins late in a year makes it a short one, and no yardstick. */
  const yardstick =
    year != null &&
    seasons.some((s) => s.year === year - 1) &&
    !(since.startsWith(`${year - 1}-`) && since.slice(5, 7) !== '01');

  const before = yardstick
    ? totalsOf(year - 1, inProgress ? now.slice(5) : '12-31', database)
    : null;
  const [from, to] = year == null ? ['0000-01-01', '9999-12-31'] : [`${year}-01-01`, `${year}-12-31`];

  return {
    season: year,
    through: inProgress ? now : null,
    since,
    seasons,
    totals: database
      .prepare(`SELECT ${TOTALS_SQL} FROM activity WHERE local_date BETWEEN ? AND ?`)
      .get(from, to) as Totals,
    before,
    months: year == null ? null : monthsOf(year, yardstick, database),
    records: recordsOf(from, to, database),
    eddington: eddingtonIn(year, inProgress, database),
  };
}

function totalsOf(
  year: number,
  throughMonthDay: string,
  database: Database.Database,
): SeasonTotals | null {
  const totals = database
    .prepare(`SELECT ${TOTALS_SQL} FROM activity WHERE local_date BETWEEN ? AND ?`)
    .get(`${year}-01-01`, `${year}-${throughMonthDay}`) as Totals;
  return totals.rides === 0 ? null : { year, ...totals };
}

function monthsOf(
  year: number,
  compared: boolean,
  database: Database.Database,
): NonNullable<SeasonReview['months']> {
  const rows = database
    .prepare(
      `SELECT substr(local_date, 1, 7) AS month, SUM(COALESCE(duration_s,0))/3600.0 AS hours
         FROM activity WHERE local_date BETWEEN ? AND ? GROUP BY month`,
    )
    .all(`${year - 1}-01-01`, `${year}-12-31`) as { month: string; hours: number }[];
  const hours = new Map(rows.map((r) => [r.month, Math.round(r.hours * 10) / 10]));

  return Array.from({ length: 12 }, (_, i) => {
    const month = String(i + 1).padStart(2, '0');
    return {
      hours: hours.get(`${year}-${month}`) ?? 0,
      before: compared ? (hours.get(`${year - 1}-${month}`) ?? 0) : null,
    };
  });
}

const RECORD_COLUMNS = {
  distance: 'distance_m',
  time: 'duration_s',
  climb: 'elevation_gain_m',
} as const;

function recordsOf(from: string, to: string, database: Database.Database): Records[] {
  const rides = database
    .prepare(
      `SELECT activity_type AS type, COUNT(*) AS n FROM activity
        WHERE local_date BETWEEN ? AND ? GROUP BY type`,
    )
    .all(from, to) as { type: string; n: number }[];
  const total = rides.reduce((sum, r) => sum + r.n, 0);
  /* A season on one bike has one set of records, not the same one twice. */
  const ownRecords = RECORD_TYPES.filter((type) => {
    const n = rides.find((r) => r.type === type)?.n ?? 0;
    return n > 0 && n < total;
  });

  return [null, ...ownRecords].map((type) => {
    const best = (column: string) =>
      (database
        .prepare(
          `SELECT activity_id, activity_name, activity_type, local_date, ${column} AS value
             FROM activity
            WHERE local_date BETWEEN ? AND ? AND (? IS NULL OR activity_type = ?) AND ${column} > 0
            ORDER BY ${column} DESC, start_time_local LIMIT 1`,
        )
        .get(from, to, type, type) ?? null) as RideRecord | null;

    /* The week is whole, whichever year its last days are in, and belongs to that of its Monday. */
    const week = database
      .prepare(
        `SELECT ${MONDAY_SQL} AS week_start, COUNT(*) AS rides,
                ROUND(SUM(COALESCE(duration_s,0))/3600.0, 1) AS hours
           FROM activity WHERE ? IS NULL OR activity_type = ?
          GROUP BY week_start HAVING week_start BETWEEN ? AND ? AND SUM(duration_s) > 0
          ORDER BY SUM(duration_s) DESC, week_start LIMIT 1`,
      )
      .get(type, type, from, to) as WeekRecord | undefined;

    return {
      type,
      distance: best(RECORD_COLUMNS.distance),
      time: best(RECORD_COLUMNS.time),
      climb: best(RECORD_COLUMNS.climb),
      week: week ?? null,
    };
  });
}

function eddingtonIn(
  year: number | null,
  inProgress: boolean,
  database: Database.Database,
): Eddington {
  const days = database
    .prepare(
      `SELECT local_date, SUM(COALESCE(distance_m,0)) AS metres
         FROM activity GROUP BY local_date`,
    )
    .all() as { local_date: string; metres: number }[];
  const before = (day: string) =>
    days.filter((d) => d.local_date < day).map((d) => d.metres);

  const ridden = year == null ? days.map((d) => d.metres) : before(`${year + 1}-01-01`);
  const earlier = year == null ? [] : before(`${year}-01-01`);
  const number = eddingtonOf(ridden);
  const km = number + 1;

  return {
    number,
    was: earlier.length === 0 ? null : eddingtonOf(earlier),
    next:
      year == null || inProgress
        ? { km, days: km - ridden.filter((metres) => metres >= km * 1000).length }
        : null,
  };
}
