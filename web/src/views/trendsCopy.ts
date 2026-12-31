import type { Async } from '../api';

type Rows = Async<{ rows: unknown[] }>;

/** The words for an empty list, once it has been read: one that has not may hold years of rides. */
export function emptyText(answer: Rows, text: string): string | null {
  return answer.state === 'ready' && answer.data.rows.length === 0 ? text : null;
}

export function trendsSubtitle(load: Rows, phrase: string): string {
  if (load.state === 'error') return 'Your figures could not be loaded.';
  return emptyText(load, 'No days in this range yet.') ?? `Training load over ${phrase}.`;
}
