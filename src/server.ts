import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import {
  CHANGE_WINDOW_DAYS,
  CONFIDENCE_WINDOW_DAYS,
  currentFormPosition,
} from './calc/form.js';
import {
  addDays,
  bestPowerCurve,
  ensureCurrentLoad,
  lastSyncedOn,
  loadCoverage,
  otherSports,
  powerCurveHeldBack,
  today,
} from './calc/load.js';
import { performanceReport } from './calc/performance.js';
import { rideDetail } from './calc/ride.js';
import { LOAD_SQL, UNMEASURED_LOAD_SQL } from './calc/rideLoad.js';
import { seasonReview, TOTALS_SQL } from './calc/season.js';
import { weeksInRange } from './calc/weeks.js';
import { zonesInRange } from './calc/zones.js';
import { config } from './config.js';
import { activityFilter } from './db/activityFilter.js';
import { db } from './db/index.js';
import { garminKeys } from './garmin/auth.js';
import { setThrottleListener } from './garmin/client.js';
import { exportRoutes } from './routes/export.js';
import { keyRoutes } from './routes/key.js';
import { ownNamesOnly, ownWritesOnly } from './routes/ownNames.js';
import { planningRoutes } from './routes/planning.js';
import { syncRoutes } from './routes/sync.js';
import { createSyncRunner } from './sync/runner.js';

const app = new Hono();

// First, so that a refused request runs nothing at all, not even the refresh below.
app.use('/api/*', ownNamesOnly, ownWritesOnly);

// Before any screen reads the model: a server left running overnight, or a history not synced
// for weeks, would otherwise answer with the last computed day as if it were today.
app.use('/api/*', async (c, next) => {
  if (c.req.method === 'GET') ensureCurrentLoad();
  await next();
});

app.route('/api/planning', planningRoutes());
app.route('/api/export', exportRoutes());
app.route('/api/key', keyRoutes());

const syncRunner = createSyncRunner();
setThrottleListener(syncRunner.waiting);
app.route('/api/sync', syncRoutes({ runner: syncRunner }));

app.get('/api/status', (c) => {
  const database = db();
  const lastRun = database
    .prepare('SELECT * FROM sync_run ORDER BY id DESC LIMIT 1')
    .get() as Record<string, unknown> | undefined;
  const coverage = database
    .prepare('SELECT MIN(local_date) AS start, MAX(local_date) AS end, COUNT(*) AS total FROM ride')
    .get() as { start: string | null; end: string | null; total: number };

  return c.json({
    coverage,
    fieldCoverage: loadCoverage(),
    otherSports: otherSports(database),
    lastSync: lastRun ?? null,
    syncedOn: lastSyncedOn(),
    syncing: syncRunner.isRunning(),
    progress: syncRunner.progress(),
    key: garminKeys.state(),
    timeZone: config.displayTimeZone,
  });
});

app.get('/api/overview', (c) => {
  const database = db();

  const latest = database
    .prepare('SELECT * FROM daily_load ORDER BY local_date DESC LIMIT 1')
    .get() as Record<string, unknown> | undefined;

  const weeks = weeksInRange(addDays(today(), -182), '2999-12-31', database);

  const recent = database
    .prepare(
      `SELECT activity_id, activity_name, activity_type, local_date, start_time_local,
              distance_m, duration_s, elevation_gain_m, avg_power, normalized_power,
              avg_hr, activity_training_load, estimated_load, training_stress_score, ftp_at_ride
         FROM ride ORDER BY start_time_local DESC LIMIT 10`,
    )
    .all();

  return c.json({ today: latest ?? null, weeks, recent });
});

/**
 * Weekly rollups over an arbitrary range, so the Trends screen can total the period it
 * is showing rather than re-deriving it from the activity list in the browser.
 */
app.get('/api/weeks', (c) => {
  const from = c.req.query('from') ?? '1970-01-01';
  const to = c.req.query('to') ?? '2999-12-31';
  return c.json({ rows: weeksInRange(from, to) });
});

app.get('/api/load', (c) => {
  const from = c.req.query('from') ?? '1970-01-01';
  const to = c.req.query('to') ?? '2999-12-31';
  const rows = db()
    .prepare(
      `SELECT local_date, load_points, ride_count, fitness, fatigue, form,
              is_warmup, unmeasured_rides, estimated_rides, is_estimated
         FROM daily_load WHERE local_date BETWEEN ? AND ? ORDER BY local_date`,
    )
    .all(from, to);
  return c.json({ rows, formula: 'EWMA of Garmin activity training load, estimated from power where there was no heart rate; 42d fitness, 7d fatigue' });
});

app.get('/api/form', (c) => {
  return c.json({
    position: currentFormPosition(),
    windows: { change: CHANGE_WINDOW_DAYS, confidence: CONFIDENCE_WINDOW_DAYS },
  });
});

app.get('/api/zones', (c) => {
  const from = c.req.query('from') ?? '1970-01-01';
  const to = c.req.query('to') ?? today();
  return c.json(zonesInRange(from, to));
});

app.get('/api/activities', (c) => {
  const limit = Math.min(Number(c.req.query('limit') ?? 50), 200);
  const offset = Number(c.req.query('offset') ?? 0);
  const { clause, params } = activityFilter(c.req.query());

  const database = db();
  const total = (
    database.prepare(`SELECT COUNT(*) AS n FROM ride ${clause}`).get(...params) as { n: number }
  ).n;
  const rows = database
    .prepare(
      `SELECT activity_id, activity_name, activity_type, local_date, start_time_local,
              distance_m, duration_s, moving_duration_s, elevation_gain_m,
              avg_power, normalized_power, max_power_20min, ftp_at_ride, intensity_factor,
              training_stress_score, activity_training_load, estimated_load, training_effect,
              avg_hr, max_hr, avg_cadence, location_name
         FROM ride ${clause} ORDER BY start_time_local DESC LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset);

  return c.json({ total, limit, offset, rows });
});

app.get('/api/activities/:id', (c) => {
  const ride = rideDetail(Number(c.req.param('id')));
  return ride ? c.json(ride) : c.json({ error: 'No ride with this id.' }, 404);
});

app.get('/api/performance', (c) => c.json(performanceReport()));

app.get('/api/power-curve', (c) => {
  const since = c.req.query('since');
  const to = c.req.query('to');
  return c.json({ rows: bestPowerCurve(since, to), heldBack: powerCurveHeldBack(since, to) });
});

/**
 * Every calendar year, counted only as far into it as today is, so a season in progress
 * is held against the same ten months of the season before rather than a whole one.
 */
app.get('/api/seasons', (c) => {
  const throughMonthDay = today().slice(5);
  const rows = db()
    .prepare(
      `SELECT CAST(strftime('%Y', local_date) AS INTEGER) AS year,
              ${TOTALS_SQL},
              ROUND(SUM(COALESCE(${LOAD_SQL},0))) AS load_points
         FROM ride
        WHERE strftime('%m-%d', local_date) <= ?
        GROUP BY year ORDER BY year DESC`,
    )
    .all(throughMonthDay);
  return c.json({ throughMonthDay, rows });
});

/** One season in full, `all` for the whole history, or `latest` for the newest with a ride. */
app.get('/api/seasons/:season', (c) => {
  const asked = c.req.param('season');
  const review = seasonReview(asked === 'all' || asked === 'latest' ? asked : Number(asked));
  if (review) return c.json(review);
  const year = /^\d{4}$/.test(asked) ? ` in ${asked}` : '';
  return c.json({ error: `No rides${year}.` }, 404);
});

app.get('/api/types', (c) => {
  const rows = db()
    .prepare(
      `SELECT activity_type, COUNT(*) AS n,
              SUM(CASE WHEN avg_power IS NOT NULL THEN 1 ELSE 0 END) AS powered,
              -- The same two rules as /api/status, so the types add up to its totals.
              COUNT(estimated_load) AS estimated,
              SUM(${UNMEASURED_LOAD_SQL}) AS unmeasured
         FROM ride GROUP BY activity_type ORDER BY n DESC`,
    )
    .all();
  return c.json({ rows });
});

// Loopback only: the API has no authentication, and POST /api/sync spends the Garmin key.
// Without a hostname, Node listens on every interface and the LAN can reach it. A web page open
// on this computer gets past that, and the two checks at the top stop it.
serve({ fetch: app.fetch, port: config.apiPort, hostname: '127.0.0.1' }, (info) => {
  process.stdout.write(`API listening on http://127.0.0.1:${info.port}\n`);
});
