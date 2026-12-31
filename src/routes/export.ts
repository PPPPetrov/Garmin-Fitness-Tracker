import type Database from 'better-sqlite3';
import { Hono } from 'hono';
import { today as todayLocal } from '../calc/load.js';
import { activityFilter } from '../db/activityFilter.js';
import { db } from '../db/index.js';
import { csvStyle, ridesCsv, type CsvStyle, type ExportedRide } from '../export/csv.js';

/** The names a browser on this computer reaches the app by. */
const OWN_NAMES = ['localhost', '127.0.0.1', '[::1]'];

/** A download is made when it is asked for, so the browser must not keep an old one. */
const download = (type: string, name: string) => ({
  'Content-Type': type,
  'Content-Disposition': `attachment; filename="${name}"`,
  'Cache-Control': 'no-store',
});

/**
 * What the rider can take away: the rides as a spreadsheet file, and the whole database.
 *
 * Their own Hono app, like the planning routes, so a test can call them without importing
 * server.ts. Both only read, and neither leaves a file on this side.
 */
export function exportRoutes(
  getDb: () => Database.Database = db,
  getToday: () => string = todayLocal,
  style: CsvStyle = csvStyle(),
): Hono {
  const app = new Hono();

  // A web page can point its own name at this computer and then read the answers as its own. One
  // request here gives away everything, so the name it came by has to be ours.
  app.use('*', async (c, next) => {
    if (!OWN_NAMES.includes(new URL(c.req.url).hostname)) {
      return c.json({ error: 'Downloads are only for this computer.' }, 403);
    }
    await next();
  });

  app.get('/rides.csv', (c) => {
    const { clause, params } = activityFilter(c.req.query());
    const rides = getDb()
      .prepare(`SELECT * FROM activity ${clause} ORDER BY start_time_local DESC`)
      .all(...params) as ExportedRide[];
    return c.body(
      ridesCsv(rides, style),
      200,
      download('text/csv; charset=utf-8', `rides-${getToday()}.csv`),
    );
  });

  // A copy of the open database, so what is still in the write-ahead log is in it too. Copying
  // garmin.db by hand while the app runs would miss that.
  app.get('/database', (c) =>
    c.body(
      new Uint8Array(getDb().serialize()),
      200,
      download('application/vnd.sqlite3', `fitness-tracker-${getToday()}.db`),
    ),
  );

  return app;
}
