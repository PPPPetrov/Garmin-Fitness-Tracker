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

/** Fewer than this are over before a count could be read. */
const WORTH_COUNTING = 10;

function syncText(progress: Status['progress']): string {
  if (progress?.total == null || progress.total < WORTH_COUNTING) return 'Syncing…';
  const count = `${num(progress.done)} of ${num(progress.total)}`;
  return progress.step === 'files' ? `Power files ${count}` : `${count} rides`;
}

/**
 * How far the header can vouch for the data. A failed sync also has a finishing time, so its
 * status is read first; and the rides are in before the power files, so a sync still running
 * is not yet a finished one. One with no finishing time that this server is not running was cut
 * off, or belongs to the command line; the last one that did finish still says how far it goes.
 */
export function freshness(
  {
    syncing,
    progress,
    key,
    syncedOn,
    lastSync,
  }: Pick<Status, 'syncing' | 'progress' | 'key' | 'syncedOn' | 'lastSync'>,
  today: string,
): { text: string; warn: boolean } {
  if (syncing) return { text: syncText(progress), warn: false };
  if (key === 'refused') return { text: 'Garmin key expired', warn: true };
  if (lastSync?.status === 'failed') return { text: 'Last sync failed', warn: true };
  if (syncedOn != null && (isStale(syncedOn, today) || lastSync?.finished_at == null)) {
    return { text: `Data to ${longDate(syncedOn)}`, warn: true };
  }
  if (!lastSync?.finished_at) {
    return { text: key === 'missing' ? 'Not connected' : 'Never synced', warn: false };
  }
  return { text: `Synced ${stamp(lastSync.finished_at)}`, warn: false };
}

/**
 * The one fact on Overview that most needs attention. Whatever makes the figures wrong outranks
 * the figures: first a missing sync, then rides the load model cannot measure. A load estimated
 * from power is neither: it is every ride on the trainer, and it is marked where it is shown.
 */
export function overviewHeadline({
  fitness,
  change,
  form,
  band,
  syncedOn,
  recent,
  otherSports,
  today,
}: {
  fitness: number | null;
  /** Fitness against the same day last year, when there is one to compare with. */
  change: number | null;
  form: number | null;
  band: FormBand | null;
  syncedOn: string | null;
  /** Rides within the fitness window, and how many of them have no usable load at all. */
  recent: { rides: number; unmeasured: number };
  /** Activities of other sports that a sync has brought in. */
  otherSports: number;
  today: string;
}): { title: string; detail: string } {
  if (fitness == null && otherSports > 0) {
    const sent =
      otherSports === 1 ? '1 activity of another sport' : `${num(otherSports)} activities of other sports`;
    return { title: 'No cycling yet', detail: `Garmin sent ${sent}. This app counts only cycling.` };
  }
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
      detail: `Their training load could not be worked out, so fitness ${num(fitness)} and form ${signed(form ?? 0)} leave out most of their work.`,
    };
  }

  const against =
    change == null
      ? ''
      : change === 0
        ? ', level with last year'
        : `, ${change > 0 ? 'up' : 'down'} ${num(Math.abs(change))} on last year`;
  return {
    title: `Fitness ${num(fitness)}${against}`,
    detail: `Form ${signed(form ?? 0)}${band ? ` sits in your ${BAND_NAME[band]}` : ''}.`,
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

/**
 * How the year stands against the last one, both only as far as today. Early in January last year
 * may have no ride by this day, which does not make this year the first on record.
 */
export function seasonNote(
  { now, before }: { now: Season; before: Season | null },
  since: string | null,
): string {
  if (since == null) return 'No rides yet';
  if (before == null) {
    return Number(since.slice(0, 4)) < now.year
      ? `No ride by this day in ${now.year - 1}`
      : 'Your first season on record';
  }
  const gap = Math.round(now.km) - Math.round(before.km);
  if (gap === 0) return `Level with ${before.year} by this day`;
  return `${num(Math.abs(gap))} ${gap > 0 ? 'more' : 'fewer'} than ${before.year} by this day`;
}

/** Why this week shows no riding: none was done, or none has been brought in. */
export function noRidesNote(syncedOn: string | null, monday: string): string {
  return syncedOn != null && syncedOn < monday
    ? `Not synced since ${shortDate(syncedOn)}`
    : 'No rides since Monday';
}
