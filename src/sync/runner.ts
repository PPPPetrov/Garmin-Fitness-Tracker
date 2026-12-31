import { recomputeDailyLoad } from '../calc/load.js';
import { syncFitFiles } from './fit.js';
import { syncActivities } from './import.js';

export interface SyncSteps {
  importRides: () => Promise<unknown>;
  recomputeLoad: () => unknown;
  importPower: () => Promise<unknown>;
}

const garminSteps: SyncSteps = {
  importRides: () => syncActivities({ incremental: true }),
  recomputeLoad: () => recomputeDailyLoad(),
  importPower: () => syncFitFiles(),
};

export type SyncRunner = ReturnType<typeof createSyncRunner>;

/**
 * The sync behind the dashboard, whether the button or the page asked for it: one at a time, and
 * never able to take the server down with it. Nobody awaits it, so an error that escaped here
 * would end the process.
 *
 * The power files come last because they are the slow part and the load model does not read
 * them. Critical power and the power records do, and stop at the last file without this step.
 */
export function createSyncRunner(
  steps: SyncSteps = garminSteps,
  report: (message: string) => void = console.error,
) {
  let running = false;

  async function run(): Promise<void> {
    try {
      await steps.importRides();
      steps.recomputeLoad();
      await steps.importPower();
    } catch (error) {
      report(`Sync failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      running = false;
    }
  }

  return {
    isRunning: () => running,
    /** Resolves when the sync ends, however it ends. `null` when one is already running. */
    start(): Promise<void> | null {
      if (running) return null;
      running = true;
      return run();
    },
  };
}
