import type Database from 'better-sqlite3';
import { Hono } from 'hono';
import { today as todayLocal } from '../calc/load.js';
import { activityFilter } from '../db/activityFilter.js';
import { db } from '../db/index.js';
import { csvStyle, ridesCsv, type CsvStyle, type ExportedRide } from '../export/csv.js';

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
