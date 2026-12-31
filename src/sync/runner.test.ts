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
    importPower: async () => void ran.push('power'),
    ...overrides,
  };
  return { ran, problems, runner: createSyncRunner(steps, (message) => problems.push(message)) };
}

describe('createSyncRunner', () => {
  it('brings the power files after the rides, with the load model ready before the slow part', async () => {
    const { ran, runner } = recorded();
    await runner.start();
    assert.deepEqual(ran, ['rides', 'load', 'power']);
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
    assert.deepEqual(ran, ['rides', 'load']);
    assert.deepEqual(problems, ['Sync failed: disk full']);
  });
});
