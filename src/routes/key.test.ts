import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Hono } from 'hono';
import type { ConnectResult } from '../garmin/auth.js';
import { keyRoutes } from './key.js';
import { ownNamesOnly, ownWritesOnly } from './ownNames.js';

/** The route behind the same two checks as in server.ts, and every text it was asked to try. */
function setUp(answer: ConnectResult = { result: 'accepted' }) {
  const tried: string[] = [];
  const app = new Hono();
  app.use('/api/*', ownNamesOnly, ownWritesOnly);
  app.route(
    '/api/key',
    keyRoutes(async (text) => {
      tried.push(text);
      return answer;
    }),
  );
  const post = (body: string, headers: Record<string, string> = {}) =>
    app.request('http://localhost/api/key', { method: 'POST', body, headers });
  return { app, tried, post };
}

describe('POST /api/key', () => {
  it('answers what Garmin said, and never the key', async () => {
    for (const answer of [
      { result: 'accepted' },
      { result: 'refused' },
      { result: 'no-answer', status: 503 },
    ] as ConnectResult[]) {
      const { post, tried } = setUp(answer);
      const response = await post(JSON.stringify({ key: 'secret-key' }));
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), answer);
      assert.deepEqual(tried, ['secret-key']);
    }
  });

  it('refuses a request without a key in it', async () => {
    const { post, tried } = setUp();
    for (const body of ['', '{', 'null', '{}', '{"key":5}', '{"key":""}']) {
      assert.equal((await post(body)).status, 400, body);
    }
    assert.deepEqual(tried, []);
  });

  it('does not take a key from a page of another site', async () => {
    const { post, tried } = setUp();
    const response = await post(JSON.stringify({ key: 'theirs' }), { origin: 'https://example.com' });
    assert.equal(response.status, 403);
    assert.deepEqual(tried, []);
  });

  it('cannot be read', async () => {
    assert.equal((await setUp().app.request('http://localhost/api/key')).status, 404);
  });
});
