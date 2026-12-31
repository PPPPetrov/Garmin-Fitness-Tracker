import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  isAnotherPlan,
  lastDays,
  levelsWith,
  moveEvent,
  planIsSettled,
  presetOf,
  presetPhases,
  switchFor,
} from './planningScenario.js';

const TODAY = '2026-10-25';
const EVENT = '2026-11-29';

describe('switchFor / lastDays', () => {
  it('puts the switch the given days before the event, and reads them back', () => {
    assert.equal(switchFor(EVENT, 7, TODAY), '2026-11-22');
    assert.equal(lastDays({ eventDate: EVENT, switchDate: '2026-11-22' }), 7);
  });

  it('puts the switch on the event day for no last days', () => {
    assert.equal(switchFor(EVENT, 0, TODAY), EVENT);
  });

  it('keeps the switch from going before today', () => {
    assert.equal(switchFor('2026-10-28', 7, TODAY), TODAY);
  });
});

describe('presetPhases', () => {
  it('rests and rides the usual from today', () => {
    assert.deepEqual(presetPhases('rest', EVENT, TODAY), { switchDate: TODAY, beforePct: 0, afterPct: 0 });
    assert.deepEqual(presetPhases('usual', EVENT, TODAY), { switchDate: TODAY, beforePct: 100, afterPct: 100 });
  });

  it('tapers to half for the last seven days', () => {
    assert.deepEqual(presetPhases('taper', EVENT, TODAY), {
      switchDate: '2026-11-22',
      beforePct: 100,
      afterPct: 50,
    });
  });
});

describe('presetOf', () => {
  it('reads each preset back', () => {
    for (const preset of ['rest', 'usual', 'taper'] as const) {
      assert.equal(presetOf({ eventDate: EVENT, ...presetPhases(preset, EVENT, TODAY) }, TODAY), preset);
    }
  });

  it('judges by the phases that hold a day', () => {
    assert.equal(presetOf({ eventDate: EVENT, switchDate: TODAY, beforePct: 125, afterPct: 0 }, TODAY), 'rest');
    assert.equal(presetOf({ eventDate: EVENT, switchDate: EVENT, beforePct: 100, afterPct: 0 }, TODAY), 'usual');
    assert.equal(presetOf({ eventDate: EVENT, switchDate: '2026-11-01', beforePct: 0, afterPct: 0 }, TODAY), 'rest');
  });

  it('reads a taper whose event is less than seven days away', () => {
    const near = '2026-10-28';
    assert.equal(presetOf({ eventDate: near, ...presetPhases('taper', near, TODAY) }, TODAY), 'taper');
  });

  it('calls anything else custom', () => {
    assert.equal(presetOf({ eventDate: EVENT, switchDate: '2026-11-19', beforePct: 100, afterPct: 50 }, TODAY), 'custom');
    assert.equal(presetOf({ eventDate: EVENT, switchDate: '2026-11-22', beforePct: 125, afterPct: 50 }, TODAY), 'custom');
    assert.equal(presetOf({ eventDate: EVENT, switchDate: TODAY, beforePct: 0, afterPct: 75 }, TODAY), 'custom');
  });
});

describe('moveEvent', () => {
  it('keeps a preset against the new date', () => {
    const taper = { eventDate: EVENT, ...presetPhases('taper', EVENT, TODAY) };
    assert.deepEqual(moveEvent(taper, 'taper', '2026-12-06', TODAY), {
      eventDate: '2026-12-06',
      switchDate: '2026-11-29',
      beforePct: 100,
      afterPct: 50,
    });
  });

  it('keeps the last-days count of a custom scenario', () => {
    const custom = { eventDate: EVENT, switchDate: '2026-11-19', beforePct: 125, afterPct: 50 };
    assert.deepEqual(moveEvent(custom, 'custom', '2026-12-06', TODAY), { ...custom, eventDate: '2026-12-06', switchDate: '2026-11-26' });
  });
});

describe('levelsWith', () => {
  it('offers the levels, and a share outside them in its place', () => {
    assert.deepEqual(levelsWith(50), [0, 50, 100, 125]);
    assert.deepEqual(levelsWith(75), [0, 50, 75, 100, 125]);
  });
});

describe('isAnotherPlan', () => {
  const draft = { name: 'Gran fondo', eventDate: EVENT, switchDate: TODAY, beforePct: 0, afterPct: 0 };
  const report = (changes: Partial<typeof draft> = {}, source: 'saved' | 'default' = 'saved') => {
    const plan = { ...draft, ...changes };
    const { name: _, ...scenario } = plan;
    return { plan: source === 'saved' ? plan : null, scenario: { ...scenario, source } };
  };

  it('is the same plan when the controls hold what was saved', () => {
    assert.equal(isAnotherPlan(draft, report(), TODAY), false);
  });

  it('is another when a window saved a different one, or cleared it', () => {
    assert.equal(isAnotherPlan(draft, report({ eventDate: '2026-12-20' }), TODAY), true);
    assert.equal(isAnotherPlan(draft, report({ switchDate: '2026-11-22' }), TODAY), true);
    assert.equal(isAnotherPlan(draft, report({ beforePct: 100 }), TODAY), true);
    assert.equal(isAnotherPlan(draft, report({ afterPct: 50 }), TODAY), true);
    assert.equal(isAnotherPlan(draft, report({ name: 'Vitosha' }), TODAY), true);
    assert.equal(isAnotherPlan(draft, report({}, 'default'), TODAY), true);
  });

  it('does not take a space still being typed, or a switch that has gone by, for a change', () => {
    assert.equal(isAnotherPlan({ ...draft, name: 'Gran fondo ' }, report(), TODAY), false);
    assert.equal(isAnotherPlan({ ...draft, name: ' ' }, report({ name: null as never }), TODAY), false);
    assert.equal(isAnotherPlan({ ...draft, switchDate: '2026-10-24' }, report(), TODAY), false);
  });
});

describe('planIsSettled', () => {
  const settled = {
    draft: { name: 'Gran fondo', eventDate: EVENT, switchDate: TODAY, beforePct: 0, afterPct: 0 },
    pending: false,
    saving: 0,
    saveError: null,
  };

  it('is settled once the last change is saved, and with nothing on the controls', () => {
    assert.equal(planIsSettled(settled), true);
    assert.equal(planIsSettled({ ...settled, draft: null }), true);
  });

  it('is not while a change waits, is on its way or was refused', () => {
    assert.equal(planIsSettled({ ...settled, pending: true }), false);
    assert.equal(planIsSettled({ ...settled, saving: 1 }), false);
    assert.equal(planIsSettled({ ...settled, saveError: 'The event date must be after today.' }), false);
  });

  it('is not while the date is half typed', () => {
    assert.equal(planIsSettled({ ...settled, draft: { ...settled.draft, eventDate: '2027-01-' } }), false);
  });
});
