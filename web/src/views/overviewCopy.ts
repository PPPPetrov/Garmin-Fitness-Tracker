import type { FormBand, Season, Status } from '../api';
import { longDate, num, shortDate, signed, stamp } from '../format';

/**
 * How many of the recent rides it takes for something about them to be worth saying. Below
 * this a drop in fitness is news; above it the drop is mostly the measuring that stopped.
 */
const TELLING_RIDES = 5;
const TELLING_SHARE = 0.5;

/** "Your last 33 rides are", "30 of your last 33 rides are", or null when it is too few to tell. */
function mostOf(count: number, rides: number): string | null {
  if (count < TELLING_RIDES || count < rides * TELLING_SHARE) return null;
  return count === rides
    ? `Your last ${num(rides)} rides are`
    : `${num(count)} of your last ${num(rides)} rides are`;
}

/** Days without a sync before the figures are called old. Yesterday's sync still counts. */
const STALE_AFTER_DAYS = 2;

/**
 * The fifths of the rider's own form distribution, named from the fresh end down.
 * No absolute number appears here: a +12 is a good day for one rider and a flat one for
 * another, and the whole point of the band is that it is this rider's.
 */
export const BAND_NAME: Record<FormBand, string> = {
  freshest: 'freshest fifth',
  fresh: 'second-freshest fifth',
  typical: 'middle fifth',
  tired: 'second-hardest fifth',
  buried: 'hardest fifth',
};

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** Whether days since the last sync are unknown, and so read as rest by the model. */
export function isStale(syncedOn: string | null, today: string): boolean {
  return syncedOn != null && daysBetween(syncedOn, today) >= STALE_AFTER_DAYS;
}

/**
 * How far the header can vouch for the data. A failed sync also has a finishing time, so its
 * status is read first; and the rides are in before the power files, so a sync still running
 * is not yet a finished one.
 */
export function freshness(
  { syncing, syncedOn, lastSync }: Pick<Status, 'syncing' | 'syncedOn' | 'lastSync'>,
  today: string,
): { text: string; warn: boolean } {
  if (syncing) return { text: 'Syncing…', warn: false };
  if (lastSync?.status === 'failed') return { text: 'Last sync failed', warn: true };
  if (syncedOn != null && isStale(syncedOn, today)) {
    return { text: `Data to ${longDate(syncedOn)}`, warn: true };
  }
  if (!lastSync?.finished_at) return { text: 'Never synced', warn: false };
  return { text: `Synced ${stamp(lastSync.finished_at)}`, warn: false };
}

/**
 * The one fact on Overview that most needs attention. Whatever makes the figures wrong outranks
 * the figures: first a missing sync, then rides the load model cannot measure.
 */
export function overviewHeadline({
  fitness,
  change,
  form,
  band,
  syncedOn,
  recent,
  today,
}: {
  fitness: number | null;
  /** Fitness against the same day last year, when there is one to compare with. */
  change: number | null;
  form: number | null;
  band: FormBand | null;
  syncedOn: string | null;
  /** Rides within the fitness window: how many have no usable load, and how many a guessed one. */
  recent: { rides: number; unmeasured: number; estimated: number };
  today: string;
}): { title: string; detail: string } {
  if (fitness == null) {
    return { title: 'No rides yet', detail: 'Run a sync to bring in your Garmin history.' };
  }
  if (syncedOn != null && isStale(syncedOn, today)) {
    return {
      title: `No sync for ${num(daysBetween(syncedOn, today))} days`,
      detail: `Fitness ${num(fitness)} and form ${signed(form ?? 0)} count every day since ${shortDate(syncedOn)} as rest. Sync to bring in your rides.`,
    };
  }

  const unmeasured = mostOf(recent.unmeasured, recent.rides);
  if (unmeasured) {
    return {
      title: `${unmeasured} not measured`,
      detail: `They have no heart rate, so fitness ${num(fitness)} and form ${signed(form ?? 0)} leave out most of their work.`,
    };
  }

  const against =
    change == null
      ? ''
      : change === 0
        ? ', level with last year'
        : `, ${change > 0 ? 'up' : 'down'} ${num(Math.abs(change))} on last year`;
  const estimated = mostOf(recent.estimated, recent.rides);
  return {
    title: `Fitness ${num(fitness)}${against}`,
    detail:
      `Form ${signed(form ?? 0)}${band ? ` sits in your ${BAND_NAME[band]}` : ''}.` +
      (estimated ? ` ${estimated} estimated from power.` : ''),
  };
}

/** This year and the one before it. A year with no ride yet is a real zero, not a gap. */
export function seasonPair(
  rows: readonly Season[],
  year: number,
): { now: Season; before: Season | null } {
  const empty: Season = { year, rides: 0, hours: 0, km: 0, elevation_m: 0, load_points: 0 };
  return {
    now: rows.find((s) => s.year === year) ?? empty,
    before: rows.find((s) => s.year === year - 1) ?? null,
  };
}

/** Why this week shows no riding: none was done, or none has been brought in. */
export function noRidesNote(syncedOn: string | null, monday: string): string {
  return syncedOn != null && syncedOn < monday
    ? `Not synced since ${shortDate(syncedOn)}`
    : 'No rides since Monday';
}
