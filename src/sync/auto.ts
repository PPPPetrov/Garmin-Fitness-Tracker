import type Database from 'better-sqlite3';

/** An automatic sync leaves at least this long after the last attempt. */
export const AUTO_SYNC_AFTER_MS = 60 * 60 * 1000;

/**
 * When a sync last started, whatever became of it. Attempts are counted rather than successes,
 * so that a failing sync is not tried again on every visit.
 */
export function lastAttemptAt(database: Database.Database): string | null {
  const row = database
    .prepare('SELECT started_at FROM sync_run ORDER BY id DESC LIMIT 1')
    .get() as { started_at: string } | undefined;
  return row?.started_at ?? null;
}

/**
 * Whether a sync nobody asked for should start now.
 *
 * Without a key that works it never does: an imported database can be browsed without one, and an
 * attempt would only leave "Last sync failed" on the screen. An attempt dated in the future comes from a
 * clock that was wrong, and is no reason to wait for that day.
 */
export function autoSyncDue({
  enabled,
  hasKey,
  running,
  lastAttempt,
  now,
}: {
  enabled: boolean;
  hasKey: boolean;
  running: boolean;
  lastAttempt: string | null;
  now: Date;
}): boolean {
  if (!enabled || !hasKey || running) return false;
  if (lastAttempt == null) return true;
  const age = now.getTime() - new Date(lastAttempt).getTime();
  return age < 0 || age > AUTO_SYNC_AFTER_MS;
}
