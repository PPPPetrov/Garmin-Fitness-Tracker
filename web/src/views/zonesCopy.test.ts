import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ZoneReading, ZonesData, ZoneTotals } from '../api.js';
import { hardShare, mainZones } from './zonesCopy.js';

function totals(seconds: number[]): ZoneTotals {
  return {
    from: '2026-10-02',
    to: '2026-12-31',
    seconds,
    zoneSeconds: seconds.reduce((a, b) => a + b, 0),
    rides: 1,
    ridesTotal: 1,
    coverage: 1,
  };
}

const reading = (seconds: number[]): ZoneReading => ({ period: totals(seconds), previous: totals([]) });
const zones = (heartRate: number[], power: number[]): ZonesData => ({
  heartRate: reading(heartRate),
  power: reading(power),
});

describe('mainZones', () => {
  it('reads the riding by whichever recorded more of it', () => {
    assert.equal(mainZones(zones([0, 0, 0, 0, 0], [600, 0, 0, 0, 0, 0, 0])), 'power', 'a winter on the trainer');
    assert.equal(mainZones(zones([900, 0, 0, 0, 0], [600, 0, 0, 0, 0, 0, 0])), 'heartRate', 'a summer of mountain biking');
  });

  it('stays with heart rate when neither recorded anything', () => {
    assert.equal(mainZones(zones([0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0])), 'heartRate');
  });
});

describe('hardShare', () => {
  it('counts zone 4 and up, five zones or seven', () => {
    assert.equal(hardShare(totals([50, 0, 0, 25, 25])), 0.5);
    assert.equal(hardShare(totals([60, 0, 0, 10, 10, 10, 10])), 0.4);
  });

  it('has no share of nothing', () => {
    assert.equal(hardShare(totals([0, 0, 0, 0, 0])), null);
  });
});
