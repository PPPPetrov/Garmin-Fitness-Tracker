import { config as loadEnv } from 'dotenv';
import { dirname, join, resolve } from 'node:path';

loadEnv();

/** Whether the app syncs by itself. On unless the setting says no, in any of the usual words. */
export function autoSyncEnabled(value: string | undefined): boolean {
  return !['off', 'false', 'no', '0'].includes((value ?? '').trim().toLowerCase());
}

function isTimeZone(value: string): boolean {
  try {
    Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/**
 * The zone that says which day is today: the computer's own, unless the setting names a real one.
 * A computer can name a zone Node refuses to use, and then it is UTC: every figure needs a today.
 */
export function displayTimeZone(
  value: string | undefined,
  own: string = Intl.DateTimeFormat().resolvedOptions().timeZone,
): string {
  if (value && isTimeZone(value)) return value;
  return isTimeZone(own) ? own : 'UTC';
}

const tokenCachePath = resolve(process.env.TOKEN_CACHE_PATH ?? './data/token.json');

export const config = {
  /** The key from .env. One pasted in the app goes before it: see garmin/key.ts. */
  envKey: process.env.GARMIN_PERSONAL_API_KEY,
  autoSync: autoSyncEnabled(process.env.AUTO_SYNC),
  baseUrl: process.env.GARMIN_PERSONAL_API_BASE_URL ?? 'https://personal.connectapi.garmin.com',
  databasePath: resolve(process.env.DATABASE_PATH ?? './data/garmin.db'),
  fitCachePath: resolve(process.env.FIT_CACHE_PATH ?? './data/fit-cache'),
  tokenCachePath,
  /** Beside the token: both are secrets, and both are the same person's. */
  keyPath: join(dirname(tokenCachePath), 'garmin-key.json'),
  displayTimeZone: displayTimeZone(process.env.DISPLAY_TIMEZONE),
  apiPort: Number(process.env.API_PORT ?? 8787),
} as const;

/**
 * The activity search endpoint returns HTTP 500 — not 400 — for limit >= 64.
 * 62 is the highest value that works; 50 leaves headroom.
 */
export const ACTIVITY_PAGE_SIZE = 50;

/** Re-check this many days of recent activities on every sync, to pick up edits. */
export const RESYNC_WINDOW_DAYS = 30;
