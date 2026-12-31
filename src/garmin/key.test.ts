import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { cleanKey, createKeyStore } from './key.js';

const newPath = () => join(mkdtempSync(join(tmpdir(), 'key-')), 'data', 'garmin-key.json');

describe('cleanKey', () => {
  it('takes off what comes along when a key is copied', () => {
    assert.equal(cleanKey('  abc-123\r\n'), 'abc-123');
    assert.equal(cleanKey('"abc-123"'), 'abc-123');
    assert.equal(cleanKey("'abc-123'"), 'abc-123');
  });

  it('is nothing when the text cannot be a key', () => {
    /* These would not fit in a request header, and the error about that repeats the text. */
    for (const text of ['', '   ', 'two words', 'line\nbreak', 'ключ', '""']) {
      assert.equal(cleanKey(text), null, JSON.stringify(text));
    }
  });
});

describe('createKeyStore', () => {
  it('has no key before one is given', () => {
    const keys = createKeyStore({ path: newPath(), envKey: undefined });
    assert.equal(keys.current(), null);
    assert.equal(keys.state(), 'missing');
  });

  it('works with the key from .env, and with an empty one there is none', () => {
    assert.equal(createKeyStore({ path: newPath(), envKey: ' env-key ' }).current(), 'env-key');
    assert.equal(createKeyStore({ path: newPath(), envKey: '' }).state(), 'missing');
  });

  it('puts a pasted key before the one in .env, and still has it after a restart', () => {
    const path = newPath();
    createKeyStore({ path, envKey: 'env-key' }).save('pasted');
    assert.equal(createKeyStore({ path, envKey: 'env-key' }).current(), 'pasted');
  });

  it('remembers a refused key after a restart, without writing it down', () => {
    const path = newPath();
    createKeyStore({ path, envKey: 'env-key' }).refuse('env-key');
    assert.equal(createKeyStore({ path, envKey: 'env-key' }).state(), 'refused');
    assert.doesNotMatch(readFileSync(path, 'utf8'), /env-key/);
  });

  it('does not hold a new key to the refusal of the old one', () => {
    const path = newPath();
    const keys = createKeyStore({ path, envKey: 'old' });
    keys.refuse('old');
    assert.equal(createKeyStore({ path, envKey: 'new' }).state(), 'ok');
    keys.save('pasted');
    assert.equal(keys.state(), 'ok');
    /* A sync that began with the old key can still hear about it afterwards. */
    keys.refuse('old');
    assert.equal(keys.state(), 'ok');
    assert.equal(keys.current(), 'pasted');
  });

  it('takes the same key back once Garmin accepts it again', () => {
    const keys = createKeyStore({ path: newPath(), envKey: undefined });
    keys.save('key');
    keys.refuse('key');
    assert.equal(keys.state(), 'refused');
    keys.save('key');
    assert.equal(keys.state(), 'ok');
  });

  it('turns to a new key in .env when the pasted one has stopped working', () => {
    const path = newPath();
    const pasted = createKeyStore({ path, envKey: 'old-env' });
    pasted.save('pasted');
    pasted.refuse('pasted');

    const keys = createKeyStore({ path, envKey: 'new-env' });
    assert.equal(keys.current(), 'new-env');
    assert.equal(keys.state(), 'ok');

    /* And when that one fails too, it does not go round in circles between the two. */
    keys.refuse('new-env');
    assert.equal(keys.state(), 'refused');
    assert.equal(createKeyStore({ path, envKey: 'new-env' }).state(), 'refused');
  });

  it('forgets a refusal when Garmin takes the key after all', () => {
    const path = newPath();
    const keys = createKeyStore({ path, envKey: 'env-key' });
    keys.refuse('env-key');
    keys.accept('env-key');
    assert.equal(createKeyStore({ path, envKey: 'env-key' }).state(), 'ok');
  });

  it('reads a damaged file as no file', () => {
    const path = newPath();
    createKeyStore({ path, envKey: undefined }).save('key');
    for (const text of ['{', 'null', '[]', '{"key":5}', '{"refused":"x"}']) {
      writeFileSync(path, text);
      assert.equal(createKeyStore({ path, envKey: 'env-key' }).current(), 'env-key', text);
    }
  });
});
