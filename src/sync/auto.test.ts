import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { autoSyncEnabled } from '../config.js';
import { openDatabase } from '../db/index.js';
import { autoSyncDue, lastAttemptAt } from './auto.js';

const NOW = new Date('2026-12-31T12:00:00.000Z');

const due = (overrides: Partial<Parameters<typeof autoSyncDue>[0]> = {}) =>
  autoSyncDue({
    enabled: true,
    hasKey: true,
    running: false,
    lastAttempt: '2026-12-31T10:00:00.000Z',
    now: NOW,
    ...overrides,
  });

describe('autoSyncDue', () => {
  it('is due when the last attempt is more than an hour old', () => {
    assert.equal(due(), true);
    assert.equal(due({ lastAttempt: '2026-12-31T10:59:59.999Z' }), true);
    assert.equal(due({ lastAttempt: '2026-12-31T11:00:00.000Z' }), false, 'exactly an hour');
    assert.equal(due({ lastAttempt: '2026-12-31T11:50:00.000Z' }), false);
  });

  it('is due when there has never been an attempt', () => {
    assert.equal(due({ lastAttempt: null }), true);
  });

  it('is due when the last attempt is dated in the future, by a clock that was wrong', () => {
    assert.equal(due({ lastAttempt: '2027-01-02T00:00:00.000Z' }), true);
  });

  it('is never due when turned off, without a key, or while a sync is running', () => {
    assert.equal(due({ enabled: false }), false);
    assert.equal(due({ hasKey: false }), false);
    assert.equal(due({ running: true }), false);
  });
});

describe('autoSyncEnabled', () => {
  it('reads off, false, no and 0 as off, in any case', () => {
    for (const value of ['off', 'OFF', ' false ', 'no', '0']) {
      assert.equal(autoSyncEnabled(value), false, JSON.stringify(value));
    }
  });

  it('is on when not set, and for anything else', () => {
    for (const value of [undefined, '', 'on', 'true', '1']) {
      assert.equal(autoSyncEnabled(value), true, JSON.stringify(value));
    }
  });
});

describe('lastAttemptAt', () => {
  it('takes the newest attempt, whatever became of it', () => {
    const database = openDatabase(':memory:');
    const insert = database.prepare(`INSERT INTO sync_run (started_at, mode, status) VALUES (?, 'incremental', ?)`);
    insert.run('2026-12-31T08:00:00.000Z', 'ok');
    insert.run('2026-12-31T09:00:00.000Z', 'failed');
    insert.run('2026-12-31T10:00:00.000Z', 'running');
    assert.equal(lastAttemptAt(database), '2026-12-31T10:00:00.000Z');
  });

  it('is null before the first', () => {
    assert.equal(lastAttemptAt(openDatabase(':memory:')), null);
  });
});
