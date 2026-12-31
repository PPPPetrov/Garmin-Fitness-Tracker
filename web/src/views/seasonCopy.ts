import type { Eddington, SeasonRecords, SeasonReview } from '../api';
import {
  addDays,
  duration,
  km,
  longDate,
  monthName,
  num,
  pct,
  rideName,
  shortDate,
  typeName,
} from '../format';

const rides = (n: number) => `${num(n)} ride${n === 1 ? '' : 's'}`;

export function seasonTitle(season: number | null): string {
  return season == null ? 'All time' : `Season ${season}`;
}

/** The line under the title: how this season went, held against the one before it. */
export function seasonFinding(review: SeasonReview): string {
  const { season, through, since, seasons, totals, before } = review;
  if (season == null) return `${rides(totals.rides)} since ${longDate(since)}.`;
  /* On the last day of the year the same days are the whole of both. */
  const byThisDay = through != null && !through.endsWith('-12-31') ? ' by this day' : '';

  if (before == null) {
    if (since.startsWith(`${season}-`)) {
      return `Your first season on record, from ${shortDate(since)}.`;
    }
    if (since.startsWith(`${season - 1}-`) && since.slice(5, 7) !== '01') {
      return 'No whole season before it to compare with.';
    }
    const ridden = seasons.some((s) => s.year === season - 1);
    return `No rides in ${season - 1}${ridden ? byThisDay : ''} to compare it with.`;
  }
  /* No distance is one that was not measured, and says nothing about the other. */
  if (before.km === 0 || totals.km === 0) {
    return `${rides(totals.rides)}, against ${num(before.rides)} in ${before.year}${byThisDay}.`;
  }

  const gap = totals.km - before.km;
  const share = pct(Math.abs(gap), before.km);
  if (share === '0%') return `Level with ${before.year} in km${byThisDay}.`;
  const against = `${share} ${gap > 0 ? 'more' : 'fewer'} km than ${before.year}${byThisDay}.`;
  const biggest = seasons.every((s) => s.year === season || s.km < totals.km);
  return biggest ? `Your biggest season yet: ${against}` : against;
}

export interface SeasonFigure {
  title: string;
  figure: string;
  unit: string | null;
  before: string | null;
}

/** The season's totals. One that was never measured is left out, as on the ride screen. */
export function seasonFigures({ totals, before }: SeasonReview): SeasonFigure[] {
  const figure = (
    title: string,
    unit: string | null,
    now: number,
    then: number | undefined,
    print: (value: number) => string = num,
  ): SeasonFigure => ({
    title,
    figure: print(now),
    unit,
    before: then ? `${print(then)} in ${before!.year}` : null,
  });
  /* In the first days of a year one short ride would round to no hours at all. */
  const hours = (value: number) => num(value, value < 10 ? 1 : 0);
  return [
    ...(totals.km > 0 ? [figure('Distance', 'km', totals.km, before?.km)] : []),
    figure('Time', 'h', totals.hours, before?.hours, hours),
    ...(totals.elevation_m > 0
      ? [figure('Climb', 'm', totals.elevation_m, before?.elevation_m)]
      : []),
    figure('Rides', null, totals.rides, before?.rides),
  ];
}

export interface SeasonColumns {
  title: string;
  name: string;
  labels: string[];
  /** The same where there is no room for them. */
  short: string[];
  /** Null for a month still to come: no column, rather than one of nothing. */
  values: (number | null)[];
  behind: { name: string; values: number[] } | null;
}

/** The hours of a season by month, or of the whole history by year. */
export function seasonColumns({
  season,
  through,
  seasons,
  months,
}: SeasonReview): SeasonColumns {
  if (season == null || months == null) {
    const oldestFirst = [...seasons].reverse();
    return {
      title: 'Hours by year',
      name: 'Hours',
      labels: oldestFirst.map((s) => String(s.year)),
      short: oldestFirst.map((s) => `'${String(s.year).slice(2)}`),
      values: oldestFirst.map((s) => s.hours),
      behind: null,
    };
  }
  const reached = through == null ? 12 : Number(through.slice(5, 7));
  const labels = months.map((_, i) => monthName(`${season}-${i + 1}`));
  return {
    title: 'Hours by month',
    name: String(season),
    labels,
    short: labels.map((label) => label.slice(0, 1)),
    values: months.map((m, i) => (i < reached ? m.hours : null)),
    behind: months.every((m) => m.before == null)
      ? null
      : { name: String(season - 1), values: months.map((m) => m.before ?? 0) },
  };
}

/** "20–26 Jul": a week by its first and last day, each month and year named once. */
export function weekSpan(monday: string, withYear: boolean): string {
  const sunday = addDays(monday, 6);
  if (monday.slice(0, 4) !== sunday.slice(0, 4)) return `${longDate(monday)} – ${longDate(sunday)}`;
  const end = withYear ? longDate(sunday) : shortDate(sunday);
  return monday.slice(0, 7) === sunday.slice(0, 7)
    ? `${Number(monday.slice(8))}–${end}`
    : `${shortDate(monday)} – ${end}`;
}

export interface RecordRow {
  label: string;
  figure: string;
  unit: string | null;
  note: string;
  /** The ride that holds it. A week is no one ride. */
  rideId: number | null;
}

export function recordRows(records: SeasonRecords, withYear: boolean): RecordRow[] {
  const best = [
    { label: 'Longest ride', best: records.distance, unit: 'km', print: (m: number) => km(m) },
    { label: 'Longest time', best: records.time, unit: null, print: duration },
    { label: 'Biggest climb', best: records.climb, unit: 'm', print: (m: number) => num(m) },
  ].flatMap(({ label, best, unit, print }) => {
    if (best == null) return [];
    const day = withYear ? longDate(best.local_date) : shortDate(best.local_date);
    const name = rideName(best.activity_name, typeName(best.activity_type));
    return [
      { label, figure: print(best.value), unit, note: `${day} · ${name}`, rideId: best.activity_id },
    ];
  });
  if (records.week == null) return best;

  const { week_start, hours, rides: count } = records.week;
  return [
    ...best,
    {
      label: 'Best week',
      figure: num(hours, 1),
      unit: 'h',
      note: `${weekSpan(week_start, withYear)} · ${rides(count)}`,
      rideId: null,
    },
  ];
}

/** What the number means, and what the next one takes with the share of it already ridden. */
export function eddingtonLines(
  { number, was, next }: Eddington,
  season: number | null,
): { meaning: string; next: string | null; done: number | null } {
  const days = (n: number) => `${num(n)} day${n === 1 ? '' : 's'}`;
  const change =
    was == null || season == null
      ? ''
      : was === number
        ? `, the same as when ${season} began`
        : `, up from ${num(was)} when ${season} began`;
  return {
    meaning: `${days(number)} of at least ${num(number)} km${change}`,
    next:
      next == null
        ? null
        : `${num(next.days)} more day${next.days === 1 ? '' : 's'} of ${num(next.km)} km or more ${next.days === 1 ? 'makes' : 'make'} it ${num(next.km)}`,
    done: next == null ? null : (next.km - next.days) / next.km,
  };
}
