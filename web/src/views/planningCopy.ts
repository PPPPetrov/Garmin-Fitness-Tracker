import type { PlanningReport, PlanProgress, PlanScenario } from '../api';
import { num, shortDate, signed } from '../format';

/** What a share of the usual load is called: 0 is rest, 100 is the usual, the rest a percentage. */
export function phaseText(pct: number): string {
  if (pct === 0) return 'rest';
  if (pct === 50) return 'ride half your usual';
  if (pct === 100) return 'ride your usual';
  return `ride ${pct}% of your usual`;
}

/** The day before an ISO date, in UTC so a daylight-saving change cannot move it. */
function dayBefore(iso: string): string {
  const date = new Date(iso + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

/**
 * The scenario as the start of a sentence. Only the phases that hold a day are named, and a
 * share that does not change is said once:
 * - the same share before and after: that share from today;
 * - the switch today, so there is no before phase: the after phase from today;
 * - the switch on the event day, so there is no after phase: the before phase until the eve;
 * - the usual load before the switch: the after phase from the switch;
 * - otherwise both phases, the first ending the day before the switch.
 */
export function scenarioClause(s: PlanScenario, today: string): string {
  if (s.beforePct === s.afterPct || s.switchDate === today) {
    return `If you ${phaseText(s.afterPct)} from today`;
  }
  if (s.switchDate === s.eventDate) {
    return `If you ${phaseText(s.beforePct)} until ${shortDate(dayBefore(s.eventDate))}`;
  }
  if (s.beforePct === 100) return `If you ${phaseText(s.afterPct)} from ${shortDate(s.switchDate)}`;
  return `If you ${phaseText(s.beforePct)} until ${shortDate(dayBefore(s.switchDate))}, then ${phaseText(s.afterPct)}`;
}

/** The share the scenario ends on: the after share, or the before share when the after phase is empty. */
function finalPct(s: PlanScenario): number {
  return s.switchDate === s.eventDate ? s.beforePct : s.afterPct;
}

/** Where the event's form sits in the rider's own history. */
export function formCaption(e: PlanningReport['event']): string {
  if (e.percentile == null) return 'too few weeks to compare';
  if (e.form >= 0) return `fresher than ${e.percentile}% of days`;
  const share = Math.floor((100 * (e.rank - 1)) / e.measuredDays);
  return `more tired than ${share}% of days`;
}

/**
 * The projection in one sentence, for a rider who cannot see the chart. A scenario that ends in
 * rest reports its peak, any other the event day. It ends on the before share when the switch is
 * the event day, so the after share is then not what decides.
 */
export function planningFinding(r: PlanningReport, today: string): string {
  const clause = scenarioClause(r.scenario, today);

  if (finalPct(r.scenario) === 0) {
    return (
      `${clause}, form peaks at ${signed(r.peak.form, 1)} on ${shortDate(r.peak.date)}, ` +
      `and fitness falls to ${num(r.peak.fitness, 1)} by then.`
    );
  }

  const e = r.event;
  const standing = e.percentile == null ? '' : `${formCaption(e)}, `;
  const change = Number(e.fitnessChange.toFixed(1));
  const against =
    change < 0
      ? `${num(Math.abs(change), 1)} under yesterday`
      : change > 0
        ? `${num(change, 1)} above yesterday`
        : 'level with yesterday';
  return (
    `${clause}, form on ${shortDate(e.date)} is ${signed(e.form, 1)}, ` +
    `${standing}with fitness ${num(e.fitness, 1)}, ${against}.`
  );
}

export interface WayRow {
  name: string;
  /** Null for a day that does not come before the event. */
  date: string | null;
  form: number | null;
  fitness: number | null;
}

/**
 * The days worth a look between now and the event, in their order, each with what is carried
 * into it. Zero is left out when form already stands above it.
 */
export function wayRows(r: PlanningReport, today: string): WayRow[] {
  const { start, switchDay, turnsPositive, peak, event, scenario, series } = r;
  const rows: WayRow[] = [
    { name: 'This morning', date: today, form: start.form, fitness: start.fitness },
  ];
  if (scenario.switchDate !== today && scenario.switchDate !== scenario.eventDate) {
    rows.push({ name: 'The switch', ...switchDay });
  }
  if (turnsPositive != null) {
    /* A day holds the form it begins with and the fitness it ends with, so the fitness carried
       into it is the one of the day before. */
    const i = series.findIndex((day) => day.date === turnsPositive);
    rows.push({
      name: 'Form above zero',
      date: turnsPositive,
      form: series[i]?.form ?? null,
      fitness: series[i - 1]?.fitness ?? null,
    });
  }
  /* A peak on the day itself is the row of the day. */
  if (peak.date !== event.date) rows.push({ name: 'Peak form', ...peak });
  rows.sort((a, b) => a.date!.localeCompare(b.date!));
  if (turnsPositive == null && start.form < 0) {
    rows.push({ name: 'Form above zero', date: null, form: null, fitness: null });
  }
  rows.push({ name: 'The day', date: event.date, form: event.form, fitness: event.fitness });
  return rows;
}

/** Where the comparison starts while the plan runs, and where it ended once it is over. */
export function progressSpan(p: PlanProgress): string {
  return p.finished ? `until ${shortDate(p.eventDate)}` : `since ${shortDate(p.from)}`;
}

/** The longest name that fits over the chart on a phone. */
const LABEL_MAX = 24;

/**
 * What the event is marked with. A finished plan stands beside the scenario of another one, so it
 * goes by its name; while it runs, the name is on the cards above.
 */
export function eventLabel(p: PlanProgress, name: string | null): string {
  if (!p.finished || name === null) return 'event';
  return name.length <= LABEL_MAX ? name : `${name.slice(0, LABEL_MAX - 1).trimEnd()}…`;
}

/**
 * The plan against what was ridden, one figure a row. More than planned is neither better nor
 * worse, so no row judges the difference.
 */
export function progressRows(p: PlanProgress): { name: string; sub: string; figure: string }[] {
  const planned = p.finished ? 'planned' : 'planned by now';
  const rows = [
    { name: 'Load ridden', sub: `${num(p.load.planned)} ${planned}`, figure: num(p.load.actual) },
    { name: 'Fitness', sub: `${num(p.fitness.planned, 1)} ${planned}`, figure: num(p.fitness.actual, 1) },
    { name: 'Form on the day', sub: `${signed(p.form.planned, 1)} as planned`, figure: signed(p.form.actual, 1) },
  ];
  if (p.unmeasured > 0) {
    const sub = p.unmeasured === 1 ? 'A ride with no load' : 'Rides with no load';
    rows.push({ name: 'Not counted', sub, figure: num(p.unmeasured) });
  }
  return rows;
}

/** A share of the usual load as points a week, for the pickers: "50% = 229 a week". */
export function pointsText(pct: number, perWeek: number): string {
  return `${pct}% = ${num((pct / 100) * perWeek, 0)} a week`;
}
