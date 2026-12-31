/**
 * How far a sync has come: the list of activities, then the details of each ride, then the power
 * files. The total is null while nobody knows it: Garmin gives its list page by page.
 */
export interface SyncStep {
  step: 'list' | 'rides' | 'files';
  done: number;
  total: number | null;
}

export type StepListener = (step: SyncStep) => void;
