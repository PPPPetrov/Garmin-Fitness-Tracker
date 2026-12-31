import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Status } from './api';
import { connectProblem, expiredText, importStage, setupScreen } from './setup';

type Seen = Pick<Status, 'key' | 'syncing' | 'syncedOn' | 'lastSync'> & { rides: number };
const screen = (seen: Partial<Seen>, { asked = false, closed = false } = {}) => {
  const { rides, ...status } = {
    key: 'ok' as const,
    syncing: false,
    syncedOn: '2026-12-31',
    lastSync: { finished_at: '2026-12-31T09:20:00Z', status: 'ok' },
    rides: 300,
    ...seen,
  };
  return setupScreen(
    { ...status, coverage: { start: null, end: null, total: rides } },
    { asked, closed },
  );
};
const NEW = { rides: 0, syncedOn: null, lastSync: null };

describe('setupScreen', () => {
  it('stays away from an app that works', () => {
    assert.equal(screen({}), null);
    assert.equal(screen({ syncing: true }), null);
    assert.equal(screen({ lastSync: { finished_at: 'x', status: 'failed' } }), null);
  });

  it('asks for the key when there is nothing else to show', () => {
    assert.equal(screen({ ...NEW, key: 'missing' }), 'connect');
    assert.equal(screen({ ...NEW, key: 'missing' }, { closed: true }), 'connect');
  });

  it('leaves a history without a key alone until a sync is asked for', () => {
    assert.equal(screen({ key: 'missing' }), null);
    assert.equal(screen({ key: 'missing' }, { asked: true }), 'connect');
  });

  it('says that the key has stopped working, and lets the rider past it to the rides', () => {
    assert.equal(screen({ key: 'refused' }), 'expired');
    assert.equal(screen({ key: 'refused' }, { closed: true }), null);
    assert.equal(screen({ key: 'refused' }, { closed: true, asked: true }), 'expired');
    assert.equal(screen({ ...NEW, key: 'refused' }, { closed: true }), 'expired');
  });

  it('shows the first import until the rides are in, not until the power files are', () => {
    assert.equal(screen({ ...NEW, syncing: true }), 'importing');
    assert.equal(screen({ ...NEW, rides: 50, syncing: true }), 'importing');
    assert.equal(screen({ syncing: true, syncedOn: '2026-12-31' }), null);
  });

  it('does not pass a first import that was cut off for a whole history', () => {
    const failed = { finished_at: 'x', status: 'failed' };
    const cutOff = { finished_at: null, status: 'running' };
    assert.equal(screen({ ...NEW, rides: 50, lastSync: failed }), 'unfinished');
    assert.equal(screen({ ...NEW, rides: 50, lastSync: cutOff }), 'unfinished');
    assert.equal(screen({ ...NEW, rides: 50, lastSync: failed }, { closed: true }), null);
    assert.equal(screen({ ...NEW, lastSync: failed }, { closed: true }), 'unfinished');
  });

  it('does not press anybody who has a key and turned automatic syncs off', () => {
    assert.equal(screen(NEW), null);
  });
});

describe('importStage', () => {
  it('counts rides once their number is known', () => {
    assert.deepEqual(importStage({ step: 'rides', done: 142, total: 423, waitSeconds: null }), {
      title: '142 of 423 rides',
      share: 142 / 423,
      wait: null,
    });
  });

  it('counts the list while it is read, with no share of an unknown whole', () => {
    assert.deepEqual(importStage({ step: 'list', done: 1150, total: null, waitSeconds: null }), {
      title: '1,150 activities found',
      share: null,
      wait: null,
    });
  });

  it('says why the count stands still', () => {
    const { wait } = importStage({ step: 'rides', done: 99, total: 423, waitSeconds: 33 });
    assert.equal(wait, 'Garmin asked for a short break. It goes on in 33 s.');
  });

  it('has something to say before the first answer', () => {
    assert.equal(importStage(null).title, 'Asking Garmin for your rides');
    const waiting = importStage({ step: 'list', done: 0, total: null, waitSeconds: 33 });
    assert.equal(waiting.title, 'Asking Garmin for your rides');
    assert.match(waiting.wait!, /33 s/);
  });
});

describe('expiredText', () => {
  it('does not call half a history safe and whole', () => {
    assert.match(expiredText({ rides: 300, whole: true }), /Your rides are safe/);
    assert.match(expiredText({ rides: 50, whole: false }), /first import is not finished/);
    assert.equal(expiredText({ rides: 0, whole: false }), 'It has probably expired.');
  });
});

describe('connectProblem', () => {
  it('blames the key only when Garmin did', () => {
    assert.match(connectProblem({ result: 'refused' }), /did not accept this key/);
    assert.match(connectProblem({ result: 'no-answer', status: null }), /did not answer/);
    assert.match(connectProblem({ result: 'no-answer', status: 503 }), /an error \(503\)/);
  });
});
