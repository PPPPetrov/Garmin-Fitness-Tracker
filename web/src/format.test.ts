import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fullRideName, heldBackNote, pickDurations, rideName } from './format';

const LONG = 'a'.repeat(60);

describe('a ride’s name', () => {
  it('drops the prefix every Zwift ride shares, and nothing else', () => {
    assert.equal(fullRideName(`Zwift - Group Ride: ${LONG}`, 'Ride'), LONG);
    assert.equal(fullRideName('Zwift - London', 'Ride'), 'London');
    assert.equal(fullRideName('Over the hill', 'Ride'), 'Over the hill');
  });

  it('is cut to one length in a table', () => {
    const short = rideName(`Zwift - Group Ride: ${LONG}`, 'Ride');
    assert.equal(short.length, 46);
    assert.ok(short.endsWith('…'));
  });

  it('falls back when there is nothing left of it', () => {
    for (const name of [null, '', 'Zwift - ']) {
      assert.equal(fullRideName(name, 'Virtual'), 'Virtual');
      assert.equal(rideName(name, 'Virtual'), 'Virtual');
    }
  });
});

describe('heldBackNote', () => {
  it('says which rides are left out of the bests, and what may bring them back', () => {
    assert.equal(heldBackNote(0), '');
    assert.equal(
      heldBackNote(1),
      "1 ride is left out: the power in its file does not match Garmin's. Each sync checks it again.",
    );
    assert.equal(
      heldBackNote(3),
      "3 rides are left out: the power in their files does not match Garmin's. Each sync checks them again.",
    );
  });
});

describe('pickDurations', () => {
  it('keeps the six a rider talks about, in order', () => {
    const rows = [1, 5, 10, 15, 30, 60, 120, 300, 600, 1200, 1800, 3600, 5400].map((s) => ({
      duration_s: s,
    }));
    assert.deepEqual(
      pickDurations(rows).map((r) => r.duration_s),
      [5, 60, 300, 600, 1200, 3600],
    );
  });
});
