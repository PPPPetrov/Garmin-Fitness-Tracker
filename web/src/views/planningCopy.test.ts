import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { PlanningReport, PlanProgress } from '../api';
import {
  formCaption,
  planningFinding,
  phaseText,
  eventLabel,
  pointsText,
  progressRows,
  progressSpan,
  scenarioClause,
  wayRows,
} from './planningCopy.js';

const TODAY = '2026-10-25';

function report(over: Partial<PlanningReport>): PlanningReport {
  return {
    past: null,
    scenario: {
      eventDate: '2026-11-29',
      switchDate: '2026-11-19',
      beforePct: 100,
      afterPct: 50,
      source: 'query',
    },
    event: {
      date: '2026-11-29',
      form: 23.28,
      fitness: 62.99,
      fitnessChange: -13.01,
      percentile: 91,
      band: 'freshest',
      rank: 90,
      measuredDays: 1000,
    },
    peak: { date: '2026-11-06', form: 47.66, fitness: 56.92 },
    ...over,
  } as PlanningReport;
}

const rest: PlanningReport['scenario'] = {
  eventDate: '2026-11-22',
  switchDate: TODAY,
  beforePct: 0,
  afterPct: 0,
  source: 'default',
};

describe('phaseText', () => {
  it('names rest, half, the usual, and any other share', () => {
    assert.equal(phaseText(0), 'rest');
    assert.equal(phaseText(50), 'ride half your usual');
    assert.equal(phaseText(100), 'ride your usual');
    assert.equal(phaseText(75), 'ride 75% of your usual');
  });
});

describe('progressRows / progressSpan', () => {
  const progress: PlanProgress = {
    from: '2026-10-05',
    to: '2026-10-24',
    eventDate: '2026-11-15',
    finished: false,
    load: { planned: 800.4, actual: 912.6 },
    fitness: { planned: 40.04, actual: 42.56 },
    form: { planned: 12.31, actual: -3.2 },
    unmeasured: 0,
    days: [],
  };

  it('gives each figure with the planned one under its name', () => {
    assert.deepEqual(progressRows(progress), [
      { name: 'Load ridden', sub: '800 planned by now', figure: '913' },
      { name: 'Fitness', sub: '40.0 planned by now', figure: '42.6' },
      { name: 'Form on the day', sub: '+12.3 as planned', figure: '−3.2' },
    ]);
    assert.equal(progressSpan(progress), 'since 5 Oct');
  });

  it('speaks of a finished plan as done', () => {
    const done = { ...progress, finished: true };
    assert.deepEqual(
      progressRows(done).map((row) => row.sub),
      ['800 planned', '40.0 planned', '+12.3 as planned'],
    );
    assert.equal(progressSpan(done), 'until 15 Nov');
  });

  it('names a finished plan on its marker, cut to fit a phone', () => {
    assert.equal(eventLabel(progress, 'Vitosha'), 'event');
    const done = { ...progress, finished: true };
    assert.equal(eventLabel(done, 'Vitosha'), 'Vitosha');
    assert.equal(eventLabel(done, null), 'event');
    assert.equal(eventLabel(done, 'The long way round the mountain'), 'The long way round the…');
  });

  it('names the rides without a load only when there are any', () => {
    assert.deepEqual(progressRows({ ...progress, unmeasured: 1 }).at(-1), {
      name: 'Not counted',
      sub: 'A ride with no load',
      figure: '1',
    });
    assert.equal(progressRows({ ...progress, unmeasured: 3 }).at(-1)!.sub, 'Rides with no load');
  });
});

describe('pointsText', () => {
  it('rounds the points to a whole number', () => {
    assert.equal(pointsText(50, 458.28), '50% = 229 a week');
  });
});

describe('scenarioClause', () => {
  it('says rest from today when the switch is today', () => {
    assert.equal(scenarioClause(rest, TODAY), 'If you rest from today');
  });

  it('names only the after phase when the before phase is the usual load', () => {
    assert.equal(
      scenarioClause(report({}).scenario, TODAY),
      'If you ride half your usual from 19 Nov',
    );
  });

  it('names both phases otherwise, ending the first the day before the switch', () => {
    const s = { ...rest, switchDate: '2026-11-01', beforePct: 50, afterPct: 0 };
    assert.equal(scenarioClause(s, TODAY), 'If you ride half your usual until 31 Oct, then rest');
  });
});

describe('scenarioClause / one phase', () => {
  it('names only the before phase when the switch is the event day', () => {
    const s = { ...rest, eventDate: '2026-11-29', switchDate: '2026-11-29', beforePct: 50, afterPct: 0 };
    assert.equal(scenarioClause(s, TODAY), 'If you ride half your usual until 28 Nov');
  });

  it('names the before phase until the eve even when it is the usual load', () => {
    const s = { ...rest, eventDate: '2026-11-29', switchDate: '2026-11-29', beforePct: 100, afterPct: 25 };
    assert.equal(scenarioClause(s, TODAY), 'If you ride your usual until 28 Nov');
  });

  it('says the phase once, from today, when both shares are the same', () => {
    const s = { ...rest, switchDate: '2026-11-01', beforePct: 50, afterPct: 50 };
    assert.equal(scenarioClause(s, TODAY), 'If you ride half your usual from today');
  });

  it('says rest from today when both shares are rest', () => {
    const s = { ...rest, switchDate: '2026-11-01' };
    assert.equal(scenarioClause(s, TODAY), 'If you rest from today');
  });
});

describe('planningFinding', () => {
  it('reports the event for a taper', () => {
    assert.equal(
      planningFinding(report({}), TODAY),
      'If you ride half your usual from 19 Nov, form on 29 Nov is +23.3, fresher than 91% of days, with fitness 63.0, 13.0 under yesterday.',
    );
  });

  it('says above yesterday when fitness rises', () => {
    const r = report({});
    r.event.fitnessChange = 2.04;
    assert.match(planningFinding(r, TODAY), /with fitness 63\.0, 2\.0 above yesterday\.$/);
  });

  it('says level with yesterday when the change is zero at one decimal', () => {
    const r = report({});
    r.event.fitnessChange = 0.04;
    assert.match(planningFinding(r, TODAY), /with fitness 63\.0, level with yesterday\.$/);
  });

  it('reports the peak for a rest scenario', () => {
    assert.equal(
      planningFinding(report({ scenario: rest }), TODAY),
      'If you rest from today, form peaks at +47.7 on 6 Nov, and fitness falls to 56.9 by then.',
    );
  });

  it('reports the event when the switch is the event day, though the after share is rest', () => {
    const scenario = { ...rest, eventDate: '2026-11-29', switchDate: '2026-11-29', beforePct: 50, afterPct: 0 };
    assert.equal(
      planningFinding(report({ scenario }), TODAY),
      'If you ride half your usual until 28 Nov, form on 29 Nov is +23.3, fresher than 91% of days, with fitness 63.0, 13.0 under yesterday.',
    );
  });

  it('reports the peak when both shares are rest and the switch is later', () => {
    const scenario = { ...rest, switchDate: '2026-11-01' };
    assert.equal(
      planningFinding(report({ scenario }), TODAY),
      'If you rest from today, form peaks at +47.7 on 6 Nov, and fitness falls to 56.9 by then.',
    );
  });
});

describe('formCaption', () => {
  it('says fresher when form is not negative', () => {
    assert.equal(formCaption(report({}).event), 'fresher than 91% of days');
  });

  it('says more tired by rank when form is negative', () => {
    const e = { ...report({}).event, form: -5, rank: 801, measuredDays: 1000 };
    assert.equal(formCaption(e), 'more tired than 80% of days');
  });

  it('places nothing against a history without a measured day', () => {
    /* As it arrives: a share of no days is not a number, and JSON has only null for that. */
    const none = { ...report({}).event, percentile: null, rank: 1, measuredDays: 0 };
    assert.equal(formCaption(none), 'too few weeks to compare');
    assert.equal(formCaption({ ...none, form: -5 }), 'too few weeks to compare');
    assert.doesNotMatch(planningFinding({ ...report({}), event: none }, '2026-10-25'), /null|NaN|too few/i);
  });
});

describe('wayRows', () => {
  const day = (date: string, fitness: number, form: number) => ({ date, fitness, form });
  const base = report({
    start: { date: '2026-10-24', fitness: 76, fatigue: 90, form: -14 },
    switchDay: day('2026-11-19', 76.4, -1.2),
    turnsPositive: '2026-11-02',
    series: [day('2026-11-01', 75.1, -0.8), day('2026-11-02', 74.9, 0.6)] as PlanningReport['series'],
  });
  const names = (r: PlanningReport) => wayRows(r, TODAY).map((row) => row.name);

  it('has the days in their order, each with what is carried into it', () => {
    assert.deepEqual(wayRows(base, TODAY), [
      { name: 'This morning', ...day(TODAY, 76, -14) },
      { name: 'Form above zero', ...day('2026-11-02', 75.1, 0.6) },
      { name: 'Peak form', ...day('2026-11-06', 56.92, 47.66) },
      { name: 'The switch', ...day('2026-11-19', 76.4, -1.2) },
      { name: 'The day', ...day('2026-11-29', 62.99, 23.28) },
    ]);
  });

  it('leaves out a switch that changes nothing, and a peak that is the day itself', () => {
    const flat = { ...base, scenario: rest, peak: day('2026-11-29', 62.99, 23.28) };
    assert.deepEqual(names(flat), ['This morning', 'Form above zero', 'The day']);
  });

  it('says so when form stays below zero, and nothing when it is above already', () => {
    const never = { ...base, turnsPositive: null };
    assert.deepEqual(wayRows(never, TODAY).at(-2), {
      name: 'Form above zero',
      date: null,
      form: null,
      fitness: null,
    });
    const above = { ...never, start: { ...base.start, form: 3 } };
    assert.ok(!names(above).includes('Form above zero'));
  });
});
