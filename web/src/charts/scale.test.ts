import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { axisWidth, namedColumns, niceScale, tickText } from './scale.js';

describe('niceScale', () => {
  it('keeps round steps with the top tick above the maximum', () => {
    assert.deepEqual(niceScale(0, 237), { lo: 0, hi: 300, ticks: [0, 100, 200, 300] });
  });

  /* One month of efficiency, drawn without zero: min equals max. The old fallback was a
     0–1 scale, which put a 1.29 above the plot. */
  it('pads a single value so it sits inside the scale', () => {
    const { lo, hi } = niceScale(1.29, 1.29);
    assert.ok(lo < 1.29 && 1.29 < hi, `${lo}–${hi} should hold 1.29`);
  });

  it('still reads an all-zero series from zero', () => {
    assert.deepEqual(niceScale(0, 0), { lo: 0, hi: 1, ticks: [0, 1] });
  });
});

describe('tickText', () => {
  it('shortens thousands and leaves the rest', () => {
    assert.deepEqual([0, 0.5, 250, 1000, 2500, 10000, -1500].map(tickText), [
      '0',
      '0.5',
      '250',
      '1k',
      '2.5k',
      '10k',
      '−1.5k',
    ]);
  });
});

describe('axisWidth', () => {
  it('is the same until a tick is too long for it', () => {
    assert.equal(axisWidth([0, 100, 200]), 40);
    assert.equal(axisWidth([60, 60.25, 60.5]), 47);
  });
});

describe('namedColumns', () => {
  it('names every column that has room for it', () => {
    assert.deepEqual(namedColumns(4, 60, 44), [0, 1, 2, 3]);
  });

  it('thins the names out and always keeps the last', () => {
    assert.deepEqual(namedColumns(12, 10, 44), [1, 6, 11]);
  });
});
