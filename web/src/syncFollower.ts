import type { Status } from './api';

export interface SyncApi {
  /** Ask for a sync if one is due. Whether the server started one. */
  requestAuto(): Promise<boolean>;
  /** Ask for a sync now. Resolves when one is running, this one or another; rejects otherwise. */
  requestSync(): Promise<void>;
  readStatus(): Promise<Status>;
}

export interface SyncHooks {
  onStatus(status: Status): void;
  /** There may be new rides: the screens should read again. */
  onNewData(): void;
  /** The wait between two readings of the status. */
  pause(): Promise<void>;
}

/**
 * Asks for a sync and follows it to its end, so that the page can show what it brought.
 *
 * New data is announced once, when nothing is running any more: the rides are in before the
 * power files, and critical power is read from those. It is announced for a sync another window
 * or the command line ran too, recognised by a finishing time this page has not seen.
 */
export function createSyncFollower(api: SyncApi, hooks: SyncHooks) {
  /* The follows run one after another, so a press is never lost to a check that began before it. */
  let last: Promise<void> = Promise.resolve();
  let following = 0;
  /* The finishing time the screens were read after. Undefined until the first status. */
  let seen: string | null | undefined;
  /* The server did not answer when the app was opened, so the screens may have nothing to show. */
  let missed = false;

  async function follow(started: boolean): Promise<void> {
    let running = started;
    for (;;) {
      let status: Status;
      try {
        status = await api.readStatus();
      } catch {
        /* With a sync under way the server is only away for a moment: ask until it is back. */
        if (!running) {
          missed = true;
          return;
        }
        await hooks.pause();
        continue;
      }
      hooks.onStatus(status);
      if (status.syncing) {
        running = true;
        await hooks.pause();
        continue;
      }
      const finished = status.lastSync?.finished_at ?? null;
      const news = running || missed || (seen !== undefined && finished !== seen);
      seen = finished;
      missed = false;
      if (news) hooks.onNewData();
      return;
    }
  }

  function next(step: () => Promise<void>): Promise<void> {
    following += 1;
    last = last.then(step).finally(() => (following -= 1));
    return last;
  }

  return {
    /** The app was opened or came back to the front. Never rejects: nobody asked for this. */
    async open(): Promise<void> {
      if (following > 0) return;
      await next(async () => follow(await api.requestAuto().catch(() => false)));
    },
    /** The button was pressed. Rejects only when the sync could not be started. */
    async press(): Promise<void> {
      await api.requestSync();
      await next(() => follow(true));
    },
  };
}
