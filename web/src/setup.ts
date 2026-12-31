import type { ConnectResult, Status, SyncProgress } from './api';
import { num } from './format';

/** Where Garmin makes a Personal API key. */
export const KEY_PAGE = 'https://connect.garmin.com/app/settings/personalApiToken';

/** What can stand in front of the app: a key to paste, or a first import that is not whole yet. */
export type SetupScreen = 'connect' | 'expired' | 'importing' | 'unfinished';

/**
 * Which of them does, if any.
 *
 * Rides that are here are never locked away: the rider can close the screen over them. Only the
 * first import, while it runs, has no way past it, because every figure would be of half a history.
 */
export function setupScreen(
  status: Pick<Status, 'key' | 'syncing' | 'syncedOn' | 'lastSync' | 'coverage'>,
  { asked, closed }: { /** Sync was pressed without a key that works. */ asked: boolean; closed: boolean },
): SetupScreen | null {
  const hasRides = status.coverage.total > 0;

  if (status.key === 'missing') return !hasRides || asked ? 'connect' : null;
  if (status.key === 'refused') return !hasRides || asked || !closed ? 'expired' : null;

  if (status.syncedOn != null) return null;
  if (status.syncing) return 'importing';
  /* Not a word before the first attempt: automatic syncs can be off on purpose. */
  if (status.lastSync == null) return null;
  return hasRides && closed ? null : 'unfinished';
}

/** The first import as a headline, a share for the bar, and why it stands still if it does. */
export function importStage(progress: SyncProgress | null): {
  title: string;
  share: number | null;
  wait: string | null;
} {
  const wait =
    progress?.waitSeconds != null
      ? `Garmin asked for a short break. It goes on in ${progress.waitSeconds} s.`
      : null;
  if (!progress) return { title: 'Asking Garmin for your rides', share: null, wait };
  const { done, total } = progress;
  if (total == null) {
    const title = done > 0 ? `${num(done)} activities found` : 'Asking Garmin for your rides';
    return { title, share: null, wait };
  }
  return { title: `${num(done)} of ${num(total)} rides`, share: total > 0 ? done / total : 1, wait };
}

/** What an expired key means for the rides that are here. `whole` is a first import that ended. */
export function expiredText({ rides, whole }: { rides: number; whole: boolean }): string {
  if (rides === 0) return 'It has probably expired.';
  return whole
    ? 'It has probably expired. Your rides are safe, and new ones wait for a new key.'
    : 'It has probably expired. The first import is not finished, and goes on with a new key.';
}

export function connectProblem(answer: Exclude<ConnectResult, { result: 'accepted' }>): string {
  if (answer.result === 'refused') {
    return 'Garmin did not accept this key. Copy it again, or make a new one.';
  }
  return answer.status == null
    ? 'Garmin did not answer. Check the internet connection and try again.'
    : `Garmin answered with an error (${answer.status}). Wait a minute and try again.`;
}
