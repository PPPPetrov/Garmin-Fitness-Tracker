import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { APP_FAILED, APP_STOPPED, request } from './request';

const answer = (respond: () => Promise<Response>) => mock.method(globalThis, 'fetch', respond);
const json = (status: number, body: unknown) => async () => Response.json(body, { status });

afterEach(() => mock.restoreAll());

describe('request', () => {
  it('hands over an answer that is one', async () => {
    answer(json(200, { rows: [] }));
    assert.deepEqual(await (await request('/api/load')).json(), { rows: [] });
  });

  it('says how to start the app again when nothing answers', async () => {
    answer(async () => {
      throw new TypeError('Failed to fetch');
    });
    await assert.rejects(request('/api/load'), { message: APP_STOPPED });
  });

  it('points at the terminal too when the app is there but has failed', async () => {
    /* A fault inside an app that runs, which starting it again may not mend. */
    answer(async () => new Response('Internal Server Error', { status: 500 }));
    await assert.rejects(request('/api/load'), { message: APP_FAILED });
    /* Vite answers for an API that is gone with a bare 500, and the terminal says so. */
    answer(async () => new Response('', { status: 500 }));
    await assert.rejects(request('/api/load'), { message: APP_FAILED });
    assert.match(APP_FAILED, /terminal/);
    assert.match(APP_FAILED, /npm run dev/);
  });

  it('keeps the sentence the server wrote about the request', async () => {
    answer(json(404, { error: 'No ride with this id.' }));
    await assert.rejects(request('/api/activities/1'), { message: 'No ride with this id.' });
    answer(json(403, { error: 'Open it as localhost.' }));
    await assert.rejects(request('/api/load'), { message: 'Open it as localhost.' });
  });

  it('does not show a refusal that came without a sentence', async () => {
    answer(async () => new Response('404 Not Found', { status: 404 }));
    await assert.rejects(request('/api/gone'), { message: APP_FAILED });
  });
});
