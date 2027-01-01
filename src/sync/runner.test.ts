import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createSyncRunner, type SyncSteps } from './runner.js';

/** Steps that record the order they ran in. Any of them can be replaced. */
function recorded(overrides: Partial<SyncSteps> = {}) {
  const ran: string[] = [];
  const problems: string[] = [];
  const steps: SyncSteps = {
    importRides: async () => void ran.push('rides'),
    recomputeLoad: () => void ran.push('load'),
    importVo2max: async () => void ran.push('vo2max'),
    importPower: async () => void ran.push('power'),
    ...overrides,
  };
  const clock = { now: 0 };
  const runner = createSyncRunner(steps, (message) => problems.push(message), () => clock.now);
  return { ran, problems, clock, runner };
}

const turn = () => new Promise((resolve) => setImmediate(resolve));

describe('createSyncRunner', () => {
  it('brings the power files after the rides, with the load model ready before the slow part', async () => {
    const { ran, runner } = recorded();
    await runner.start();
    assert.deepEqual(ran, ['rides', 'load', 'vo2max', 'power']);
  });

  it('refuses a second sync while the power files are still coming', async () => {
    let finish = () => {};
    const { runner } = recorded({
      importPower: () => new Promise<void>((resolve) => (finish = resolve)),
    });

    const first = runner.start();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(runner.isRunning(), true);
    assert.equal(runner.start(), null);

    finish();
    await first;
    assert.equal(runner.isRunning(), false);
  });

  it('survives Garmin not answering, and can be started again', async () => {
    const { ran, problems, runner } = recorded({
      importRides: async () => {
        throw new Error('fetch failed');
      },
    });

    await runner.start();
    assert.deepEqual(ran, []);
    assert.deepEqual(problems, ['Sync failed: fetch failed']);
    assert.equal(runner.isRunning(), false);
    assert.notEqual(runner.start(), null);
  });

  it('keeps the new rides and their load when only the power files fail', async () => {
    const { ran, problems, runner } = recorded({
      importPower: async () => {
        throw new Error('disk full');
      },
    });

    await runner.start();
    assert.deepEqual(ran, ['rides', 'load', 'vo2max']);
    assert.deepEqual(problems, ['Sync failed: disk full']);
  });

  it('goes on to the power files when only VO2 max fails', async () => {
    const { ran, problems, runner } = recorded({
      importVo2max: async () => {
        throw new Error('HTTP 500');
      },
    });

    await runner.start();
    assert.deepEqual(ran, ['rides', 'load', 'power']);
    assert.deepEqual(problems, ['VO2 max was not read: HTTP 500']);
  });
});

describe('how far a sync has come', () => {
  it('is what the step under way last said, and nothing between syncs', async () => {
    let tell: Parameters<SyncSteps['importRides']>[0] = () => {};
    let finish = () => {};
    const { runner } = recorded({
      importRides: (onStep) => {
        tell = onStep;
        return new Promise<void>((resolve) => (finish = resolve));
      },
    });
    assert.equal(runner.progress(), null);

    const sync = runner.start();
    assert.equal(runner.progress(), null);
    tell({ step: 'rides', done: 142, total: 423 });
    assert.deepEqual(runner.progress(), { step: 'rides', done: 142, total: 423, waitSeconds: null });

    finish();
    await sync;
    assert.equal(runner.progress(), null);
  });

  it('counts the power files after the rides', async () => {
    let finish = () => {};
    const { runner } = recorded({
      importRides: async (onStep) => onStep({ step: 'rides', done: 5, total: 5 }),
      importPower: (onStep) => {
        onStep({ step: 'files', done: 1, total: 3 });
        return new Promise<void>((resolve) => (finish = resolve));
      },
    });
    const sync = runner.start();
    await turn();
    assert.deepEqual(runner.progress(), { step: 'files', done: 1, total: 3, waitSeconds: null });
    finish();
    await sync;
  });

  it('says how long Garmin asked to wait, until it is over', async () => {
    let tell: Parameters<SyncSteps['importRides']>[0] = () => {};
    const { runner, clock } = recorded({
      importRides: (onStep) => {
        tell = onStep;
        return new Promise<void>(() => {});
      },
    });
    void runner.start();
    tell({ step: 'rides', done: 99, total: 423 });
    runner.waiting(33);
    assert.equal(runner.progress()?.waitSeconds, 33);
    clock.now = 12_500;
    assert.equal(runner.progress()?.waitSeconds, 21);
    clock.now = 33_000;
    assert.equal(runner.progress()?.waitSeconds, null);

    runner.waiting(33);
    tell({ step: 'rides', done: 100, total: 423 });
    assert.equal(runner.progress()?.waitSeconds, null);
  });

  it('says so too when the very first request has to wait', () => {
    const { runner } = recorded({ importRides: () => new Promise<void>(() => {}) });
    void runner.start();
    runner.waiting(33);
    assert.deepEqual(runner.progress(), { step: 'list', done: 0, total: null, waitSeconds: 33 });
  });
});
