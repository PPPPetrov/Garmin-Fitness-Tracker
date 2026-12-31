import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { createAuth, KeyRefusedError } from './auth.js';
import { createKeyStore } from './key.js';

const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
/* One moment for all of them, or two tokens for the same key could differ by a second. */
const TOMORROW = Math.floor(Date.now() / 1000) + 24 * 3600;
const tokenFor = (key: string) => `${part({ alg: 'none' })}.${part({ exp: TOMORROW, key })}.x`;

/** A Garmin that takes the keys it is told to, and lists the ones it was asked about. */
const accepted = new Set<string>();
const asked: string[] = [];
let trouble: { status: number; body?: string } | null = null;
const garmin = createServer((req, res) => {
  const key = (req.headers.authorization ?? '').replace('ApiKey ', '');
  asked.push(key);
  if (trouble) return res.writeHead(trouble.status).end(trouble.body ?? '');
  if (!accepted.has(key)) return res.writeHead(401).end('{}');
  res.end(tokenFor(key));
});
await new Promise<void>((resolve) => garmin.listen(0, '127.0.0.1', resolve));
const baseUrl = `http://127.0.0.1:${(garmin.address() as AddressInfo).port}`;
after(() => garmin.close());

function setUp({ envKey, works = [] as string[], url = baseUrl }: { envKey?: string; works?: string[]; url?: string } = {}) {
  accepted.clear();
  works.forEach((key) => accepted.add(key));
  asked.length = 0;
  trouble = null;
  const folder = mkdtempSync(join(tmpdir(), 'auth-'));
  const tokenPath = join(folder, 'token.json');
  const keys = createKeyStore({ path: join(folder, 'garmin-key.json'), envKey });
  return { keys, tokenPath, auth: createAuth({ keys, tokenPath, baseUrl: url }) };
}

describe('connect', () => {
  it('keeps a key that Garmin accepts, and works with it from then on', async () => {
    const { keys, auth } = setUp({ works: ['good'] });
    assert.deepEqual(await auth.connect(' good\n'), { result: 'accepted' });
    assert.equal(keys.current(), 'good');
    assert.equal(await auth.getAccessToken(), tokenFor('good'));
    assert.deepEqual(asked, ['good']);
  });

  it('puts the new key\'s token in place of the old one, in memory and on disk', async () => {
    const { auth, tokenPath } = setUp({ envKey: 'old', works: ['old', 'new'] });
    await auth.getAccessToken();
    await auth.connect('new');
    assert.equal(await auth.getAccessToken(), tokenFor('new'));
    assert.match(readFileSync(tokenPath, 'utf8'), new RegExp(tokenFor('new').split('.')[1]!));
  });

  it('keeps nothing of a refused key, and leaves the one before it alone', async () => {
    const { keys, auth, tokenPath } = setUp({ envKey: 'old', works: ['old'] });
    assert.deepEqual(await auth.connect('wrong'), { result: 'refused' });
    assert.equal(keys.current(), 'old');
    assert.equal(keys.state(), 'ok');
    assert.equal(existsSync(tokenPath), false);
  });

  it('refuses what cannot be a key without asking Garmin', async () => {
    const { auth } = setUp();
    assert.deepEqual(await auth.connect('two words'), { result: 'refused' });
    assert.deepEqual(asked, []);
  });

  it('does not blame the key when Garmin is in trouble or cannot be reached', async () => {
    const { keys, auth } = setUp({ works: ['good'] });
    trouble = { status: 503 };
    assert.deepEqual(await auth.connect('good'), { result: 'no-answer', status: 503 });
    trouble = { status: 200, body: '<html>maintenance</html>' };
    assert.deepEqual(await auth.connect('good'), { result: 'no-answer', status: null });
    assert.equal(keys.state(), 'missing');

    const away = setUp({ url: 'http://127.0.0.1:9' });
    assert.deepEqual(await away.auth.connect('good'), { result: 'no-answer', status: null });
  });
});

describe('getAccessToken', () => {
  it('marks a key that Garmin no longer accepts', async () => {
    const { keys, auth } = setUp({ envKey: 'expired' });
    await assert.rejects(auth.getAccessToken(), KeyRefusedError);
    assert.equal(keys.state(), 'refused');
  });

  it('clears the mark when Garmin takes the same key again', async () => {
    const { keys, auth } = setUp({ envKey: 'good' });
    await assert.rejects(auth.getAccessToken(), KeyRefusedError);
    accepted.add('good');
    await auth.getAccessToken();
    assert.equal(keys.state(), 'ok');
  });

  it('does not mark the key when Garmin is in trouble', async () => {
    const { keys, auth } = setUp({ envKey: 'good' });
    trouble = { status: 500, body: 'no luck with good' };
    await assert.rejects(auth.getAccessToken(), (error: Error) => {
      assert.match(error.message, /HTTP 500/);
      assert.doesNotMatch(error.message, /good/);
      return true;
    });
    assert.equal(keys.state(), 'ok');
  });

  it('says where the key goes when there is none', async () => {
    await assert.rejects(setUp().auth.getAccessToken(), /Open the app and paste it/);
  });

  it('works on with a kept token, and asks again when it is about to run out', async () => {
    const { auth, tokenPath } = setUp({ envKey: 'good', works: ['good'] });
    writeFileSync(tokenPath, JSON.stringify({ accessToken: 'kept', expiresAt: Date.now() + 2 * 3600_000 }));
    assert.equal(await auth.getAccessToken(), 'kept');
    assert.deepEqual(asked, []);
    assert.equal(await auth.getAccessToken(true), tokenFor('good'));
  });
});
