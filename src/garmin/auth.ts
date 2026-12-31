import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { config } from '../config.js';
import { cleanKey, createKeyStore, type KeyStore } from './key.js';

const TOKEN_PATH = '/personalapitoken-service/personal-api/personal-api-key/token';
export const KEY_PAGE = 'https://connect.garmin.com/app/settings/personalApiToken';

/** Re-exchange the key once a token has less than this long to live. */
const REFRESH_MARGIN_MS = 60 * 60 * 1000;

/** Somebody waits at the screen for this answer, so a silent Garmin must not hold it for minutes. */
const EXCHANGE_TIMEOUT_MS = 20_000;

/** Garmin said no to the key itself. Trouble at Garmin or on the way there is never this. */
export class KeyRefusedError extends Error {
  constructor() {
    super(`Garmin rejected the API key (401). It may have expired: create a new one at ${KEY_PAGE}`);
    this.name = 'KeyRefusedError';
  }
}

class ExchangeError extends Error {
  constructor(
    readonly status: number,
    detail: string,
  ) {
    super(`Token exchange failed: HTTP ${status} ${detail}`);
    this.name = 'ExchangeError';
  }
}

/** What became of a pasted key. `status` is the number of Garmin's error, when it gave one. */
export type ConnectResult =
  | { result: 'accepted' | 'refused' }
  | { result: 'no-answer'; status: number | null };

interface CachedToken {
  accessToken: string;
  expiresAt: number;
}

function decodeExpiry(jwt: string): number {
  const payload = jwt.split('.')[1];
  if (!payload) throw new Error('Garmin returned a token that is not a JWT');
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { exp?: number };
  if (!claims.exp) throw new Error('Garmin token has no exp claim');
  return claims.exp * 1000;
}

function usable(token: CachedToken | null): token is CachedToken {
  return token !== null && token.expiresAt - Date.now() > REFRESH_MARGIN_MS;
}

export function createAuth({
  keys,
  tokenPath,
  baseUrl,
}: {
  keys: KeyStore;
  tokenPath: string;
  baseUrl: string;
}) {
  let memoryToken: CachedToken | null = null;

  function readCache(): CachedToken | null {
    try {
      return JSON.parse(readFileSync(tokenPath, 'utf8')) as CachedToken;
    } catch {
      return null;
    }
  }

  function keepToken(token: CachedToken): void {
    memoryToken = token;
    mkdirSync(dirname(tokenPath), { recursive: true });
    writeFileSync(tokenPath, JSON.stringify(token), { mode: 0o600 });
  }

  /**
   * Exchange the Personal API key for a bearer token.
   *
   * The endpoint returns the raw JWT as text/plain — not JSON — and the token lives
   * exactly 24 hours. There is no refresh token: renewing means exchanging the key again.
   */
  async function exchange(key: string): Promise<CachedToken> {
    const response = await fetch(baseUrl + TOKEN_PATH, {
      method: 'POST',
      headers: { Authorization: `ApiKey ${key}` },
      signal: AbortSignal.timeout(EXCHANGE_TIMEOUT_MS),
    });
    if (response.status === 401) throw new KeyRefusedError();

    const body = (await response.text()).trim();
    /* The error is stored with the sync, and the answer of a stranger could hold the key. */
    if (!response.ok) {
      throw new ExchangeError(response.status, body.replaceAll(key, '…').slice(0, 300));
    }
    return { accessToken: body, expiresAt: decodeExpiry(body) };
  }

  return {
    async getAccessToken(forceRefresh = false): Promise<string> {
      if (!forceRefresh) {
        if (usable(memoryToken)) return memoryToken.accessToken;
        const cached = readCache();
        if (usable(cached)) {
          memoryToken = cached;
          return cached.accessToken;
        }
      }

      const key = keys.current();
      if (key === null) {
        throw new Error(
          'There is no Garmin key yet. Open the app and paste it there, or put it in .env as ' +
            `GARMIN_PERSONAL_API_KEY. Garmin makes one at ${KEY_PAGE}`,
        );
      }
      try {
        const token = await exchange(key);
        keepToken(token);
        keys.accept(key);
        return token.accessToken;
      } catch (error) {
        if (error instanceof KeyRefusedError) keys.refuse(key);
        throw error;
      }
    },

    /**
     * Ask Garmin about a pasted key, and keep it only if it is accepted.
     *
     * The token that comes back takes the place of the kept one: that would go on working with
     * the old key for up to a day.
     */
    async connect(text: string): Promise<ConnectResult> {
      const key = cleanKey(text);
      if (key === null) return { result: 'refused' };
      let token: CachedToken;
      try {
        token = await exchange(key);
      } catch (error) {
        if (error instanceof KeyRefusedError) return { result: 'refused' };
        return { result: 'no-answer', status: error instanceof ExchangeError ? error.status : null };
      }
      keys.save(key);
      keepToken(token);
      return { result: 'accepted' };
    },
  };
}

export const garminKeys = createKeyStore({ path: config.keyPath, envKey: config.envKey });

export const { getAccessToken, connect } = createAuth({
  keys: garminKeys,
  tokenPath: config.tokenCachePath,
  baseUrl: config.baseUrl,
});
