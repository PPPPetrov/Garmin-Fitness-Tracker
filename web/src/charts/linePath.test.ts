import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { areaPath, linePath, lonePoints } from './linePath.js';

describe('linePath', () => {
  it('joins neighbouring points and breaks at a gap', () => {
    assert.equal(
      linePath([{ x: 0, y: 10 }, { x: 5, y: 20 }, null, { x: 15, y: 5 }, { x: 20, y: 6 }]),
      'M0.0 10.0L5.0 20.0M15.0 5.0L20.0 6.0',
    );
  });

});

describe('lonePoints', () => {
  /* January 2026 on the efficiency chart: blank months either side. No line reaches it, so
     without a mark of its own the month vanished while still stretching the scale. */
  it('finds a point with gaps on both sides, to be marked with a dot', () => {
    const alone = { x: 5, y: 20 };
    assert.deepEqual(lonePoints([null, alone, null, { x: 15, y: 5 }, { x: 20, y: 6 }]), [alone]);
  });

  it('finds the only point of a series', () => {
    assert.deepEqual(lonePoints([{ x: 5, y: 20 }]), [{ x: 5, y: 20 }]);
  });
});

describe('areaPath', () => {
  it('closes each stretch of the line to the level by itself', () => {
    assert.equal(
      areaPath([{ x: 0, y: 10 }, { x: 5, y: 20 }, null, { x: 15, y: 5 }, { x: 20, y: 6 }], 50),
      'M0.0 50.0L0.0 10.0L5.0 20.0L5.0 50.0ZM15.0 50.0L15.0 5.0L20.0 6.0L20.0 50.0Z',
    );
  });
});
