/**
 * Form and fitness carried forward to a date, under a load the rider chooses.
 *
 * This is the same arithmetic as the stored series, run past today: the same
 * 7-day and 42-day averages, fed with an assumed load instead of a recorded one. The
 * assumption is a share of the rider's own usual load, in two phases, so every figure here
 * reads "if you rode this much". Nothing is a forecast of what will happen and nothing is a
 * recommendation: no scenario is better than another, and no target form is implied.
 *
 * A saved plan is also held against what was ridden since it began.
 *
 * The projection is never stored, and the stored series is never changed by it. The only
 * thing stored is the plan the rider typed, with the share of every day since it began, in the
 * `plan` table, read and written by the thin database half at the bottom of this file.
 */

import type Database from 'better-sqlite3';
import { db } from '../db/index.js';
import { measuredForms, placeForm, type FormBand } from './form.js';
import {
  addDays,
  computeLoadSeries,
  dailyInputs,
  FITNESS_TIME_CONSTANT_DAYS,
  FORMULA_VERSION,
  lastSyncedOn,
  today as todayLocal,
  type DayInput,
} from './load.js';

/** The shares of the usual load a scenario can assume. */
export const PERCENT_STEPS = [0, 25, 50, 75, 100, 125, 150] as const;
/** The usual load is the average over this many complete days ending yesterday. */
export const USUAL_WINDOW_DAYS = 28;
export const HISTORY_SHOWN_DAYS = 42;
export const MAX_HORIZON_DAYS = 180;
/** With nothing chosen, the default scenario rests from today for this long. */
export const DEFAULT_REST_DAYS = 28;
export const NAME_MAX_LENGTH = 60;

export interface Scenario {
  eventDate: string;
  /** The first day the `afterPct` share applies. Days before it use `beforePct`. */
  switchDate: string;
  beforePct: number;
  afterPct: number;
}

export interface Usual {
  perDay: number;
  perWeek: number;
  rides: number;
  /** Rides in the window with no usable load, not even an estimated one. */
  unmeasured: number;
  from: string;
  to: string;
}

export interface ProjectedDay {
  date: string;
  fitness: number;
  fatigue: number;
  form: number;
  /** True for a day whose load is assumed rather than recorded. */
  projected: boolean;
  estimated: boolean;
}

export interface Projection {
  /** The state carried into today: fitness and fatigue as of yesterday. */
  start: { date: string; fitness: number; fatigue: number; form: number };
  usual: Usual;
  /** HISTORY_SHOWN_DAYS before today, then today up to the event date. */
  series: ProjectedDay[];
  event: {
    date: string;
    form: number;
    fitness: number;
    fitnessChange: number;
    percentile: number;
    band: FormBand;
    rank: number;
    measuredDays: number;
  };
  turnsPositive: string | null;
  peak: { date: string; form: number; fitness: number };
  switchDay: { date: string; form: number; fitness: number };
  /**
   * The first day whose 42-day window is clear of rides Garmin did not measure: the projection
   * is less sure until then. It may fall after the event. Null when no projected day is
   * less sure.
   */
  lessSureUntil: string | null;
}

function round(value: number): number {
  /* `+ 0` turns a rounded -0 into 0. */
  return Math.round(value * 100) / 100 + 0;
}

/** The average load over the complete days before today, as far back as the history goes. */
export function usualLoad(
  perDay: ReadonlyMap<string, DayInput>,
  from: string,
  today: string,
): Usual {
  const windowFrom = from > addDays(today, -USUAL_WINDOW_DAYS) ? from : addDays(today, -USUAL_WINDOW_DAYS);
  const to = addDays(today, -1);
  if (windowFrom > to) throw new Error(`No complete day before ${today} to take a usual load from.`);

  let load = 0;
  let rides = 0;
  let unmeasured = 0;
  let days = 0;
  for (let date = windowFrom; date <= to; date = addDays(date, 1)) {
    const entry = perDay.get(date);
    load += entry?.load ?? 0;
    rides += entry?.rides ?? 0;
    unmeasured += entry?.unmeasured ?? 0;
    days++;
  }

  const average = load / days;
  return {
    perDay: round(average),
    perWeek: round(average * 7),
    rides,
    unmeasured,
    from: windowFrom,
    to,
  };
}

/** The load assumed for one day: the before share ahead of the switch date, the after share from it. */
export function scenarioLoad(scenario: Scenario, usualPerDay: number, date: string): number {
  const pct = date < scenario.switchDate ? scenario.beforePct : scenario.afterPct;
  return (pct / 100) * usualPerDay;
}

/** One stretch of a plan: this share of the usual load from this day on. */
export interface Phase {
  from: string;
  pct: number;
}

/** The shares a scenario gives the days from `from` up to its event. A stretch with no day is left out. */
export function phasesOf(scenario: Scenario, from: string): Phase[] {
  const { eventDate, switchDate, beforePct, afterPct } = scenario;
  const phases: Phase[] = [];
  if (from < switchDate) phases.push({ from, pct: beforePct });
  const second = from < switchDate ? switchDate : from;
  if (second < eventDate) phases.push({ from: second, pct: afterPct });
  return joined(phases);
}

/** The same shares by date, with neighbours of one share made into one. */
function joined(phases: Phase[]): Phase[] {
  return phases.filter((phase, i) => phase.pct !== phases[i - 1]?.pct);
}

/**
 * The usual load a plan is made of: the weeks before the day it began, so that a plan does not
 * shrink when less of it is ridden. The weeks before today, when there were none to go by then.
 */
export function planUsual(
  perDay: ReadonlyMap<string, DayInput>,
  from: string,
  today: string,
  phases: readonly Phase[],
): Usual {
  const begun = phases[0]?.from;
  const atStart = begun !== undefined && from < begun ? usualLoad(perDay, from, begun) : null;
  return atStart !== null && atStart.perDay > 0 ? atStart : usualLoad(perDay, from, today);
}

/** The share a plan gives a day; nothing for a day before it began. */
function shareOn(phases: readonly Phase[], date: string): number {
  return phases.findLast((phase) => phase.from <= date)?.pct ?? 0;
}

/** Rest from today, for the length of the default window. */
export function defaultScenario(today: string): Scenario {
  return {
    eventDate: addDays(today, DEFAULT_REST_DAYS),
    switchDate: today,
    beforePct: 0,
    afterPct: 0,
  };
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function isStep(pct: number): boolean {
  return (PERCENT_STEPS as readonly number[]).includes(pct);
}

/**
 * The scenario as it reads today. A switch that has gone by is today: every day left already
 * takes the after share, so the projection is the same and the scenario is one that can be saved.
 */
export function switchedByToday<T extends Scenario>(scenario: T, today: string): T {
  const gone = isCalendarDate(scenario.switchDate) && scenario.switchDate < today;
  return gone ? { ...scenario, switchDate: today } : scenario;
}

/** One sentence naming the first thing wrong, or null. `name` is checked when given. */
export function scenarioError(
  scenario: Scenario,
  today: string,
  name?: string | null,
): string | null {
  const { eventDate, switchDate, beforePct, afterPct } = scenario;

  if (!isCalendarDate(eventDate)) return 'The event date must be a date, as YYYY-MM-DD.';
  if (!isCalendarDate(switchDate)) return 'The switch date must be a date, as YYYY-MM-DD.';
  if (eventDate <= today) return 'The event date must be after today.';
  if (eventDate > addDays(today, MAX_HORIZON_DAYS)) {
    return `The event date must be within ${MAX_HORIZON_DAYS} days of today.`;
  }
  if (switchDate < today) return 'The switch date must not be before today.';
  if (switchDate > eventDate) return 'The switch date must not be after the event date.';
  if (!isStep(beforePct)) {
    return `The share before the switch must be one of ${PERCENT_STEPS.join(', ')} percent.`;
  }
  if (!isStep(afterPct)) {
    return `The share after the switch must be one of ${PERCENT_STEPS.join(', ')} percent.`;
  }
  if (name != null && name.length > NAME_MAX_LENGTH) {
    return `The name must be at most ${NAME_MAX_LENGTH} characters.`;
  }
  return null;
}

/** A day with an assumed load and no ride of its own. */
function assumed(load: number): DayInput {
  return { load, rides: 0, unmeasured: 0, estimated: 0 };
}

/** The recorded days, with the scenario's load on every day from today to the event that has none. */
function carriedForward(
  perDay: ReadonlyMap<string, DayInput>,
  today: string,
  scenario: Scenario,
  usualPerDay: number,
): Map<string, DayInput> {
  const fed = new Map(perDay);
  for (let date = today; date < scenario.eventDate; date = addDays(date, 1)) {
    if (!fed.has(date)) fed.set(date, assumed(scenarioLoad(scenario, usualPerDay, date)));
  }
  return fed;
}

/**
 * Carry the series forward from today to the event date under the scenario.
 *
 * A day that already has an entry keeps it, so a ride synced today counts as ridden and
 * only the days with nothing recorded take the assumed load. The event day itself is fed
 * nothing: its form is the state going into it, as on every other day.
 *
 * `usual` is what the shares are of: the weeks before today, or for a saved plan `planUsual`.
 *
 * `from` must be before `today`, so that at least one complete day exists.
 */
export function project(
  perDay: ReadonlyMap<string, DayInput>,
  from: string,
  today: string,
  scenario: Scenario,
  sortedForms: readonly number[],
  usual: Usual = usualLoad(perDay, from, today),
): Projection {
  if (from >= today) throw new Error(`The history must start before ${today} to project from it.`);

  const { eventDate, switchDate } = scenario;
  const rows = computeLoadSeries(carriedForward(perDay, today, scenario, usual.perDay), from, eventDate);
  const byDate = new Map(rows.map((row) => [row.date, row]));
  const row = (date: string) => {
    const found = byDate.get(date);
    if (!found) throw new Error(`No series row for ${date}.`);
    return found;
  };

  const todayRow = row(today);
  const eve = row(addDays(today, -1));
  const start = { date: eve.date, fitness: eve.fitness, fatigue: eve.fatigue, form: todayRow.form };

  const shownFrom = addDays(today, -HISTORY_SHOWN_DAYS) > from ? addDays(today, -HISTORY_SHOWN_DAYS) : from;
  /* The event day's own load is not part of the projection, so its point carries the
     state going into it, as its form does. */
  const eventEve = row(addDays(eventDate, -1));
  const series: ProjectedDay[] = rows
    .filter((r) => r.date >= shownFrom)
    .map((r) => ({
      date: r.date,
      fitness: r.date === eventDate ? eventEve.fitness : r.fitness,
      fatigue: r.date === eventDate ? eventEve.fatigue : r.fatigue,
      form: r.form,
      projected: r.date >= today && !perDay.has(r.date),
      estimated: r.isEstimated,
    }));

  const eventRow = row(eventDate);
  const placed = placeForm(sortedForms, eventRow.form);

  let turnsPositive: string | null = null;
  if (start.form < 0) {
    for (let date = today; date <= eventDate; date = addDays(date, 1)) {
      if (row(date).form >= 0) {
        turnsPositive = date;
        break;
      }
    }
  }

  let peakRow = todayRow;
  for (let date = today; date <= eventDate; date = addDays(date, 1)) {
    if (row(date).form > peakRow.form) peakRow = row(date);
  }

  /* The same boundary as `isEstimated` in computeLoadSeries: a day is less sure while the
     window ending on it holds a ride that was estimated or not measured. */
  let lastUnsure: string | null = null;
  for (const [date, day] of perDay) {
    if (day.unmeasured + day.estimated > 0 && (lastUnsure == null || date > lastUnsure)) lastUnsure = date;
  }
  const clearFrom = lastUnsure == null ? null : addDays(lastUnsure, FITNESS_TIME_CONSTANT_DAYS);
  const lessSureUntil = clearFrom != null && clearFrom > today ? clearFrom : null;

  const onTheEve = (date: string) => {
    const day = row(date);
    return { date, form: round(day.form), fitness: row(addDays(date, -1)).fitness };
  };

  return {
    start: {
      date: start.date,
      fitness: round(start.fitness),
      fatigue: round(start.fatigue),
      form: round(start.form),
    },
    usual,
    series,
    event: {
      date: eventDate,
      form: round(eventRow.form),
      fitness: round(eventEve.fitness),
      fitnessChange: round(eventEve.fitness - start.fitness),
      percentile: placed.percentile,
      band: placed.band,
      rank: placed.rank,
      measuredDays: sortedForms.length,
    },
    turnsPositive,
    peak: onTheEve(peakRow.date),
    switchDay: onTheEve(switchDate),
    lessSureUntil,
  };
}

/** What the rider saved: a scenario and an optional name. */
export interface SavedPlan extends Scenario {
  name: string | null;
}

/** The plan as it is kept: what was typed, and the share of every day since it began. */
export interface StoredPlan extends SavedPlan {
  /** In order. The first one starts on the day the plan began. Empty when it has no day to plan. */
  phases: Phase[];
}

/** One figure as the plan has it, and as it is. */
export interface AgainstPlan {
  planned: number;
  actual: number;
}

/** The saved plan beside what was ridden, both counted from the day it began to the same day. */
export interface PlanProgress {
  from: string;
  /**
   * The last day counted: yesterday, or today once it has a ride; the last day synced when that is
   * earlier; the eve of an event that has come.
   */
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
  /** Rides in the span with no usable load, which `load.actual` cannot hold. */
  unmeasured: number;
  /** Load added up by the end of each day, from the eve of `from` at zero to the event day. */
  days: { date: string; planned: number; actual: number | null }[];
}

/**
 * How the plan and the riding compare so far. Null until there is a day to count, and when the
 * history does not reach back past the start of the plan, as there is then no usual load to plan from.
 */
export function planProgress(
  perDay: ReadonlyMap<string, DayInput>,
  from: string,
  today: string,
  plan: StoredPlan,
  syncedOn: string | null = null,
): PlanProgress | null {
  const { phases, eventDate } = plan;
  const start = phases[0]?.from;
  const eve = addDays(eventDate, -1);
  /* The days after the last sync are unknown, not rested, unless a ride says otherwise. */
  const lastRide = [...perDay.keys()].reduce((a, b) => (b > a ? b : a), from);
  const lastKnown = syncedOn === null || syncedOn > lastRide ? (syncedOn ?? today) : lastRide;
  const day = lastKnown < today ? lastKnown : today;
  const lastDone = perDay.has(day) ? day : addDays(day, -1);
  const to = lastDone < eve ? lastDone : eve;
  if (start === undefined || from >= start || to < start) return null;

  const usualPerDay = planUsual(perDay, from, today, phases).perDay;
  const asPlanned = new Map([...perDay].filter(([date]) => date < start));
  const days: PlanProgress['days'] = [{ date: addDays(start, -1), planned: 0, actual: 0 }];
  const load = { planned: 0, actual: 0 };
  let planned = 0;
  let actual = 0;
  let unmeasured = 0;
  for (let date = start; date <= eventDate; date = addDays(date, 1)) {
    /* The event day is fed nothing, as in the projection. */
    if (date < eventDate) {
      const points = (shareOn(phases, date) / 100) * usualPerDay;
      asPlanned.set(date, assumed(points));
      planned += points;
    }
    const counted = date <= to;
    if (counted) {
      actual += perDay.get(date)?.load ?? 0;
      unmeasured += perDay.get(date)?.unmeasured ?? 0;
      load.planned = round(planned);
      load.actual = round(actual);
    }
    days.push({ date, planned: round(planned), actual: counted ? round(actual) : null });
  }

  const planRows = computeLoadSeries(asPlanned, from, eventDate);
  const rows = computeLoadSeries(carriedForward(perDay, today, plan, usualPerDay), from, eventDate);
  const on = (date: string, field: 'fitness' | 'form'): AgainstPlan => ({
    planned: planRows.find((row) => row.date === date)![field],
    actual: rows.find((row) => row.date === date)![field],
  });

  return {
    from: start,
    to,
    eventDate,
    finished: eventDate <= today,
    load,
    fitness: on(to, 'fitness'),
    form: on(eventDate, 'form'),
    unmeasured,
    days,
  };
}

export interface PlanningReport extends Projection {
  /** The saved plan, whether or not it is the one projected. */
  plan: StoredPlan | null;
  scenario: Scenario & { source: 'saved' | 'query' | 'default' };
  /** The saved plan beside what was ridden since it began. Null with nothing to compare. */
  progress: PlanProgress | null;
  /** The saved event date when that date has already gone by, otherwise null. */
  past: string | null;
  formula: string;
}

export function readPlan(database: Database.Database = db()): StoredPlan | null {
  const row = database
    .prepare(
      `SELECT name, event_date, switch_date, before_pct, after_pct, phases_json, updated_at
         FROM plan WHERE id = 1`,
    )
    .get() as
    | {
        name: string | null;
        event_date: string;
        switch_date: string;
        before_pct: number;
        after_pct: number;
        phases_json: string | null;
        updated_at: string;
      }
    | undefined;
  if (!row) return null;
  const plan = {
    name: row.name,
    eventDate: row.event_date,
    switchDate: row.switch_date,
    beforePct: row.before_pct,
    afterPct: row.after_pct,
  };
  /* A plan saved before the phases were kept has not changed since the day it was last saved. */
  const phases = row.phases_json
    ? (JSON.parse(row.phases_json) as Phase[])
    : phasesOf(plan, todayLocal(new Date(row.updated_at)));
  return { ...plan, phases };
}

/**
 * Replace the one plan. What is typed speaks only of the days from `today` on, so the days gone
 * by keep the share they had, and the day the plan began, until its event has been. Today is one of
 * those once it has a ride, as in the projection.
 */
export function savePlan(
  plan: SavedPlan,
  database: Database.Database = db(),
  today: string = todayLocal(),
): void {
  const ridden = database.prepare(`SELECT 1 FROM activity WHERE local_date = ? LIMIT 1`).get(today);
  const ahead = ridden === undefined ? today : addDays(today, 1);
  const stored = readPlan(database);
  const gone =
    stored && stored.eventDate > today ? stored.phases.filter((phase) => phase.from < ahead) : [];
  const phases = joined([...gone, ...phasesOf(plan, ahead)]);

  database
    .prepare(
      `INSERT INTO plan (id, name, event_date, switch_date, before_pct, after_pct, phases_json, updated_at)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name, event_date = excluded.event_date,
         switch_date = excluded.switch_date, before_pct = excluded.before_pct,
         after_pct = excluded.after_pct, phases_json = excluded.phases_json,
         updated_at = excluded.updated_at`,
    )
    .run(
      plan.name,
      plan.eventDate,
      plan.switchDate,
      plan.beforePct,
      plan.afterPct,
      JSON.stringify(phases),
      new Date().toISOString(),
    );
}

export function clearPlan(database: Database.Database = db()): void {
  database.prepare(`DELETE FROM plan WHERE id = 1`).run();
}

/**
 * The projection for a query scenario, else the saved plan if its event is still ahead,
 * else the default. A saved switch date that has gone by is projected, and reported, as
 * today. Null when there is no history, or no complete day to project from.
 * The query is not validated here; the route does that.
 */
export function planningReport(
  query: Scenario | null,
  database: Database.Database = db(),
  today: string = todayLocal(),
): PlanningReport | null {
  const inputs = dailyInputs(database);
  if (!inputs || inputs.from >= today) return null;

  const plan = readPlan(database);
  let usual = usualLoad(inputs.perDay, inputs.from, today);
  let scenario: Scenario;
  let source: 'saved' | 'query' | 'default';
  if (query) {
    scenario = query;
    source = 'query';
  } else if (plan && plan.eventDate > today) {
    /* Only what is projected moves on with the day. The stored row keeps its date. */
    const { eventDate, switchDate, beforePct, afterPct } = plan;
    scenario = switchedByToday({ eventDate, switchDate, beforePct, afterPct }, today);
    source = 'saved';
    usual = planUsual(inputs.perDay, inputs.from, today, plan.phases);
  } else {
    scenario = defaultScenario(today);
    source = 'default';
  }

  const projection = project(
    inputs.perDay,
    inputs.from,
    today,
    scenario,
    measuredForms(database),
    usual,
  );
  return {
    ...projection,
    plan,
    progress:
      plan && planProgress(inputs.perDay, inputs.from, today, plan, lastSyncedOn(database)),
    scenario: { ...scenario, source },
    past: plan && plan.eventDate < today ? plan.eventDate : null,
    formula: FORMULA_VERSION,
  };
}
