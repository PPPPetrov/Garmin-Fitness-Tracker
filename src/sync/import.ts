import type Database from 'better-sqlite3';
import { ACTIVITY_PAGE_SIZE, RESYNC_WINDOW_DAYS } from '../config.js';
import { addDays, today } from '../calc/load.js';
import { zonesInRange } from '../calc/zones.js';
import { db, promoteFields } from '../db/index.js';
import {
  getActivity,
  searchActivities,
  type ActivityDetail,
  type ActivityListItem,
} from '../garmin/client.js';

export interface SyncOptions {
  /** Stop at a page we already hold, unless the last sync was cut off. See listActivities. */
  incremental?: boolean;
  onProgress?: (message: string) => void;
}

export interface SyncResult {
  seen: number;
  added: number;
  updated: number;
  detailsFetched: number;
  coverageStart: string | null;
  coverageEnd: string | null;
}

const nowIso = () => new Date().toISOString();

/** Garmin's startTimeLocal is `YYYY-MM-DD HH:MM:SS` in the activity's own timezone. */
function localDateOf(startTimeLocal: string): string {
  return startTimeLocal.slice(0, 10);
}

/** Store one activity of any sport as the list gives it, or bring the stored one up to date. */
export function upsertFromList(
  item: ActivityListItem,
  database: Database.Database = db(),
): 'added' | 'updated' {
  const existing = database
    .prepare('SELECT activity_id FROM activity WHERE activity_id = ?')
    .get(item.activityId);

  database
    .prepare(
      `INSERT INTO activity (
         activity_id, activity_name, activity_type, start_time_local, start_time_gmt,
         local_date, duration_s, moving_duration_s, elapsed_duration_s, distance_m,
         elevation_gain_m, calories, avg_hr, max_hr, avg_power, normalized_power,
         imported_at
       ) VALUES (
         @activity_id, @activity_name, @activity_type, @start_time_local, @start_time_gmt,
         @local_date, @duration_s, @moving_duration_s, @elapsed_duration_s, @distance_m,
         @elevation_gain_m, @calories, @avg_hr, @max_hr, @avg_power, @normalized_power,
         @imported_at
       )
       ON CONFLICT(activity_id) DO UPDATE SET
         activity_name = excluded.activity_name,
         activity_type = CASE excluded.activity_type
           WHEN 'unknown' THEN activity.activity_type ELSE excluded.activity_type END,
         distance_m = excluded.distance_m,
         duration_s = excluded.duration_s,
         moving_duration_s = excluded.moving_duration_s,
         elapsed_duration_s = excluded.elapsed_duration_s,
         elevation_gain_m = excluded.elevation_gain_m,
         avg_hr = excluded.avg_hr,
         max_hr = excluded.max_hr,
         avg_power = excluded.avg_power,
         normalized_power = excluded.normalized_power`,
    )
    .run({
      activity_id: item.activityId,
      activity_name: item.activityName,
      activity_type: item.activityType?.typeKey ?? 'unknown',
      start_time_local: item.startTimeLocal,
      start_time_gmt: item.startTimeGMT ?? null,
      local_date: localDateOf(item.startTimeLocal),
      duration_s: item.duration,
      moving_duration_s: item.movingDuration,
      elapsed_duration_s: item.elapsedDuration,
      distance_m: item.distance,
      elevation_gain_m: item.elevationGain,
      calories: item.calories,
      avg_hr: item.averageHR || null,
      max_hr: item.maxHR || null,
      avg_power: item.avgPower,
      normalized_power: item.normPower,
      imported_at: nowIso(),
    });

  database
    .prepare(
      `INSERT INTO activity_raw (activity_id, list_json, fetched_at)
       VALUES (?, ?, ?)
       ON CONFLICT(activity_id) DO UPDATE SET list_json = excluded.list_json, fetched_at = excluded.fetched_at`,
    )
    .run(item.activityId, JSON.stringify(item), nowIso());
  promoteFields(database, item.activityId);

  return existing ? 'updated' : 'added';
}

/** Rides still without their detail, newest first. One request each, so no other sport is asked for. */
export function pendingDetails(database: Database.Database): number[] {
  return database
    .prepare('SELECT activity_id FROM ride WHERE detail_fetched = 0 ORDER BY local_date DESC')
    .pluck()
    .all() as number[];
}

function applyDetail(activityId: number, detail: ActivityDetail): void {
  const s = detail.summaryDTO;
  const database = db();

  database
    .prepare(
      `UPDATE activity SET
         activity_type = COALESCE(?, activity_type),
         time_zone = ?,
         duration_s = COALESCE(?, duration_s),
         moving_duration_s = COALESCE(?, moving_duration_s),
         elapsed_duration_s = COALESCE(?, elapsed_duration_s),
         distance_m = COALESCE(?, distance_m),
         elevation_gain_m = COALESCE(?, elevation_gain_m),
         elevation_loss_m = ?,
         calories = COALESCE(?, calories),
         avg_hr = COALESCE(?, avg_hr),
         max_hr = COALESCE(?, max_hr),
         avg_cadence = ?,
         avg_temperature = ?,
         avg_power = COALESCE(?, avg_power),
         max_power = ?,
         normalized_power = COALESCE(?, normalized_power),
         max_power_20min = ?,
         ftp_at_ride = ?,
         intensity_factor = ?,
         training_stress_score = ?,
         activity_training_load = ?,
         training_effect = ?,
         anaerobic_training_effect = ?,
         training_effect_label = ?,
         location_name = ?,
         uploaded_at = ?,
         last_updated_at = ?,
         detail_fetched = 1
       WHERE activity_id = ?`,
    )
    .run(
      detail.activityTypeDTO?.typeKey ?? null,
      detail.timeZoneUnitDTO?.timeZone ?? null,
      s?.duration ?? null,
      s?.movingDuration ?? null,
      s?.elapsedDuration ?? null,
      s?.distance ?? null,
      s?.elevationGain ?? null,
      s?.elevationLoss ?? null,
      s?.calories ?? null,
      s?.averageHR || null,
      s?.maxHR || null,
      s?.averageBikeCadence ?? null,
      s?.averageTemperature ?? null,
      s?.averagePower ?? null,
      s?.maxPower ?? null,
      s?.normalizedPower ?? null,
      s?.maxPowerTwentyMinutes ?? null,
      s?.functionalThresholdPower ?? null,
      s?.intensityFactor ?? null,
      s?.trainingStressScore ?? null,
      s?.activityTrainingLoad ?? null,
      s?.trainingEffect ?? null,
      s?.anaerobicTrainingEffect ?? null,
      s?.trainingEffectLabel ?? null,
      detail.locationName ?? null,
      detail.metadataDTO?.uploadedDate ?? null,
      detail.metadataDTO?.lastUpdateDate ?? null,
      activityId,
    );

  database
    .prepare(
      `INSERT INTO activity_raw (activity_id, detail_json, fetched_at)
       VALUES (?, ?, ?)
       ON CONFLICT(activity_id) DO UPDATE SET detail_json = excluded.detail_json, fetched_at = excluded.fetched_at`,
    )
    .run(activityId, JSON.stringify(detail), nowIso());
}

/**
 * Whether the sync before this one ended well. One that was cut off may have listed only the
 * newest pages, and stopping at the first page already known would then leave out the rest for good.
 */
export function lastSyncFinished(database: Database.Database): boolean {
  const last = database.prepare('SELECT status FROM sync_run ORDER BY id DESC LIMIT 1').pluck().get();
  return last === 'ok';
}

/**
 * Bring in Garmin's list of activities, newest first.
 *
 * Unless `everything` is asked for, it stops at a page with nothing new, but not before it has
 * gone back over the last RESYNC_WINDOW_DAYS, so that an activity edited in Garmin is picked up.
 */
export async function listActivities(
  {
    everything,
    day = today(),
    log = () => {},
  }: { everything: boolean; day?: string; log?: (message: string) => void },
  database: Database.Database = db(),
  search: typeof searchActivities = searchActivities,
): Promise<{ seen: number; added: number; updated: number }> {
  const result = { seen: 0, added: 0, updated: 0 };
  const lookBackTo = addDays(day, -RESYNC_WINDOW_DAYS);

  for (;;) {
    const page = await search({ start: result.seen, limit: ACTIVITY_PAGE_SIZE });
    if (!page || page.length === 0) break;

    let newInPage = 0;
    for (const item of page) {
      result.seen++;
      if (upsertFromList(item, database) === 'added') {
        result.added++;
        newInPage++;
      } else {
        result.updated++;
      }
    }
    log(`  listed ${result.seen} activities (${result.added} new)`);

    if (page.length < ACTIVITY_PAGE_SIZE) break;
    const reached = localDateOf(page.at(-1)!.startTimeLocal);
    if (!everything && newInPage === 0 && reached < lookBackTo) break;
  }
  return result;
}

export async function syncActivities(options: SyncOptions = {}): Promise<SyncResult> {
  const database = db();
  const log = options.onProgress ?? (() => {});
  const mode = options.incremental ? 'incremental' : 'full';
  const everything = !options.incremental || !lastSyncFinished(database);

  const run = database
    .prepare(`INSERT INTO sync_run (started_at, mode, status) VALUES (?, ?, 'running')`)
    .run(nowIso(), mode);
  const runId = run.lastInsertRowid;

  const result: SyncResult = {
    seen: 0,
    added: 0,
    updated: 0,
    detailsFetched: 0,
    coverageStart: null,
    coverageEnd: null,
  };

  try {
    Object.assign(result, await listActivities({ everything, log }, database));

    // Detail carries everything that matters: training load, TSS, FTP, training effect.
    const pending = pendingDetails(database);

    log(`  fetching detail for ${pending.length} rides`);
    for (const [index, activityId] of pending.entries()) {
      const detail = await getActivity(activityId);
      if (detail) {
        applyDetail(activityId, detail);
        result.detailsFetched++;
      }
      if ((index + 1) % 25 === 0) log(`  detail ${index + 1}/${pending.length}`);
    }

    const coverage = database
      .prepare('SELECT MIN(local_date) AS lo, MAX(local_date) AS hi FROM activity')
      .get() as { lo: string | null; hi: string | null };
    result.coverageStart = coverage.lo;
    result.coverageEnd = coverage.hi;

    database
      .prepare(
        `UPDATE sync_run SET finished_at = ?, activities_seen = ?, activities_added = ?,
           activities_updated = ?, details_fetched = ?, coverage_start = ?, coverage_end = ?,
           status = 'ok' WHERE id = ?`,
      )
      .run(
        nowIso(),
        result.seen,
        result.added,
        result.updated,
        result.detailsFetched,
        result.coverageStart,
        result.coverageEnd,
        runId,
      );

    return result;
  } catch (error) {
    database
      .prepare(`UPDATE sync_run SET finished_at = ?, status = 'failed', error = ? WHERE id = ?`)
      .run(nowIso(), error instanceof Error ? error.message : String(error), runId);
    throw error;
  }
}

/**
 * Promote fields from the stored list payload into columns, without touching the network.
 *
 * The whole list response has always been kept verbatim in `activity_raw.list_json`, so a
 * field the importer did not read is not a field that has to be fetched again. Re-running
 * is safe and needs no API key: it reads a local file and writes a local file.
 */
export function backfillFromRaw(): { rides: number; heartRate: number; power: number } {
  const database = db();
  const rides = promoteFields(database);
  const { heartRate, power } = zonesInRange('1970-01-01', '2999-12-31', database);
  return { rides, heartRate: heartRate.period.rides, power: power.period.rides };
}
