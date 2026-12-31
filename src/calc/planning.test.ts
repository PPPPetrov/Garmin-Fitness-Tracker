import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { placeForm } from './form.js';
import { openDatabase } from '../db/index.js';
import { addDays, computeLoadSeries, dailyInputs, type DayInput } from './load.js';
import {
  clearPlan,
  defaultScenario,
  phasesOf,
  planningReport,
  planProgress,
  planUsual,
  project,
  readPlan,
  savePlan,
  scenarioError,
  scenarioLoad,
  usualLoad,
  type Scenario,
} from './planning.js';

const TODAY = '2026-10-25';

/** A perDay map from `date → load`, one measured ride per day. */
function history(days: Record<string, number>): Map<string, DayInput> {
  return new Map(
    Object.entries(days).map(([date, load]) => [
      date,
      { load, rides: 1, unmeasured: 0, estimated: 0 },
    ]),
  );
}

/** The same load on every day from `from` to `to`, inclusive. */
function steady(from: string, to: string, load: number): Record<string, number> {
  const days: Record<string, number> = {};
  for (let d = from; d <= to; d = addDays(d, 1)) days[d] = load;
  return days;
}

function scenario(overrides: Partial<Scenario> = {}): Scenario {
  return {
    eventDate: addDays(TODAY, 30),
    switchDate: TODAY,
    beforePct: 100,
    afterPct: 100,
    ...overrides,
  };
}

const near = (actual: number, expected: number, tolerance: number) =>
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${actual} is not within ${tolerance} of ${expected}`,
  );

describe('project / history', () => {
  const from = addDays(TODAY, -100);
  const perDay = history({
    ...steady(from, addDays(TODAY, -1), 40),
    [addDays(TODAY, -5)]: 90,
  });

  it('leaves the rows before today as the stored series computes them', () => {
    const projection = project(perDay, from, TODAY, scenario(), []);
    const stored = computeLoadSeries(perDay, from, addDays(TODAY, -1));
    const shown = projection.series.filter((d) => d.date < TODAY);
    assert.equal(shown.length, 42);
    for (const day of shown) {
      const row = stored.find((r) => r.date === day.date)!;
      assert.equal(day.fitness, row.fitness);
      assert.equal(day.fatigue, row.fatigue);
      assert.equal(day.form, row.form);
      assert.equal(day.projected, false);
    }
  });

  it('does not mutate the input map', () => {
    const before = new Map(perDay);
    project(perDay, from, TODAY, scenario(), []);
    assert.deepEqual(perDay, before);
  });
});

describe('project / rest', () => {
  it('decays fitness by 41/42 and fatigue by 6/7 a day', () => {
    const from = addDays(TODAY, -100);
    const perDay = history(steady(from, addDays(TODAY, -1), 60));
    const projection = project(perDay, from, TODAY, scenario({ beforePct: 0, afterPct: 0 }), []);
    let prev: { fitness: number; fatigue: number } = projection.start;
    /* The event day carries the state of its eve, so it is not a step of its own. */
    for (const day of projection.series.filter((d) => d.date >= TODAY && d.date < projection.event.date)) {
      near(day.fitness, (prev.fitness * 41) / 42, 0.01);
      near(day.fatigue, (prev.fatigue * 6) / 7, 0.01);
      prev = day;
    }
  });
});

describe('project / steady', () => {
  it('holds fitness and fatigue at the load when it is ridden as usual', () => {
    const from = addDays(TODAY, -400);
    const perDay = history(steady(from, addDays(TODAY, -1), 50));
    const projection = project(perDay, from, TODAY, scenario(), []);
    for (const day of projection.series.filter((d) => d.date >= TODAY)) {
      near(day.fitness, 50, 0.05);
      near(day.fatigue, 50, 0.05);
    }
  });
});

describe('project / event day', () => {
  const from = addDays(TODAY, -100);
  const base = steady(from, addDays(TODAY, -1), 45);
  const s = scenario({ afterPct: 50 });

  it('takes form and fitness from the eve', () => {
    const projection = project(history(base), from, TODAY, s, []);
    const eve = projection.series.find((d) => d.date === addDays(s.eventDate, -1))!;
    assert.equal(projection.event.date, s.eventDate);
    near(projection.event.form, eve.fitness - eve.fatigue, 0.011);
    assert.equal(projection.event.fitness, eve.fitness);
    near(projection.event.fitnessChange, eve.fitness - projection.start.fitness, 0.011);
  });

  it('is unchanged by a load on the event date itself', () => {
    const plain = project(history(base), from, TODAY, s, []);
    const loaded = project(history({ ...base, [s.eventDate]: 300 }), from, TODAY, s, []);
    assert.deepEqual(loaded.event, plain.event);
  });
});

describe('project / switch', () => {
  it('feeds the before share until the switch date and the after share from it', () => {
    const from = addDays(TODAY, -200);
    const perDay = history({
      ...steady(from, addDays(TODAY, -29), 20),
      ...steady(addDays(TODAY, -28), addDays(TODAY, -1), 60),
    });
    const switchDate = addDays(TODAY, 3);
    const projection = project(
      perDay,
      from,
      TODAY,
      scenario({ beforePct: 100, afterPct: 0, switchDate }),
      [],
    );
    const at = (n: number) => projection.series.find((d) => d.date === addDays(TODAY, n))!;

    assert.equal(projection.usual.perDay, 60);
    near(at(2).fitness - at(1).fitness, (60 - at(1).fitness) / 42, 0.02);
    near(at(3).fitness - at(2).fitness, (0 - at(2).fitness) / 42, 0.02);
  });

  it('gives no projected day the before share when the switch is today', () => {
    const rest = scenario({ switchDate: TODAY, beforePct: 150, afterPct: 0 });
    assert.equal(scenarioLoad(rest, 60, TODAY), 0);
    assert.equal(scenarioLoad({ ...rest, switchDate: addDays(TODAY, 1) }, 60, TODAY), 90);

    const from = addDays(TODAY, -100);
    const perDay = history(steady(from, addDays(TODAY, -1), 60));
    const projection = project(perDay, from, TODAY, rest, []);
    const todayRow = projection.series.find((d) => d.date === TODAY)!;
    near(todayRow.fitness, (projection.start.fitness * 41) / 42, 0.01);
  });
});

describe('project / synced today', () => {
  it('keeps a ride already on today and projects from tomorrow', () => {
    const from = addDays(TODAY, -100);
    const perDay = history({ ...steady(from, addDays(TODAY, -1), 40), [TODAY]: 120 });
    const projection = project(perDay, from, TODAY, scenario({ beforePct: 0, afterPct: 0 }), []);
    const todayRow = projection.series.find((d) => d.date === TODAY)!;
    const tomorrow = projection.series.find((d) => d.date === addDays(TODAY, 1))!;
    near(todayRow.fitness - projection.start.fitness, (120 - projection.start.fitness) / 42, 0.02);
    assert.equal(todayRow.projected, false);
    assert.equal(tomorrow.projected, true);
  });
});

describe('usualLoad', () => {
  it('averages the 28 days before today and leaves today out', () => {
    const from = addDays(TODAY, -100);
    const perDay = history({ [addDays(TODAY, -1)]: 70, [TODAY]: 1000 });
    const usual = usualLoad(perDay, from, TODAY);
    assert.equal(usual.perDay, 2.5);
    assert.equal(usual.perWeek, 17.5);
    assert.equal(usual.from, addDays(TODAY, -28));
    assert.equal(usual.to, addDays(TODAY, -1));
    assert.equal(usual.rides, 1);
  });

  it('sums the unmeasured rides over the window', () => {
    const perDay = new Map<string, DayInput>([
      [addDays(TODAY, -3), { load: 10, rides: 2, unmeasured: 1, estimated: 0 }],
      [addDays(TODAY, -10), { load: 10, rides: 1, unmeasured: 1, estimated: 0 }],
      [addDays(TODAY, -40), { load: 10, rides: 1, unmeasured: 1, estimated: 0 }],
    ]);
    const usual = usualLoad(perDay, addDays(TODAY, -100), TODAY);
    assert.equal(usual.unmeasured, 2);
    assert.equal(usual.rides, 3);
  });

  it('divides by the days there are when the history is short', () => {
    const from = addDays(TODAY, -10);
    const usual = usualLoad(history(steady(from, addDays(TODAY, -1), 30)), from, TODAY);
    assert.equal(usual.perDay, 30);
    assert.equal(usual.from, from);
    assert.equal(usual.to, addDays(TODAY, -1));
    const sparse = usualLoad(history({ [addDays(TODAY, -1)]: 100 }), from, TODAY);
    assert.equal(sparse.perDay, 10);
  });
});

describe('planUsual', () => {
  const from = addDays(TODAY, -100);
  const begun = addDays(TODAY, -14);
  const phases = [{ from: begun, pct: 100 }];

  it('takes the usual load from the days before the plan began, not from the days since', () => {
    const perDay = history(steady(from, addDays(begun, -1), 60));
    const usual = planUsual(perDay, from, TODAY, phases);
    assert.equal(usual.perDay, 60);
    assert.equal(usual.to, addDays(begun, -1));
    assert.deepEqual(project(perDay, from, TODAY, scenario(), [], usual).usual, usual);
    assert.equal(project(perDay, from, TODAY, scenario(), []).usual.perDay, 30);
  });

  it('takes the weeks before today when there were none to go by at the start', () => {
    const sinceBreak = history(steady(begun, addDays(TODAY, -1), 60));
    assert.equal(planUsual(sinceBreak, from, TODAY, phases).perDay, 30);
    assert.equal(planUsual(sinceBreak, begun, TODAY, phases).perDay, 60);
    assert.equal(planUsual(sinceBreak, from, TODAY, []).perDay, 30);
  });
});

describe('planProgress', () => {
  const from = addDays(TODAY, -100);
  const BEGUN = addDays(TODAY, -10);
  const before = steady(from, addDays(BEGUN, -1), 40);
  const stored = (overrides: Partial<Scenario> = {}, begun = BEGUN) => {
    const plan = { name: null, ...scenario(overrides) };
    return { ...plan, phases: phasesOf(plan, begun) };
  };

  it('is level when the plan was ridden as planned', () => {
    const perDay = history({ ...before, ...steady(BEGUN, addDays(TODAY, -1), 40) });
    const progress = planProgress(perDay, from, TODAY, stored())!;
    assert.equal(progress.from, BEGUN);
    assert.equal(progress.to, addDays(TODAY, -1));
    assert.equal(progress.eventDate, addDays(TODAY, 30));
    assert.equal(progress.finished, false);
    assert.deepEqual(progress.load, { planned: 400, actual: 400 });
    assert.equal(progress.fitness.actual, progress.fitness.planned);
    assert.equal(progress.form.actual, progress.form.planned);
    assert.equal(progress.unmeasured, 0);
  });

  it('adds up both sides by day, from nothing on the eve to the event day', () => {
    const perDay = history({ ...before, [addDays(BEGUN, 1)]: 90, [addDays(BEGUN, 4)]: 30 });
    const s = { eventDate: addDays(TODAY, 3), switchDate: addDays(TODAY, 1), afterPct: 50 };
    const { days, load } = planProgress(perDay, from, TODAY, stored(s))!;
    assert.deepEqual(days.slice(0, 3), [
      { date: addDays(BEGUN, -1), planned: 0, actual: 0 },
      { date: BEGUN, planned: 40, actual: 0 },
      { date: addDays(BEGUN, 1), planned: 80, actual: 90 },
    ]);
    assert.deepEqual(days.slice(-5), [
      { date: addDays(TODAY, -1), planned: 400, actual: 120 },
      { date: TODAY, planned: 440, actual: null },
      { date: addDays(TODAY, 1), planned: 460, actual: null },
      { date: addDays(TODAY, 2), planned: 480, actual: null },
      /* The event day is fed nothing, as in the projection. */
      { date: addDays(TODAY, 3), planned: 480, actual: null },
    ]);
    assert.deepEqual(load, { planned: 400, actual: 120 });
  });

  it('counts today once it has a ride, on both sides', () => {
    const progress = planProgress(history({ ...before, [TODAY]: 70 }), from, TODAY, stored())!;
    assert.equal(progress.to, TODAY);
    assert.deepEqual(progress.load, { planned: 440, actual: 70 });
  });

  it('stops at the last sync, as the days after it are unknown and not rested', () => {
    const perDay = history({ ...before, ...steady(BEGUN, addDays(TODAY, -4), 40) });
    const synced = (day: string) => planProgress(perDay, from, TODAY, stored(), day)!;
    assert.equal(synced(addDays(TODAY, -4)).to, addDays(TODAY, -4));
    assert.deepEqual(synced(addDays(TODAY, -4)).load, { planned: 280, actual: 280 });
    /* On the day of the sync itself a ride may still have come after it. */
    assert.equal(synced(addDays(TODAY, -3)).to, addDays(TODAY, -4));
    assert.equal(synced(addDays(TODAY, -2)).to, addDays(TODAY, -3));
    /* A ride that is there is known, whatever the last whole sync says. */
    assert.equal(synced(addDays(TODAY, -6)).to, addDays(TODAY, -4));
    assert.equal(planProgress(history(before), from, TODAY, stored(), BEGUN), null);
  });

  it('waits for a first day to count', () => {
    assert.equal(planProgress(history(before), from, TODAY, stored({}, TODAY)), null);
    const ridden = planProgress(history({ ...before, [TODAY]: 70 }), from, TODAY, stored({}, TODAY))!;
    assert.equal(ridden.from, TODAY);
    assert.equal(ridden.to, TODAY);
  });

  it('is null when the history starts after the plan, with no usual load to plan from', () => {
    const perDay = history(steady(BEGUN, addDays(TODAY, -1), 40));
    assert.equal(planProgress(perDay, BEGUN, TODAY, stored()), null);
  });

  it('plans each day at the share it had, not at the one on the controls now', () => {
    const plan = { name: null, ...scenario({ beforePct: 0, afterPct: 0 }) };
    const phases = [
      { from: BEGUN, pct: 100 },
      { from: addDays(BEGUN, 4), pct: 50 },
      { from: TODAY, pct: 0 },
    ];
    const progress = planProgress(history(before), from, TODAY, { ...plan, phases })!;
    assert.equal(progress.load.planned, 4 * 40 + 6 * 20);
    assert.equal(progress.days.at(-1)!.planned, 280);
  });

  it('is under the plan in fitness and over it in form when less was ridden', () => {
    const progress = planProgress(history(before), from, TODAY, stored({ eventDate: addDays(TODAY, 5) }))!;
    assert.ok(progress.fitness.actual < progress.fitness.planned);
    assert.ok(progress.form.actual > progress.form.planned);
  });

  it('plans nothing under rest', () => {
    const perDay = history({ ...before, [addDays(BEGUN, 2)]: 25 });
    const progress = planProgress(perDay, from, TODAY, stored({ beforePct: 0, afterPct: 0 }))!;
    assert.deepEqual(progress.load, { planned: 0, actual: 25 });
  });

  it('counts the rides since the start that have no load', () => {
    const perDay = history(before);
    perDay.set(addDays(BEGUN, -2), { load: 0, rides: 1, unmeasured: 1, estimated: 0 });
    perDay.set(addDays(BEGUN, 2), { load: 0, rides: 2, unmeasured: 2, estimated: 0 });
    assert.equal(planProgress(perDay, from, TODAY, stored())!.unmeasured, 2);
  });

  it('ends on the eve of the event once the event has come', () => {
    const event = addDays(TODAY, -4);
    const perDay = history({ ...before, ...steady(BEGUN, addDays(TODAY, -1), 50) });
    const progress = planProgress(perDay, from, TODAY, stored({ eventDate: event, switchDate: event }))!;
    assert.equal(progress.finished, true);
    assert.equal(progress.to, addDays(event, -1));
    assert.deepEqual(progress.load, { planned: 240, actual: 300 });
    assert.equal(progress.days.at(-1)!.date, event);
    const onTheDay = computeLoadSeries(perDay, from, event).at(-1)!;
    assert.equal(progress.form.actual, onTheDay.form);

    const today = planProgress(perDay, from, event, stored({ eventDate: event, switchDate: event }))!;
    assert.equal(today.finished, true);
    assert.equal(today.to, addDays(event, -1));
  });
});

describe('project / turnsPositive', () => {
  const tiredFrom = addDays(TODAY, -60);
  const tired = history(steady(tiredFrom, addDays(TODAY, -1), 100));

  it('is null when the form carried into today is not negative', () => {
    const from = addDays(TODAY, -120);
    const rested = history(steady(from, addDays(TODAY, -11), 100));
    const projection = project(rested, from, TODAY, scenario({ beforePct: 0, afterPct: 0 }), []);
    assert.ok(projection.start.form >= 0);
    assert.equal(projection.turnsPositive, null);
  });

  it('names the day a tired state crosses zero under rest', () => {
    const projection = project(tired, tiredFrom, TODAY, scenario({ beforePct: 0, afterPct: 0 }), []);
    assert.ok(projection.start.form < 0);
    const date = projection.turnsPositive!;
    assert.ok(date > TODAY);
    const row = projection.series.find((d) => d.date === date)!;
    const before = projection.series.find((d) => d.date === addDays(date, -1))!;
    assert.ok(row.form >= 0);
    assert.ok(before.form < 0);
  });

  it('is null when 150% never crosses', () => {
    const projection = project(tired, tiredFrom, TODAY, scenario({ beforePct: 150, afterPct: 150 }), []);
    assert.equal(projection.turnsPositive, null);
  });
});

describe('project / peak', () => {
  it('takes the earliest day on a plateau of equal forms', () => {
    const from = addDays(TODAY, -400);
    const perDay = history(steady(from, addDays(TODAY, -1), 50));
    const projection = project(perDay, from, TODAY, scenario(), []);
    assert.equal(projection.peak.date, TODAY);
    assert.equal(projection.peak.fitness, projection.start.fitness);
  });

  it('reports fitness on the eve of the peak and of the switch', () => {
    const from = addDays(TODAY, -100);
    const perDay = history(steady(from, addDays(TODAY, -1), 60));
    const projection = project(perDay, from, TODAY, scenario({ beforePct: 0, afterPct: 0 }), []);
    const eve = projection.series.find((d) => d.date === addDays(projection.peak.date, -1))!;
    assert.equal(projection.peak.fitness, eve.fitness);
    assert.equal(projection.switchDay.date, TODAY);
    assert.equal(projection.switchDay.fitness, projection.start.fitness);
  });
});

describe('project / placement', () => {
  it('places the event form among the measured forms only', () => {
    const from = addDays(TODAY, -100);
    const perDay = history(steady(from, addDays(TODAY, -1), 60));
    const sorted = [-30, -12, -5, 0, 4, 9, 20];
    const projection = project(perDay, from, TODAY, scenario({ beforePct: 0, afterPct: 0 }), sorted);
    const placed = placeForm(sorted, projection.event.form);
    assert.equal(projection.event.percentile, placed.percentile);
    assert.equal(projection.event.rank, placed.rank);
    assert.equal(projection.event.band, placed.band);
    assert.equal(projection.event.measuredDays, sorted.length);
  });
});

describe('project / estimated', () => {
  it('shades projected days for 42 days after an unmeasured ride', () => {
    const from = addDays(TODAY, -100);
    const perDay = history(steady(from, addDays(TODAY, -1), 40));
    perDay.set(addDays(TODAY, -2), { load: 10, rides: 1, unmeasured: 1, estimated: 0 });
    const projection = project(perDay, from, TODAY, scenario({ eventDate: addDays(TODAY, 45) }), []);
    const at = (n: number) => projection.series.find((d) => d.date === addDays(TODAY, n))!;
    assert.equal(at(39).estimated, true);
    assert.equal(at(40).estimated, false);
  });
});

describe('project / lessSureUntil', () => {
  const from = addDays(TODAY, -100);

  it('is the first day the window is clear of the last unmeasured ride', () => {
    const perDay = history(steady(from, addDays(TODAY, -1), 40));
    perDay.set(addDays(TODAY, -2), { load: 10, rides: 1, unmeasured: 1, estimated: 0 });
    /* Past the event too: it is reported even when the event is still less sure. */
    const projection = project(perDay, from, TODAY, scenario({ eventDate: addDays(TODAY, 10) }), []);
    assert.equal(projection.lessSureUntil, addDays(TODAY, 40));
  });

  it('counts a ride estimated from power as one it is less sure of', () => {
    const perDay = history(steady(from, addDays(TODAY, -1), 40));
    perDay.set(addDays(TODAY, -2), { load: 10, rides: 1, unmeasured: 0, estimated: 1 });
    assert.equal(project(perDay, from, TODAY, scenario(), []).lessSureUntil, addDays(TODAY, 40));
  });

  it('is null with no unmeasured ride', () => {
    const perDay = history(steady(from, addDays(TODAY, -1), 40));
    assert.equal(project(perDay, from, TODAY, scenario(), []).lessSureUntil, null);
  });

  it('is null when the window is clear by today', () => {
    const perDay = history(steady(from, addDays(TODAY, -1), 40));
    perDay.set(addDays(TODAY, -42), { load: 10, rides: 1, unmeasured: 1, estimated: 0 });
    assert.equal(project(perDay, from, TODAY, scenario(), []).lessSureUntil, null);
  });
});

describe('scenarioError', () => {
  const bad = (overrides: Partial<Scenario>, name?: string) =>
    scenarioError(scenario(overrides), TODAY, name);

  it('names the first thing wrong, as a sentence', () => {
    assert.equal(bad({ eventDate: TODAY }), 'The event date must be after today.');
    assert.match(bad({ eventDate: addDays(TODAY, 181) })!, /event date/i);
    assert.match(bad({ switchDate: addDays(TODAY, -1) })!, /switch date/i);
    assert.match(bad({ switchDate: addDays(TODAY, 31) })!, /switch date/i);
    assert.match(bad({ beforePct: 30 })!, /before/i);
    assert.match(bad({ afterPct: 30 })!, /after/i);
    assert.match(bad({ eventDate: '2026-13-40' })!, /event date/i);
    assert.match(bad({}, 'x'.repeat(61))!, /name/i);
  });

  it('accepts the default scenario, the 180-day limit and a 60-character name', () => {
    assert.equal(scenarioError(defaultScenario(TODAY), TODAY), null);
    assert.equal(bad({ eventDate: addDays(TODAY, 180) }), null);
    assert.equal(bad({}, 'x'.repeat(60)), null);
  });
});

describe('defaultScenario', () => {
  it('is rest from today for 28 days', () => {
    assert.deepEqual(defaultScenario(TODAY), {
      eventDate: addDays(TODAY, 28),
      switchDate: TODAY,
      beforePct: 0,
      afterPct: 0,
    });
  });
});

describe('phasesOf', () => {
  it('names each stretch of days with its share, from the day given', () => {
    const s = scenario({ switchDate: addDays(TODAY, 5), beforePct: 100, afterPct: 50 });
    assert.deepEqual(phasesOf(s, TODAY), [
      { from: TODAY, pct: 100 },
      { from: addDays(TODAY, 5), pct: 50 },
    ]);
    assert.deepEqual(phasesOf(s, addDays(TODAY, 8)), [{ from: addDays(TODAY, 8), pct: 50 }]);
  });

  it('leaves out a stretch with no day in it, and joins two of the same share', () => {
    const event = addDays(TODAY, 30);
    assert.deepEqual(phasesOf(scenario({ switchDate: event, beforePct: 75, afterPct: 0 }), TODAY), [
      { from: TODAY, pct: 75 },
    ]);
    assert.deepEqual(phasesOf(scenario({ switchDate: addDays(TODAY, 5) }), TODAY), [{ from: TODAY, pct: 100 }]);
  });
});

describe('savePlan / a ride already on today', () => {
  const BEGUN = addDays(TODAY, -20);
  const usual = { name: null, ...scenario() };
  const rest = { ...usual, beforePct: 0, afterPct: 0 };

  function ridden() {
    const database = openDatabase(':memory:');
    database
      .prepare(
        `INSERT INTO activity (activity_id, activity_type, start_time_local, local_date, imported_at)
         VALUES (1, 'road_biking', '2026-10-25 09:00:00', ?, '2026-10-25')`,
      )
      .run(TODAY);
    return database;
  }

  it('begins a new plan tomorrow, as today was not ridden under it', () => {
    const database = ridden();
    savePlan(rest, database, TODAY);
    assert.deepEqual(readPlan(database)!.phases, [{ from: addDays(TODAY, 1), pct: 0 }]);
    database.close();
  });

  it('leaves today the share it was ridden under when a running plan changes', () => {
    const database = ridden();
    savePlan(usual, database, BEGUN);
    savePlan(rest, database, TODAY);
    assert.deepEqual(readPlan(database)!.phases, [
      { from: BEGUN, pct: 100 },
      { from: addDays(TODAY, 1), pct: 0 },
    ]);
    database.close();
  });

  it('has no day to plan for an event tomorrow, and keeps those of a running plan', () => {
    const tomorrow = { ...usual, eventDate: addDays(TODAY, 1) };
    const database = ridden();
    savePlan(tomorrow, database, TODAY);
    assert.deepEqual(readPlan(database)!.phases, []);
    clearPlan(database);
    savePlan(usual, database, BEGUN);
    savePlan(tomorrow, database, TODAY);
    assert.deepEqual(readPlan(database)!.phases, [{ from: BEGUN, pct: 100 }]);
    database.close();
  });
});

describe('savePlan / the days gone by', () => {
  const BEGUN = addDays(TODAY, -20);
  const usual = { name: null, ...scenario() };
  const taper = {
    name: null,
    ...scenario({ eventDate: addDays(TODAY, 4), switchDate: addDays(TODAY, -3), afterPct: 50 }),
  };

  /** The phases stored after saving each plan on its day, in order. */
  function phasesAfter(...saves: [plan: Parameters<typeof savePlan>[0], day: string][]) {
    const database = openDatabase(':memory:');
    for (const [plan, day] of saves) savePlan(plan, database, day);
    const { phases } = readPlan(database)!;
    database.close();
    return phases;
  }

  it('keeps the start when the name, the event or the days ahead change', () => {
    assert.deepEqual(phasesAfter([usual, BEGUN], [{ ...usual, name: 'Vitosha' }, TODAY]), [
      { from: BEGUN, pct: 100 },
    ]);
    assert.deepEqual(
      phasesAfter([usual, BEGUN], [{ ...usual, eventDate: addDays(TODAY, 60) }, TODAY]),
      [{ from: BEGUN, pct: 100 }],
    );
    assert.deepEqual(phasesAfter([usual, BEGUN], [{ ...usual, beforePct: 0, afterPct: 0 }, TODAY]), [
      { from: BEGUN, pct: 100 },
      { from: TODAY, pct: 0 },
    ]);
  });

  it('keeps it through a third share', () => {
    const harder = { ...usual, switchDate: addDays(TODAY, 23), beforePct: 125, afterPct: 50 };
    assert.deepEqual(phasesAfter([usual, BEGUN], [harder, TODAY]), [
      { from: BEGUN, pct: 100 },
      { from: TODAY, pct: 125 },
      { from: addDays(TODAY, 23), pct: 50 },
    ]);
  });

  it('forgets a share tried and taken back on the same day', () => {
    const rest = { ...usual, beforePct: 0, afterPct: 0 };
    assert.deepEqual(phasesAfter([usual, BEGUN], [rest, TODAY], [usual, TODAY]), [{ from: BEGUN, pct: 100 }]);
  });

  it('leaves the ridden part of a taper alone when it is renamed after its switch', () => {
    /* The page shows a switch that has gone by as today, and saves it so. */
    const renamed = { ...taper, name: 'Vitosha', switchDate: TODAY };
    assert.deepEqual(phasesAfter([taper, BEGUN], [renamed, TODAY]), [
      { from: BEGUN, pct: 100 },
      { from: addDays(TODAY, -3), pct: 50 },
    ]);
  });

  it('starts over once the event has been, and after a clear', () => {
    const past = { ...usual, eventDate: TODAY, switchDate: BEGUN };
    assert.deepEqual(phasesAfter([past, BEGUN], [usual, TODAY]), [{ from: TODAY, pct: 100 }]);

    const database = openDatabase(':memory:');
    savePlan(usual, database, BEGUN);
    clearPlan(database);
    savePlan(usual, database, TODAY);
    assert.deepEqual(readPlan(database)!.phases, [{ from: TODAY, pct: 100 }]);
    database.close();
  });

  it('reads a plan stored without phases from the day it was last saved', () => {
    const database = openDatabase(':memory:');
    savePlan(taper, database, BEGUN);
    database.exec(`UPDATE plan SET phases_json = NULL, updated_at = '${addDays(TODAY, -9)}T12:00:00.000Z'`);
    assert.deepEqual(readPlan(database)!.phases, [
      { from: addDays(TODAY, -9), pct: 100 },
      { from: addDays(TODAY, -3), pct: 50 },
    ]);
    database.close();
  });
});

describe('plan storage and planningReport', () => {
  /** An in-memory database with one ride a day from `from` to yesterday, and daily_load filled. */
  function seeded(from: string | null = addDays(TODAY, -100)) {
    const database = openDatabase(':memory:');
    if (from) {
      const insert = database.prepare(
        `INSERT INTO activity (activity_id, activity_type, start_time_local, local_date,
                               duration_s, avg_hr, activity_training_load, imported_at)
         VALUES (?, 'road_biking', '2024-01-01 09:00:00', ?, 3600, 140, 40, '2024-01-01')`,
      );
      let id = 1;
      for (let d = from; d < TODAY; d = addDays(d, 1)) insert.run(id++, d);

      const inputs = dailyInputs(database)!;
      const insertRow = database.prepare(
        `INSERT INTO daily_load (local_date, load_points, ride_count, fitness, fatigue, form,
                                 is_warmup, unmeasured_rides, is_estimated, formula_version, computed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'test', '2024-01-01')`,
      );
      for (const r of computeLoadSeries(inputs.perDay, inputs.from, addDays(TODAY, -1))) {
        insertRow.run(
          r.date, r.load, r.rides, r.fitness, r.fatigue, r.form,
          r.isWarmup ? 1 : 0, r.unmeasured, r.isEstimated ? 1 : 0,
        );
      }
    }
    return database;
  }

  const saved = (overrides: Partial<Scenario> = {}) => ({
    name: 'Spring race' as string | null,
    ...scenario(overrides),
  });

  it('is null with no rides', () => {
    const database = seeded(null);
    assert.equal(planningReport(null, database, TODAY), null);
    database.close();
  });

  it('is null when the history starts today, with no complete day to project from', () => {
    const database = openDatabase(':memory:');
    database
      .prepare(
        `INSERT INTO activity (activity_id, activity_type, start_time_local, local_date,
                               duration_s, avg_hr, activity_training_load, imported_at)
         VALUES (1, 'road_biking', '2026-10-25 09:00:00', ?, 3600, 140, 40, '2026-10-25')`,
      )
      .run(TODAY);
    assert.equal(planningReport(null, database, TODAY), null);
    database.close();
  });

  it('projects the default with no plan: rest from today to four weeks ahead', () => {
    const database = seeded();
    const report = planningReport(null, database, TODAY)!;
    assert.equal(report.scenario.source, 'default');
    assert.equal(report.scenario.eventDate, addDays(TODAY, 28));
    assert.equal(report.scenario.afterPct, 0);
    assert.equal(report.plan, null);
    assert.equal(report.past, null);
    database.close();
  });

  it('round-trips a saved plan, name null included, and keeps one row', () => {
    const database = seeded();
    const first = saved({ switchDate: addDays(TODAY, 5), beforePct: 50, afterPct: 125 });
    savePlan(first, database, TODAY);
    assert.deepEqual(readPlan(database), { ...first, phases: phasesOf(first, TODAY) });

    const second = { ...saved({ afterPct: 25 }), name: null };
    savePlan(second, database, TODAY);
    assert.deepEqual(readPlan(database), { ...second, phases: phasesOf(second, TODAY) });
    const count = database.prepare(`SELECT COUNT(*) AS n FROM plan`).get() as { n: number };
    assert.equal(count.n, 1);
    database.close();
  });

  it('projects a saved future plan', () => {
    const database = seeded();
    savePlan(saved(), database, TODAY);
    const report = planningReport(null, database, TODAY)!;
    assert.equal(report.scenario.source, 'saved');
    assert.equal(report.scenario.eventDate, addDays(TODAY, 30));
    assert.equal(report.plan?.name, 'Spring race');
    database.close();
  });

  it('projects a saved plan whose switch has passed from today, and leaves the row alone', () => {
    const database = seeded();
    const begun = addDays(TODAY, -10);
    const plan = saved({ switchDate: addDays(TODAY, -3), beforePct: 50, afterPct: 25 });
    /* That day had its ride already, so the plan starts on the next one. */
    const stored = { ...plan, phases: phasesOf(plan, addDays(begun, 1)) };
    savePlan(plan, database, begun);
    const aged = planningReport(null, database, TODAY)!;
    assert.equal(aged.scenario.source, 'saved');
    assert.equal(aged.scenario.switchDate, TODAY);
    assert.deepEqual(aged.plan, stored);
    assert.deepEqual(readPlan(database), stored);

    savePlan({ ...plan, switchDate: TODAY }, database, TODAY);
    const current = planningReport(null, database, TODAY)!;
    const { plan: _agedPlan, ...agedRest } = aged;
    const { plan: _currentPlan, ...currentRest } = current;
    assert.deepEqual(agedRest, currentRest);
    database.close();
  });

  it('compares a saved plan with what was ridden, against the usual load at its start', () => {
    const database = seeded();
    const begun = addDays(TODAY, -10);
    database.prepare(`DELETE FROM activity WHERE local_date >= ?`).run(begun);
    savePlan(saved(), database, begun);
    const report = planningReport(null, database, TODAY)!;
    assert.equal(report.usual.perDay, 40);
    assert.equal(report.usual.to, addDays(begun, -1));
    assert.deepEqual(report.progress!.load, { planned: 400, actual: 0 });
    assert.equal(report.progress!.form.actual, report.event.form);

    /* A scenario only tried out, and the default, are counted from today. */
    assert.equal(planningReport(scenario(), database, TODAY)!.usual.to, addDays(TODAY, -1));
    clearPlan(database);
    const none = planningReport(null, database, TODAY)!;
    assert.equal(none.usual.to, addDays(TODAY, -1));
    assert.equal(none.progress, null);
    database.close();
  });

  it('plans the form the screen projected when the plan was saved after a ride', () => {
    const database = seeded();
    const ride = database.prepare(
      `INSERT INTO activity (activity_id, activity_type, start_time_local, local_date,
                             duration_s, avg_hr, activity_training_load, imported_at)
       VALUES (?, 'road_biking', '2026-10-25 09:00:00', ?, 3600, 140, ?, '2026-10-25')`,
    );
    ride.run(1001, TODAY, 100);
    savePlan(saved({ eventDate: addDays(TODAY, 3), beforePct: 0, afterPct: 0 }), database, TODAY);
    const then = planningReport(null, database, TODAY)!;
    assert.equal(then.scenario.source, 'saved');
    assert.equal(then.progress, null);

    ride.run(1002, addDays(TODAY, 1), 50);
    const next = planningReport(null, database, addDays(TODAY, 1))!;
    assert.deepEqual(next.progress!.load, { planned: 0, actual: 50 });
    assert.equal(next.progress!.form.planned, then.event.form);
    database.close();
  });

  it('counts a plan only as far as the last sync that finished', () => {
    const database = seeded();
    database.prepare(`DELETE FROM activity WHERE local_date > ?`).run(addDays(TODAY, -4));
    savePlan(saved(), database, addDays(TODAY, -11));
    database.exec(`INSERT INTO sync_run (started_at, mode, status) VALUES ('${addDays(TODAY, -4)}T12:00:00.000Z', 'manual', 'ok')`);
    const report = planningReport(null, database, TODAY)!;
    assert.equal(report.progress!.to, addDays(TODAY, -4));
    assert.deepEqual(report.progress!.load, { planned: 280, actual: 280 });
    database.close();
  });

  it('keeps the result of a plan whose event has been, beside the default', () => {
    const database = seeded();
    const plan = saved({ eventDate: addDays(TODAY, -2), switchDate: addDays(TODAY, -5) });
    savePlan(plan, database, addDays(TODAY, -13));
    const report = planningReport(null, database, TODAY)!;
    assert.equal(report.scenario.source, 'default');
    assert.equal(report.usual.to, addDays(TODAY, -1));
    assert.equal(report.progress!.finished, true);
    assert.deepEqual(report.progress!.load, { planned: 400, actual: 400 });
    database.close();
  });

  it('projects a plan made before there was any history from today', () => {
    const database = seeded(addDays(TODAY, -5));
    savePlan(saved(), database, addDays(TODAY, -8));
    const report = planningReport(null, database, TODAY)!;
    assert.equal(report.usual.to, addDays(TODAY, -1));
    assert.equal(report.progress, null);
    database.close();
  });

  it('falls back to the default for a plan in the past, and names it', () => {
    const database = seeded();
    const yesterday = addDays(TODAY, -1);
    savePlan(saved({ eventDate: yesterday, switchDate: addDays(TODAY, -10) }), database, addDays(TODAY, -20));
    const report = planningReport(null, database, TODAY)!;
    assert.equal(report.past, yesterday);
    assert.equal(report.scenario.source, 'default');
    database.close();
  });

  it('treats a plan whose event is today as neither past nor current', () => {
    const database = seeded();
    savePlan(saved({ eventDate: TODAY, switchDate: addDays(TODAY, -10) }), database, addDays(TODAY, -20));
    const report = planningReport(null, database, TODAY)!;
    assert.equal(report.past, null);
    assert.equal(report.scenario.source, 'default');
    database.close();
  });

  it('lets a query override the saved plan without touching it', () => {
    const database = seeded();
    const plan = saved();
    savePlan(plan, database, TODAY);
    const report = planningReport(scenario({ afterPct: 50 }), database, TODAY)!;
    assert.equal(report.scenario.source, 'query');
    assert.equal(report.scenario.afterPct, 50);
    assert.deepEqual(report.plan, { ...plan, phases: phasesOf(plan, TODAY) });
    database.close();
  });

  it('forgets the plan once cleared', () => {
    const database = seeded();
    savePlan(saved(), database, TODAY);
    clearPlan(database);
    assert.equal(readPlan(database), null);
    database.close();
  });
});
