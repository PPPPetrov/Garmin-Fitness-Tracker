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
  thisYear,
  typeName,
} from '../format';

const rides = (n: number) => `${num(n)} ride${n === 1 ? '' : 's'}`;

export function seasonTitle(season: number | null): string {
  return season == null ? 'All time' : `Season ${season}`;
}

/** " by this day", while the season is held against the same days of the one before it. */
function byThisDay({ through }: SeasonReview): string {
  /* On the last day of the year the same days are the whole of both. */
  return through != null && !through.endsWith('-12-31') ? ' by this day' : '';
}

/** What is worth knowing beside the title, in a few words: a best, or why nothing is compared. */
export function seasonFact(review: SeasonReview): string | null {
  const { season, since, seasons, totals, before } = review;
  if (season == null) return `Since ${longDate(since)}`;
  if (before == null) {
    if (since.startsWith(`${season}-`)) return `First on record, from ${shortDate(since)}`;
    if (since.startsWith(`${season - 1}-`) && since.slice(5, 7) !== '01') {
      return 'No whole season before it';
    }
    const ridden = seasons.some((s) => s.year === season - 1);
    return `No rides in ${season - 1}${ridden ? byThisDay(review) : ''}`;
  }
  const biggest =
    before.km > 0 && totals.km > 0 && seasons.every((s) => s.year === season || s.km < totals.km);
  return biggest ? 'Biggest season yet' : null;
}

export interface SeasonFigure {
  title: string;
  figure: string;
  unit: string | null;
  /** Null when there is nothing to hold it against, or it was not measured then. */
  before: { change: number; text: string; on: string } | null;
}

/** Under this many rides on either side a percentage says more than there is. */
const MIN_COMPARED = 5;

/** The season's totals. One that was never measured is left out, as on the ride screen. */
export function seasonFigures(review: SeasonReview): SeasonFigure[] {
  const { totals, before } = review;
  const against = (
    now: number,
    then: number | undefined,
    print: (value: number) => string,
  ): SeasonFigure['before'] => {
    if (!then) return null;
    const when = `${before!.year}${byThisDay(review)}`;
    if (Math.min(totals.rides, before!.rides) < MIN_COMPARED) {
      return { change: 0, text: print(then), on: `in ${when}` };
    }
    const change = now - then;
    const share = pct(Math.abs(change), then);
    return share === '0%'
      ? { change: 0, text: 'level', on: `with ${when}` }
      : { change, text: share, on: `on ${when}` };
  };
  const figure = (
    title: string,
    unit: string | null,
    now: number,
    then: number | undefined,
    print: (value: number) => string = num,
  ): SeasonFigure => ({ title, figure: print(now), unit, before: against(now, then, print) });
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
  /** The one still in progress, by its place in the row. */
  current: number | undefined;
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
      current: indexOrNone(oldestFirst.findIndex((s) => s.year === thisYear())),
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
    current: through == null ? undefined : reached - 1,
  };
}

const indexOrNone = (i: number) => (i < 0 ? undefined : i);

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
  const began = was == null || season == null ? '' : ` · ${num(was)} when ${season} began`;
  return {
    meaning: `${days(number)} of ${num(number)} km or more${began}`,
    next: next == null ? null : `${num(next.days)} more day${next.days === 1 ? '' : 's'} of ${num(next.km)} km to reach ${num(next.km)}`,
    done: next == null ? null : (next.km - next.days) / next.km,
  };
}
