/**
 * What the body can do, as against how much it has done.
 *
 * Fitness in the load model is accumulated training load: it rises with any month of
 * hard riding, whether or not the rider got stronger. The figures here move only when
 * the rider does — more power for the same heartbeat, more power held for twenty
 * minutes.
 *
 * Efficiency covers road rides only. Power and heart rate sit together in two separate
 * stretches of this history — indoor rides in 2022–23, road rides from October 2025 —
 * and heart rate runs differently indoors, so one trend across both would compare a
 * trainer with a mountain road.
 */

import type Database from 'better-sqlite3';
import { db } from '../db/index.js';
import { addDays, powerCurveHeldBack, today as todayIso } from './load.js';
import { countAtOrBelow, fifthOf, flooredPercentile, lastBeforeRun } from './rank.js';

export const EFFICIENCY_TYPE = 'road_biking';
export const EFFICIENCY_MIN_MOVING_S = 1800;
export const EFFICIENCY_MIN_MONTH_RIDES = 3;
export const EFFICIENCY_MIN_SPAN_RIDES = 5;
export const EFFICIENCY_SPAN_MONTHS = 3;

export interface EfficiencyRide {
  date: string;
  type: string;
  normalizedPower: number | null;
  avgHr: number | null;
  movingS: number | null;
}

export interface EfficiencyMonth {
  month: string;
  /** Null when the month has fewer than EFFICIENCY_MIN_MONTH_RIDES: one ride is not a month. */
  median: number | null;
  rides: number;
}

export interface EfficiencyReading {
  /** Complete months only, from the first qualifying ride's month, empty months included. */
  months: EfficiencyMonth[];
  /** The month in progress, kept apart so a few early rides are not drawn as a month. */
  thisMonth: EfficiencyMonth;
  /** Over `recentSpan`: the latest three complete months that hold enough rides. */
  recent: number | null;
  /** Over `beforeSpan`: the latest three months before those that hold enough. */
  before: number | null;
  change: number | null;
  recentSpan: [string, string];
  beforeSpan: [string, string];
  /** False when the last three complete months held too few rides and `recent` is older. */
  current: boolean;
  rides: number;
}

/** `'YYYY-MM'` of an ISO date. */
export function monthOf(date: string): string {
  return date.slice(0, 7);
}

/** A `'YYYY-MM'` month moved by `n` months. */
export function addMonths(month: string, n: number): string {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + n;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function round3(value: number | null): number | null {
  return value == null ? null : Math.round(value * 1000) / 1000;
}

/**
 * Normalized power per heartbeat on road rides, by month, and the latest three complete
 * months against three before them. Every road ride counts, steady or not: the textbook
 * steady-only rule leaves about twenty rides on this terrain, and a noisier monthly
 * median over all of them was the agreed trade.
 *
 * Both spans step back over months with too few rides. A winter on the trainer, ridden
 * without a strap, adds nothing here, and it must neither blank the last figure nor be the
 * span the spring is compared with. The spans are returned so the screen can name them.
 */
export function efficiencyReading(rides: readonly EfficiencyRide[], today: string): EfficiencyReading {
  const qualifying = rides
    .filter(
      (r) =>
        r.type === EFFICIENCY_TYPE &&
        r.normalizedPower != null &&
        r.avgHr != null &&
        r.avgHr > 0 &&
        (r.movingS ?? 0) >= EFFICIENCY_MIN_MOVING_S,
    )
    .map((r) => ({ month: monthOf(r.date), ef: r.normalizedPower! / r.avgHr! }));

  const byMonth = new Map<string, number[]>();
  for (const r of qualifying) {
    byMonth.set(r.month, [...(byMonth.get(r.month) ?? []), r.ef]);
  }
  const monthEntry = (month: string): EfficiencyMonth => {
    const values = byMonth.get(month) ?? [];
    return {
      month,
      median: values.length >= EFFICIENCY_MIN_MONTH_RIDES ? round3(median(values)) : null,
      rides: values.length,
    };
  };

  const current = monthOf(today);
  const first = [...byMonth.keys()].sort()[0];
  const months: EfficiencyMonth[] = [];
  if (first != null) {
    for (let m = first; m < current; m = addMonths(m, 1)) months.push(monthEntry(m));
  }

  /** The latest span ending by `last` with enough rides, or the one ending there when none has. */
  const latestSpan = (last: string): { span: [string, string]; value: number | null } => {
    const spanTo = (to: string): [string, string] => [addMonths(to, 1 - EFFICIENCY_SPAN_MONTHS), to];
    for (let to = last; first != null && to >= first; to = addMonths(to, -1)) {
      const span = spanTo(to);
      const values = qualifying.filter((r) => r.month >= span[0] && r.month <= to).map((r) => r.ef);
      if (values.length >= EFFICIENCY_MIN_SPAN_RIDES) return { span, value: median(values) };
    }
    return { span: spanTo(last), value: null };
  };
  const lastComplete = addMonths(current, -1);
  const { span: recentSpan, value: recent } = latestSpan(lastComplete);
  const { span: beforeSpan, value: before } = latestSpan(addMonths(recentSpan[0], -1));

  return {
    months,
    thisMonth: monthEntry(current),
    recent: round3(recent),
    before: round3(before),
    change: recent != null && before != null ? round3(recent / before - 1) : null,
    recentSpan,
    beforeSpan,
    current: recent != null && recentSpan[1] === lastComplete,
    rides: qualifying.length,
  };
}

export const CP_DURATIONS_S = [120, 300, 600, 1200] as const;
export const CP_WINDOW_DAYS = 90;
export const CP_MIN_DURATIONS = 3;

/** One duration of one ride's power curve. The caller passes only rides whose file is parsed. */
export interface CurveEffort {
  activityId: number;
  date: string;
  durationS: number;
  watts: number;
}

/** Garmin's FTP as it stood on a ride, oldest first. */
export interface FtpRide {
  date: string;
  watts: number;
}

export interface CriticalPowerMonth {
  month: string;
  cp: number | null;
  wPrimeJ: number | null;
  /** Distinct rides behind the month's window. */
  rides: number;
  garminFtp: number | null;
}

export interface Best {
  durationS: number;
  watts: number;
  date: string;
}

export interface CriticalPowerReading {
  months: CriticalPowerMonth[];
  /** The window behind the latest month, and the bests that feed it. */
  window: { from: string; to: string; bests: Best[] };
}

/**
 * The two-parameter critical power model, `work = CP × t + W′`, fitted by least squares to
 * the work done at each duration. CP is the power that could in principle be held
 * indefinitely; W′ is the fixed store of work above it.
 *
 * A fit with no positive W′ says the bests do not fall the way a maximal curve does — the
 * efforts were not all-out — and is refused rather than shown.
 */
export function fitCriticalPower(
  bests: readonly { durationS: number; watts: number }[],
): { cp: number; wPrimeJ: number } | null {
  if (bests.length < CP_MIN_DURATIONS) return null;
  const xs = bests.map((b) => b.durationS);
  const ys = bests.map((b) => b.watts * b.durationS);
  const meanX = xs.reduce((a, b) => a + b, 0) / xs.length;
  const meanY = ys.reduce((a, b) => a + b, 0) / ys.length;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < xs.length; i++) {
    sxy += (xs[i]! - meanX) * (ys[i]! - meanY);
    sxx += (xs[i]! - meanX) ** 2;
  }
  const cp = sxy / sxx;
  const wPrime = meanY - cp * meanX;
  if (!(cp > 0) || !(wPrime > 0)) return null;
  return { cp: Math.round(cp * 10) / 10, wPrimeJ: Math.round(wPrime) };
}

function lastDayOf(month: string): string {
  return addDays(`${addMonths(month, 1)}-01`, -1);
}

/** The best at each critical-power duration in the 90 days ending on `end`, earlier ride on a tie. */
function windowBests(efforts: readonly CurveEffort[], end: string): { bests: Best[]; rides: number } {
  const start = addDays(end, -CP_WINDOW_DAYS);
  const inWindow = efforts.filter(
    (e) => e.date > start && e.date <= end && (CP_DURATIONS_S as readonly number[]).includes(e.durationS),
  );
  const best = new Map<number, Best>();
  for (const e of inWindow) {
    const held = best.get(e.durationS);
    if (!held || e.watts > held.watts || (e.watts === held.watts && e.date < held.date)) {
      best.set(e.durationS, { durationS: e.durationS, watts: e.watts, date: e.date });
    }
  }
  return {
    bests: [...best.values()].sort((a, b) => a.durationS - b.durationS),
    rides: new Set(inWindow.map((e) => e.activityId)).size,
  };
}

/**
 * Critical power at the end of every month, from the bests of the 90 days before it,
 * beside Garmin's own FTP on the same day. It only knows the efforts actually ridden:
 * without a hard five- and twenty-minute effort in the window it reads low.
 */
export function criticalPowerReading(
  efforts: readonly CurveEffort[],
  ftp: readonly FtpRide[],
  today: string,
): CriticalPowerReading {
  const current = monthOf(today);
  const ftpOn = (end: string) => {
    let inForce: number | null = null;
    for (const f of ftp) {
      if (f.date > end) break;
      inForce = f.watts;
    }
    return inForce;
  };

  const first = efforts.map((e) => monthOf(e.date)).sort()[0];
  const months: CriticalPowerMonth[] = [];
  if (first != null) {
    for (let m = first; m <= current; m = addMonths(m, 1)) {
      const end = m === current ? today : lastDayOf(m);
      const { bests, rides } = windowBests(efforts, end);
      const fit = fitCriticalPower(bests);
      months.push({
        month: m,
        cp: fit?.cp ?? null,
        wPrimeJ: fit?.wPrimeJ ?? null,
        rides,
        garminFtp: ftpOn(end),
      });
    }
  }

  return {
    months,
    window: { from: addDays(today, -(CP_WINDOW_DAYS - 1)), to: today, bests: windowBests(efforts, today).bests },
  };
}

export interface RampDay {
  date: string;
  fitness: number;
  isWarmup: boolean;
  isEstimated: boolean;
}

export type RampBand = 'lowest' | 'low' | 'middle' | 'high' | 'highest';

const RAMP_BANDS: readonly RampBand[] = ['lowest', 'low', 'middle', 'high', 'highest'];

export interface RampPosition {
  /** The latest day the model holds. The API brings it up to today before it reads. */
  date: string;
  /** Fitness gained over the last seven days, in load points. */
  perWeek: number;
  /** Share of measured days with a lower ramp, floored. */
  percentile: number;
  /** Share of measured days with a higher ramp, floored: "a steeper fall than q% of weeks". */
  percentAbove: number;
  band: RampBand;
  /** The last day before the current spell that was in the same fifth. */
  lastInBand: string | null;
  estimated: boolean;
}

/**
 * How fast fitness is moving, placed against every week this rider has measured. The
 * usual ramp limits are written in TSS, a different scale from Garmin's load points, so
 * the only honest reference is the rider's own history — the same reading form gets.
 */
export function rampPosition(days: readonly RampDay[]): RampPosition | null {
  const byDate = new Map(days.map((d) => [d.date, d]));
  const measured: { date: string; ramp: number; isEstimated: boolean }[] = [];
  for (const d of days) {
    const weekBefore = byDate.get(addDays(d.date, -7));
    if (!weekBefore || d.isWarmup || weekBefore.isWarmup) continue;
    measured.push({ date: d.date, ramp: d.fitness - weekBefore.fitness, isEstimated: d.isEstimated });
  }
  const today = measured[measured.length - 1];
  if (!today) return null;

  const sorted = measured.map((m) => m.ramp).sort((a, b) => a - b);
  const bandOf = (ramp: number) => RAMP_BANDS[fifthOf(flooredPercentile(sorted, ramp))]!;
  const band = bandOf(today.ramp);
  const lastIndex = lastBeforeRun(measured, (m) => bandOf(m.ramp) === band);

  return {
    date: today.date,
    perWeek: Math.round(today.ramp * 100) / 100,
    percentile: flooredPercentile(sorted, today.ramp),
    percentAbove: Math.floor((100 * (sorted.length - countAtOrBelow(sorted, today.ramp))) / sorted.length),
    band,
    lastInBand: lastIndex >= 0 ? measured[lastIndex]!.date : null,
    estimated: today.isEstimated,
  };
}

export const VO2MAX_MIN_MONTH_DAYS = 3;

export interface Vo2maxMonth {
  month: string;
  /** To one decimal. Null when the month has fewer than VO2MAX_MIN_MONTH_DAYS. */
  median: number | null;
  /** Days with a value. */
  days: number;
}

/**
 * Garmin's VO2 max by month, from the first month that holds enough of its values to the last,
 * the months between included. Its figure often moves from one day to the next, so one day is
 * not a month. The month in progress counts as soon as it holds enough: a median is a level, and a
 * part of a month does not make it smaller.
 *
 * The median is rounded here and not on the screen, so that the change between two months is always
 * the difference of the two figures shown.
 */
export function vo2maxMonths(daily: readonly { date: string; value: number }[]): Vo2maxMonth[] {
  const byMonth = new Map<string, number[]>();
  for (const d of daily) {
    const month = monthOf(d.date);
    byMonth.set(month, [...(byMonth.get(month) ?? []), d.value]);
  }
  const enough = [...byMonth]
    .filter(([, values]) => values.length >= VO2MAX_MIN_MONTH_DAYS)
    .map(([month]) => month)
    .sort();
  const last = enough.at(-1);
  if (last == null) return [];

  const months: Vo2maxMonth[] = [];
  for (let month = enough[0]!; month <= last; month = addMonths(month, 1)) {
    const values = byMonth.get(month) ?? [];
    const middle = values.length >= VO2MAX_MIN_MONTH_DAYS ? median(values) : null;
    months.push({
      month,
      median: middle == null ? null : Math.round(middle * 10) / 10,
      days: values.length,
    });
  }
  return months;
}

export interface PerformanceReport {
  /** Rides with a power meter, their files read or not. Zero is a rider without one. */
  poweredRides: number;
  efficiency: EfficiencyReading;
  criticalPower: CriticalPowerReading;
  ramp: RampPosition | null;
  /** Empty while no month holds enough values. */
  vo2max: Vo2maxMonth[];
  /** Rides with a curve on file that the Garmin cross-check holds out of the records. */
  heldBack: number;
  formula: { efficiency: string; criticalPower: string; ramp: string; vo2max: string };
}

/** Everything the Performance screen shows, read from the database and computed on request. */
export function performanceReport(
  database: Database.Database = db(),
  today: string = todayIso(),
): PerformanceReport {
  const rides = database
    .prepare(
      `SELECT local_date, activity_type, normalized_power, avg_hr, moving_duration_s
         FROM ride WHERE normalized_power IS NOT NULL`,
    )
    .all() as {
    local_date: string;
    activity_type: string;
    normalized_power: number | null;
    avg_hr: number | null;
    moving_duration_s: number | null;
  }[];

  const poweredRides = database
    .prepare('SELECT COUNT(*) FROM ride WHERE avg_power IS NOT NULL')
    .pluck()
    .get() as number;

  const efforts = database
    .prepare(
      `SELECT p.activity_id, a.local_date, p.duration_s, p.watts
         FROM power_curve p
         JOIN ride a ON a.activity_id = p.activity_id
         JOIN fit_file f ON f.activity_id = p.activity_id AND f.status = 'parsed'
        WHERE p.duration_s IN (${CP_DURATIONS_S.join(', ')})`,
    )
    .all() as { activity_id: number; local_date: string; duration_s: number; watts: number }[];

  const ftp = database
    .prepare(
      `SELECT local_date, ftp_at_ride FROM ride
        WHERE ftp_at_ride IS NOT NULL ORDER BY local_date`,
    )
    .all() as { local_date: string; ftp_at_ride: number }[];

  const days = database
    .prepare(`SELECT local_date, fitness, is_warmup, is_estimated FROM daily_load ORDER BY local_date`)
    .all() as { local_date: string; fitness: number; is_warmup: number; is_estimated: number }[];

  /* A ride has its own whole number in the activity list. It stands in on a day without a daily one:
     before the first sync that reads them, for a rider whose Garmin gives none, and on a day whose
     daily value Garmin has withdrawn. */
  const vo2max = database
    .prepare(
      `SELECT local_date AS date, value FROM daily_vo2max
       UNION ALL
       SELECT local_date, MAX(vo2max) FROM ride
        WHERE vo2max > 0 AND local_date NOT IN (SELECT local_date FROM daily_vo2max)
        GROUP BY local_date`,
    )
    .all() as { date: string; value: number }[];

  return {
    poweredRides,
    efficiency: efficiencyReading(
      rides.map((r) => ({
        date: r.local_date,
        type: r.activity_type,
        normalizedPower: r.normalized_power,
        avgHr: r.avg_hr,
        movingS: r.moving_duration_s,
      })),
      today,
    ),
    criticalPower: criticalPowerReading(
      efforts.map((e) => ({
        activityId: e.activity_id,
        date: e.local_date,
        durationS: e.duration_s,
        watts: e.watts,
      })),
      ftp.map((f) => ({ date: f.local_date, watts: f.ftp_at_ride })),
      today,
    ),
    ramp: rampPosition(
      days.map((d) => ({
        date: d.local_date,
        fitness: d.fitness,
        isWarmup: d.is_warmup === 1,
        isEstimated: d.is_estimated === 1,
      })),
    ),
    vo2max: vo2maxMonths(vo2max),
    heldBack: powerCurveHeldBack(undefined, undefined, database),
    formula: {
      efficiency:
        'median of normalized power / average heart rate, road rides with at least 30 min moving, by month',
      criticalPower: 'least-squares fit of work = CP·t + W′ to the 90-day bests at 2, 5, 10 and 20 min',
      ramp: 'fitness(d) − fitness(d − 7), ranked against every measured day',
      vo2max: `median of Garmin's own daily VO2 max, months with at least ${VO2MAX_MIN_MONTH_DAYS} days that have one`,
    },
  };
}
