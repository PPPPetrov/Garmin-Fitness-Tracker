import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export type KeyState = 'missing' | 'refused' | 'ok';

interface KeyFile {
  /** The key pasted in the app. */
  key?: string;
  /** The keys Garmin no longer takes, as hashes: one of them may live in .env alone. */
  refused: string[];
}

export type KeyStore = ReturnType<typeof createKeyStore>;

/**
 * The key out of what was pasted, without the spaces, line breaks and quotes that come along.
 *
 * Null when it cannot be a key. A request header takes only plain characters, and the error about
 * any other repeats the whole text, so such a text must never get that far.
 */
export function cleanKey(text: string): string | null {
  const key = text.trim().replace(/^(["'])(.*)\1$/s, '$2').trim();
  return /^[\x21-\x7e]+$/.test(key) ? key : null;
}

const fingerprint = (key: string) => createHash('sha256').update(key).digest('hex');

/**
 * The Garmin key: the one pasted in the app, or else the one in .env.
 *
 * The pasted one goes first because it is the newer: it is asked for when there is none, or when
 * the other has stopped working. Once Garmin refuses it, a different key in .env has its turn, or
 * whoever puts a new one there would never see it used.
 *
 * It has a file of its own rather than a place in the database, so that a backup of the rides
 * never carries it.
 */
export function createKeyStore({ path, envKey }: { path: string; envKey: string | undefined }) {
  function read(): KeyFile {
    try {
      const file = JSON.parse(readFileSync(path, 'utf8')) as Partial<KeyFile> | null;
      return {
        key: typeof file?.key === 'string' ? file.key : undefined,
        refused: Array.isArray(file?.refused) ? file.refused : [],
      };
    } catch {
      return { refused: [] };
    }
  }

  function write(file: KeyFile): void {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(file), { mode: 0o600 });
  }

  function look(): { key: string | null; refused: boolean } {
    const file = read();
    const keys = [file.key, cleanKey(envKey ?? '')].filter((key) => key != null);
    const works = keys.find((key) => !file.refused.includes(fingerprint(key)));
    return { key: works ?? keys[0] ?? null, refused: works === undefined };
  }

  return {
    current: (): string | null => look().key,

    state(): KeyState {
      const { key, refused } = look();
      if (key === null) return 'missing';
      return refused ? 'refused' : 'ok';
    },

    /** Keep a pasted key that Garmin has just accepted. */
    save(key: string): void {
      write({ key, refused: read().refused.filter((other) => other !== fingerprint(key)) });
    },

    /** Garmin does not take this key any more. */
    refuse(key: string): void {
      const file = read();
      if (file.refused.includes(fingerprint(key))) return;
      /* The last few are enough: only the pasted key and the one in .env are ever looked up. */
      write({ ...file, refused: [...file.refused, fingerprint(key)].slice(-5) });
    },

    /** Garmin took this key, whatever it said before. */
    accept(key: string): void {
      const file = read();
      if (!file.refused.includes(fingerprint(key))) return;
      write({ ...file, refused: file.refused.filter((other) => other !== fingerprint(key)) });
    },
  };
}
