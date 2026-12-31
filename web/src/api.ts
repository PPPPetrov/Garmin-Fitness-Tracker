import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { SyncApi } from './syncFollower';

export interface LoadDay {
  local_date: string;
  load_points: number;
  ride_count: number;
  fitness: number;
  fatigue: number;
  form: number;
  is_warmup: number;
  /** Rides with no usable load: nothing from Garmin, and no power to estimate one from. */
  unmeasured_rides: number;
  estimated_rides: number;
  /** The 42 days ending here hold a ride of either kind. */
  is_estimated: number;
}

/** Where today's form sits against the rider's own measured history. */
export type FormBand = 'buried' | 'tired' | 'typical' | 'fresh' | 'freshest';

export interface FormPosition {
  date: string;
  form: number;
  fitness: number;
  percentile: number;
  rank: number;
  measuredDays: number;
  band: FormBand;
  streak: number;
  change: { days: number; form: number; fitness: number };
  lastInBand: string | null;
  confidence: { estimated: number; days: number };
}

export interface FormReading {
  position: FormPosition | null;
  windows: { change: number; confidence: number };
}

/** A week by its Monday. */
export interface Week {
  week_start: string;
  rides: number;
  hours: number;
  km: number;
  elevation_m: number;
  load_points: number;
}

/** Seconds in each zone over a span: five zones by heart rate, seven by power. */
export interface ZoneTotals {
  from: string;
  to: string;
  seconds: number[];
  zoneSeconds: number;
  rides: number;
  ridesTotal: number;
  coverage: number | null;
}

/** A span with the one of equal length before it. */
export interface ZoneReading {
  period: ZoneTotals;
  previous: ZoneTotals;
}

export type ZoneKind = 'heartRate' | 'power';

export type ZonesData = Record<ZoneKind, ZoneReading>;

export interface Activity {
  activity_id: number;
  activity_name: string | null;
  activity_type: string;
  local_date: string;
  start_time_local: string;
  distance_m: number | null;
  duration_s: number | null;
  moving_duration_s: number | null;
  elevation_gain_m: number | null;
  avg_power: number | null;
  normalized_power: number | null;
  max_power_20min: number | null;
  ftp_at_ride: number | null;
  intensity_factor: number | null;
  training_stress_score: number | null;
  activity_training_load: number | null;
  /** The load worked out from power, on a ride where Garmin's own cannot be trusted. */
  estimated_load: number | null;
  training_effect: number | null;
  avg_hr: number | null;
  max_hr: number | null;
  avg_cadence: number | null;
  location_name: string | null;
}

/** A ride with the columns only its own screen shows. */
export interface RideRecord extends Activity {
  calories: number | null;
}

/** The middle one of the rides a ride is held against, and the span they cover. */
export interface Usual {
  median: number;
  low: number;
  high: number;
}

export interface Measure {
  value: number | null;
  /** Null with too few earlier rides that have the figure. */
  usual: Usual | null;
}

/** The screen for one ride. Mirrors `RideDetail` in src/calc/ride.ts. */
export interface RideDetail {
  activity: RideRecord;
  /** Rides of its type in the year before it. */
  compared: number;
  measures: Record<'time' | 'distance' | 'climb' | 'load', Measure>;
  /** Null for a kind that recorded no time. */
  zones: Record<ZoneKind, Pick<ZoneTotals, 'seconds' | 'zoneSeconds'> | null>;
  powerCurve: { duration_s: number; watts: number; year_best: number | null }[];
  /** The whole day the ride was on, or null while the curve still settles. */
  day: {
    rides: number;
    before: { fitness: number; fatigue: number };
    after: { fitness: number; fatigue: number };
  } | null;
  fit: { status: string } | null;
}

export interface Status {
  coverage: { start: string | null; end: string | null; total: number };
  fieldCoverage: {
    total: number;
    withLoad: number;
    withTss: number;
    estimatedLoad: number;
    unmeasuredLoad: number;
  };
  /** Activities of other sports: stored, and in none of the figures. */
  otherSports: number;
  lastSync: { finished_at: string | null; status: string } | null;
  /** The local day of the last sync that finished. Days after it are unknown, not rested. */
  syncedOn: string | null;
  syncing: boolean;
  /** How far the running sync has come. Null between syncs, and until it has something to count. */
  progress: SyncProgress | null;
  /** The Garmin key: never the key itself, only whether there is one that works. */
  key: 'missing' | 'refused' | 'ok';
  timeZone: string;
}

/** Mirrors `SyncProgress` in src/sync/runner.ts. */
export interface SyncProgress {
  step: 'list' | 'rides' | 'files';
  done: number;
  total: number | null;
  /** What is left of a break Garmin asked for. */
  waitSeconds: number | null;
}

/** What Garmin said of a pasted key. Mirrors `ConnectResult` in src/garmin/auth.ts. */
export type ConnectResult =
  | { result: 'accepted' }
  | { result: 'refused' }
  | { result: 'no-answer'; status: number | null };

export interface RideType {
  activity_type: string;
  n: number;
  powered: number;
  estimated: number;
  unmeasured: number;
}

export interface PowerPoint {
  duration_s: number;
  watts: number;
  activity_id: number;
  local_date: string;
}

export interface PowerCurve {
  rows: PowerPoint[];
  /** Rides in range whose file disagreed with Garmin's own figures, so left out of `rows`. */
  heldBack: number;
}

/** One calendar year, counted only as far into it as today is. */
export interface Season {
  year: number;
  rides: number;
  hours: number;
  km: number;
  elevation_m: number;
  load_points: number;
}

export type SeasonTotals = Omit<Season, 'load_points'>;

/** The best ride of a season at one thing. `value` is in metres or seconds, as it is stored. */
export interface RideBest {
  activity_id: number;
  activity_name: string | null;
  activity_type: string;
  local_date: string;
  value: number;
}

export interface SeasonRecords {
  /** Null for the records among every ride. */
  type: string | null;
  distance: RideBest | null;
  time: RideBest | null;
  climb: RideBest | null;
  week: { week_start: string; rides: number; hours: number } | null;
}

export interface Eddington {
  number: number;
  was: number | null;
  next: { km: number; days: number } | null;
}

/** One season in full, or the whole history when `season` is null. */
export interface SeasonReview {
  season: number | null;
  /** The day a season in progress is read to; null for a finished one. */
  through: string | null;
  since: string;
  /** Every season with a ride, whole, newest first. */
  seasons: SeasonTotals[];
  totals: Omit<SeasonTotals, 'year'>;
  before: SeasonTotals | null;
  months: { hours: number; before: number | null }[] | null;
  records: SeasonRecords[];
  eddington: Eddington;
}

/** A 400 or a 404 carries the server's one sentence about the request; anything else, its status. */
async function get<T>(path: string): Promise<T> {
  const response = await fetch(path);
  if (response.status === 400 || response.status === 404) throw await failure(response);
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  return (await response.json()) as T;
}

export type Async<T> =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; data: T };

/** Rises when a sync may have brought new rides. Every screen then reads again. */
export const DataVersion = createContext(0);

/**
 * Reads a path when the screen opens and when `deps` change, showing the loading state, and again
 * when the data version rises. That second kind is nobody's request, so what is on screen stays
 * until the new figures are here, and stays if they cannot be read.
 */
export function useApi<T>(path: string, deps: unknown[] = []): Async<T> {
  const [result, setResult] = useState<Async<T>>({ state: 'loading' });
  const version = useContext(DataVersion);
  const readAt = useRef(version);

  useEffect(() => {
    let cancelled = false;
    const refresh = readAt.current !== version;
    readAt.current = version;
    if (!refresh) setResult({ state: 'loading' });
    get<T>(path)
      .then((data) => {
        if (!cancelled) setResult({ state: 'ready', data });
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          const message = error instanceof Error ? error.message : String(error);
          setResult((shown) => (shown.state === 'ready' ? shown : { state: 'error', message }));
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version]);

  return result;
}

/** The server's side of syncing, as the follower in syncFollower.ts uses it. */
export const syncApi: SyncApi = {
  async requestAuto() {
    const response = await fetch('/api/sync/auto', { method: 'POST' });
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
    return ((await response.json()) as { started: boolean }).started;
  },
  async requestSync() {
    /* 409 is a sync already running, which is the one to follow. */
    const response = await fetch('/api/sync', { method: 'POST' }).catch(() => null);
    if (!response?.ok && response?.status !== 409) throw new Error('Sync could not be started.');
  },
  readStatus: () => get<Status>('/api/status'),
};

/** Try a pasted key. In the body, never in the address, which browsers and servers write down. */
export async function connectKey(key: string): Promise<ConnectResult> {
  const response = await fetch('/api/key', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key }),
  });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  return (await response.json()) as ConnectResult;
}

/** The Performance screen's figures. Mirrors `PerformanceReport` in src/calc/performance.ts. */
export interface EfficiencyMonth {
  month: string;
  median: number | null;
  rides: number;
}

export interface CriticalPowerMonth {
  month: string;
  cp: number | null;
  wPrimeJ: number | null;
  rides: number;
  garminFtp: number | null;
}

export interface Vo2maxMonth {
  month: string;
  median: number | null;
  rides: number;
}

export interface PerformanceReport {
  /** Rides with a power meter, their files read or not. Zero is a rider without one. */
  poweredRides: number;
  efficiency: {
    months: EfficiencyMonth[];
    thisMonth: EfficiencyMonth;
    recent: number | null;
    before: number | null;
    change: number | null;
    recentSpan: [string, string];
    beforeSpan: [string, string];
    /** False when `recent` is older than the last three complete months. */
    current: boolean;
    rides: number;
  };
  criticalPower: {
    months: CriticalPowerMonth[];
    window: { from: string; to: string; bests: { durationS: number; watts: number; date: string }[] };
  };
  ramp: {
    date: string;
    perWeek: number;
    percentile: number;
    percentAbove: number;
    band: 'lowest' | 'low' | 'middle' | 'high' | 'highest';
    lastInBand: string | null;
    estimated: boolean;
  } | null;
  /** From the first month with a median to the last one. Empty when there is none. */
  vo2max: Vo2maxMonth[];
  heldBack: number;
  formula: { efficiency: string; criticalPower: string; ramp: string; vo2max: string };
}

/** The Planning screen figures. Mirrors `PlanningReport` in src/calc/planning.ts. */
export interface PlanScenario {
  eventDate: string;
  /** The first day the `afterPct` share applies. Days before it use `beforePct`. */
  switchDate: string;
  beforePct: number;
  afterPct: number;
}

export interface SavedPlan extends PlanScenario {
  name: string | null;
}

/** The saved plan with the share of every day since it began; the first one starts on that day. */
export interface StoredPlan extends SavedPlan {
  phases: { from: string; pct: number }[];
}

/** One figure as the plan has it, and as it is. */
export interface AgainstPlan {
  planned: number;
  actual: number;
}

/** The saved plan beside what was ridden, both counted from the day it began to the same day. */
export interface PlanProgress {
  from: string;
  to: string;
  eventDate: string;
  /** The event has come, so nothing more is counted. */
  finished: boolean;
  /** Load added up from `from` to `to`. */
  load: AgainstPlan;
  /** On `to`. */
  fitness: AgainstPlan;
  /** On the event day. `actual` is projected until the event has come. */
  form: AgainstPlan;
  /** Rides in the span with no usable load. */
  unmeasured: number;
  /** Load added up by the end of each day, from the eve of `from` at zero to the event day. */
  days: { date: string; planned: number; actual: number | null }[];
}

export interface PlanningDay {
  date: string;
  fitness: number;
  fatigue: number;
  form: number;
  /** True for a day whose load is assumed rather than recorded. */
  projected: boolean;
  estimated: boolean;
}

export interface PlanningReport {
  plan: StoredPlan | null;
  /** Null with nothing to compare: no saved plan, or no day of it to count yet. */
  progress: PlanProgress | null;
  scenario: PlanScenario & { source: 'saved' | 'query' | 'default' };
  /** The saved event date when that date has already gone by, otherwise null. */
  past: string | null;
  start: { date: string; fitness: number; fatigue: number; form: number };
  usual: {
    perDay: number;
    perWeek: number;
    rides: number;
    unmeasured: number;
    from: string;
    to: string;
  };
  series: PlanningDay[];
  event: {
    date: string;
    form: number;
    fitness: number;
    fitnessChange: number;
    /** Null while no day of the history is past the first six weeks. */
    percentile: number | null;
    band: FormBand;
    rank: number;
    measuredDays: number;
  };
  turnsPositive: string | null;
  peak: { date: string; form: number; fitness: number };
  switchDay: { date: string; form: number; fitness: number };
  /** The first day the 42-day window is clear of rides not measured; may be past the event. */
  lessSureUntil: string | null;
  formula: string;
}

/** The path for the saved plan or the default (no scenario), or for one typed but not saved. */
export function planningPath(s: PlanScenario | null): string {
  if (!s) return '/api/planning';
  const query = new URLSearchParams({
    event: s.eventDate,
    switch: s.switchDate,
    before: String(s.beforePct),
    after: String(s.afterPct),
  });
  return `/api/planning?${query.toString()}`;
}

/** The server's one sentence when it sent one, otherwise the status text. */
async function failure(response: Response): Promise<Error> {
  let message: string | undefined;
  try {
    const body = (await response.json()) as { error?: string };
    message = body.error;
  } catch {
    /* No JSON body: fall back to the status text. */
  }
  return new Error(message ?? response.statusText);
}

export async function savePlan(plan: SavedPlan): Promise<PlanningReport> {
  const response = await fetch('/api/planning', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(plan),
  });
  if (!response.ok) throw await failure(response);
  return (await response.json()) as PlanningReport;
}

export async function clearPlan(): Promise<void> {
  const response = await fetch('/api/planning', { method: 'DELETE' });
  if (!response.ok) throw await failure(response);
}
