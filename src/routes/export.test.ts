import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import Database from 'better-sqlite3';
import { openDatabase } from '../db/index.js';
import { HEADERS, csvStyle } from '../export/csv.js';
import { exportRoutes } from './export.js';

const TODAY = '2026-10-25';

function seeded(path = ':memory:') {
  const database = openDatabase(path);
  const insert = database.prepare(
    `INSERT INTO activity (activity_id, activity_name, activity_type, location_name,
                           start_time_local, local_date, duration_s, imported_at)
     VALUES (?, ?, ?, ?, ? || ' 09:00:00', ?, 3600, '2026-10-25')`,
  );
  const ride = (id: number, name: string, type: string, place: string | null, date: string) =>
    insert.run(id, name, type, place, date, date);
  ride(1, 'Витоша изгрев', 'mountain_biking', 'Sofia', '2026-10-01');
  ride(2, 'Hill repeats', 'road_biking', 'Pernik', '2026-10-03');
  ride(3, 'Coffee ride', 'road_biking', 'Sofia', '2026-10-02');
  return database;
}

function setup(database = seeded()) {
  const app = exportRoutes(() => database, () => TODAY, csvStyle('.'));
  /** The ids in the file, in its order. */
  const ids = async (path: string) => {
    const text = await (await app.request(path)).text();
    return text.trimEnd().split('\r\n').slice(1).map((line) => Number(line.split(',')[0]));
  };
  return { database, app, ids };
}

describe('GET /rides.csv', () => {
  it('downloads every ride, newest first, in a file named after the day', async () => {
    const { app, ids } = setup();
    const response = await app.request('/rides.csv');
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'text/csv; charset=utf-8');
    assert.equal(
      response.headers.get('content-disposition'),
      'attachment; filename="rides-2026-10-25.csv"',
    );
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await ids('/rides.csv'), [2, 3, 1]);
  });

  it('keeps the byte order mark and the Cyrillic on the way out', async () => {
    const { app } = setup();
    const bytes = Buffer.from(await (await app.request('/rides.csv')).arrayBuffer());
    assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
    assert.ok(bytes.toString('utf8').includes('Витоша изгрев'));
  });

  it('holds the rides the list shows: of one type, matching a search, or both', async () => {
    const { ids } = setup();
    assert.deepEqual(await ids('/rides.csv?type=road_biking'), [2, 3]);
    assert.deepEqual(await ids('/rides.csv?search=sofia'), [3, 1]);
    assert.deepEqual(await ids('/rides.csv?type=road_biking&search=sofia'), [3]);
    assert.deepEqual(await ids('/rides.csv?from=2026-10-02&to=2026-10-02'), [3]);
  });

  it('is the header alone when no ride matches', async () => {
    const { app } = setup();
    const text = await (await app.request('/rides.csv?search=nowhere')).text();
    assert.equal(text, `${HEADERS.join(',')}\r\n`);
  });
});

describe('who may download', () => {
  it('is this computer under its own names, and no site that points its name here', async () => {
    const { app } = setup();
    for (const host of ['localhost:5273', '127.0.0.1:8787', '[::1]:8787']) {
      assert.equal((await app.request(`http://${host}/database`)).status, 200, host);
    }
    for (const path of ['/database', '/rides.csv']) {
      const response = await app.request(`http://site.example:8787${path}`);
      assert.equal(response.status, 403);
      assert.deepEqual(await response.json(), { error: 'Downloads are only for this computer.' });
    }
  });
});

describe('GET /database', () => {
  it('downloads the whole database, with what is still in the write-ahead log', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'tracker-backup-'));
    const database = seeded(join(folder, 'live.db'));
    try {
      const { app } = setup(database);
      const response = await app.request('/database');
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('content-type'), 'application/vnd.sqlite3');
      assert.equal(
        response.headers.get('content-disposition'),
        'attachment; filename="fitness-tracker-2026-10-25.db"',
      );

      const path = join(folder, 'copy.db');
      writeFileSync(path, Buffer.from(await response.arrayBuffer()));
      const copy = new Database(path);
      try {
        assert.equal(copy.pragma('integrity_check', { simple: true }), 'ok');
        const names = 'SELECT activity_name FROM activity ORDER BY activity_id';
        assert.deepEqual(copy.prepare(names).pluck().all(), database.prepare(names).pluck().all());
      } finally {
        copy.close();
      }
    } finally {
      database.close();
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
