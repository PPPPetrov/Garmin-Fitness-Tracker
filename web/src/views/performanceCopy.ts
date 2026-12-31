import type { EfficiencyMonth, Vo2maxMonth } from '../api';
import { DASH, monthYear, num } from '../format';

/**
 * Why there is no critical power for now. A window can hold powered rides and still give no
 * fit — no twenty-minute effort, or bests that do not fall the way all-out ones do — and
 * telling that rider they have no rides with power would be false.
 */
export function noEstimateReason(ridesInWindow: number): string {
  return ridesInWindow > 0
    ? 'Too few hard efforts in the last 90 days'
    : 'No ride with power in the last 90 days';
}

/** A span of months: "Sep–Nov", with the year once it is not the current one. */
export function spanLabel([from, to]: [string, string], thisYear: number): string {
  const name = (month: string) => monthYear(`${month}-01`, true);
  const [first, last] = [name(from).split(' '), name(to).split(' ')];
  if (first[1] !== last[1]) return `${name(from)}–${name(to)}`;
  return `${first[0]}–${Number(last[1]) === thisYear ? last[0] : name(to)}`;
}

/** Why the efficiency chart is empty: no rides at all, or only the month in progress so far. */
export function efficiencyEmptyText(thisMonth: EfficiencyMonth): string {
  if (thisMonth.rides === 0) return 'No road ride with power and heart rate yet.';
  const month = monthYear(`${thisMonth.month}-01`).split(' ')[0];
  const median = thisMonth.median == null ? DASH : thisMonth.median.toFixed(2);
  const rides = thisMonth.rides === 1 ? 'ride' : 'rides';
  return `No complete month yet. ${month} so far: ${median} from ${thisMonth.rides} ${rides}.`;
}

export interface Vo2maxReading {
  figure: string;
  /** Always with its year: after a winter without values it is not a recent month. */
  month: string;
  change: { value: number; text: string; tone: 'good' | 'bad' | 'even'; on: string } | null;
  /** The line in words. */
  label: string;
}

/** The latest month of VO2 max, held against the one before it that has a figure. */
export function vo2maxReading(months: readonly Vo2maxMonth[]): Vo2maxReading | null {
  /* Garmin gives whole numbers, and a median can fall halfway between two. */
  const print = (value: number) => num(value, Number.isInteger(value) ? 0 : 1);
  const name = (month: string) => monthYear(`${month}-01`, true);

  const known = months.flatMap(({ month, median }) => (median == null ? [] : [{ month, median }]));
  const latest = known.at(-1);
  if (latest == null) return null;

  const before = known.at(-2);
  const value = before == null ? 0 : latest.median - before.median;
  const sameYear = before?.month.slice(0, 4) === latest.month.slice(0, 4);
  const against = before == null ? '' : sameYear ? name(before.month).split(' ')[0]! : name(before.month);
  return {
    figure: print(latest.median),
    month: name(latest.month),
    change:
      before == null
        ? null
        : {
            value,
            text: value === 0 ? 'level' : print(Math.abs(value)),
            tone: value > 0 ? 'good' : value < 0 ? 'bad' : 'even',
            on: `${value === 0 ? 'with' : 'on'} ${against}`,
          },
    label: `VO2 max by month: ${known.map((m) => `${name(m.month)} ${print(m.median)}`).join(', ')}`,
  };
}

/**
 * What a card says when it has no power file to draw from. On a first run the screens open while the
 * files are still on their way, and Sync cannot be pressed then.
 */
export function noPowerFilesText(syncing: boolean): string {
  return syncing ? 'The power files are still coming in.' : 'No power files yet. Press Sync.';
}

/**
 * Which parts of Performance this rider's own rides can fill. A card that needs a sensor they do
 * not have is left out rather than drawn empty, and `note` says in one line what it would take.
 */
export function performanceParts({
  poweredRides,
  efficiencyRides,
}: {
  poweredRides: number;
  efficiencyRides: number;
}): { power: boolean; efficiency: boolean; note: string | null } {
  const power = poweredRides > 0;
  const efficiency = efficiencyRides > 0;
  return {
    power,
    efficiency,
    note: !power
      ? 'Critical power, best power and efficiency need a power meter.'
      : !efficiency
        ? 'Efficiency needs road rides with both power and heart rate.'
        : null,
  };
}

/** What efficiency is, the same wherever it is drawn. */
export const EFFICIENCY_INFO =
  'Normalized power per heartbeat on road rides that have both. More watts for the same heartbeat means a better aerobic engine. The line is the median of each month with 3 such rides or more; the figure is over the latest three full months with 5. Indoor rides are left out, because heart rate runs differently on a trainer, and a hot month reads lower.';

/**
 * How much fitness changed over the seven days before each day: the same sum as the server's ramp
 * rate. Null where either day still sat inside the warm-up.
 */
export function rampSeries(
  days: readonly { fitness: number; is_warmup: number }[],
): (number | null)[] {
  return days.map((day, i) => {
    const before = days[i - 7];
    if (before == null || day.is_warmup !== 0 || before.is_warmup !== 0) return null;
    return day.fitness - before.fitness;
  });
}

/** Where the ramp rate stands among the rider's own weeks: how fast a rise, or how steep a fall. */
export function rampPlace(ramp: { perWeek: number; percentile: number; percentAbove: number }): string {
  return ramp.perWeek >= 0
    ? `faster than ${ramp.percentile}% of weeks`
    : `steeper than ${ramp.percentAbove}% of weeks`;
}

/** Faster than nine in ten of the rider's own weeks is worth a look before it goes on. */
const FAST_FROM = 90;

export function rampFlag(ramp: { perWeek: number; percentile: number }): string | undefined {
  return ramp.perWeek > 0 && ramp.percentile >= FAST_FROM ? 'Fast' : undefined;
}
