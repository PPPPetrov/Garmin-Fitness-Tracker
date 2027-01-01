import { recomputeDailyLoad } from '../calc/load.js';
import { syncFitFiles } from './fit.js';
import { syncActivities } from './import.js';
import type { StepListener, SyncStep } from './progress.js';
import { syncVo2max } from './vo2max.js';

export interface SyncSteps {
  importRides: (onStep: StepListener) => Promise<unknown>;
  recomputeLoad: () => unknown;
  importVo2max: () => Promise<unknown>;
  importPower: (onStep: StepListener) => Promise<unknown>;
}

const garminSteps: SyncSteps = {
  importRides: (onStep) => syncActivities({ incremental: true, onStep }),
  recomputeLoad: () => recomputeDailyLoad(),
  importVo2max: () => syncVo2max(),
  importPower: (onStep) => syncFitFiles({ onStep }),
};

/** `waitSeconds` is how much is left of a break Garmin asked for, or null when there is none. */
export type SyncProgress = SyncStep & { waitSeconds: number | null };

export type SyncRunner = ReturnType<typeof createSyncRunner>;

/**
 * The sync behind the dashboard, whether the button or the page asked for it: one at a time, and
 * never able to take the server down with it. Nobody awaits it, so an error that escaped here
 * would end the process.
 *
 * The power files come last because they are the slow part and the load model does not read
 * them. Critical power and the power records do, and stop at the last file without this step.
 *
 * VO2 max is one figure on one screen, so a sync goes on without it. The stored values stay, and the
 * next sync asks again.
 */
export function createSyncRunner(
  steps: SyncSteps = garminSteps,
  report: (message: string) => void = console.error,
  now: () => number = Date.now,
) {
  let running = false;
  let step: SyncStep | null = null;
  let waitUntil = 0;

  /* A step that moves on is the end of any break, whatever the clock says. */
  const onStep: StepListener = (next) => {
    step = next;
    waitUntil = 0;
  };

  async function importVo2max(): Promise<void> {
    try {
      await steps.importVo2max();
    } catch (error) {
      report(`VO2 max was not read: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async function run(): Promise<void> {
    try {
      await steps.importRides(onStep);
      steps.recomputeLoad();
      await importVo2max();
      await steps.importPower(onStep);
    } catch (error) {
      report(`Sync failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      running = false;
      step = null;
      waitUntil = 0;
    }
  }

  return {
    isRunning: () => running,
    /** Garmin has asked for a break of so many seconds. */
    waiting(seconds: number): void {
      /* The very first request can be the one that has to wait. */
      if (running) step ??= { step: 'list', done: 0, total: null };
      waitUntil = now() + seconds * 1000;
    },
    progress(): SyncProgress | null {
      if (!step) return null;
      const left = Math.ceil((waitUntil - now()) / 1000);
      return { ...step, waitSeconds: left > 0 ? left : null };
    },
    /** Resolves when the sync ends, however it ends. `null` when one is already running. */
    start(): Promise<void> | null {
      if (running) return null;
      running = true;
      return run();
    },
  };
}
