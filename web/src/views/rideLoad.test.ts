import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { rideLoad } from './rideLoad';

const measured = {
  activity_training_load: 105.4,
  estimated_load: null,
  avg_hr: 136,
  duration_s: 4920,
};

describe('rideLoad', () => {
  it('shows a measured load plainly', () => {
    assert.deepEqual(rideLoad(measured), { figure: '105', note: null });
  });

  it('marks an estimate as one, not as a fault, and never shows the figure it replaced', () => {
    assert.deepEqual(
      rideLoad({ ...measured, avg_hr: null, activity_training_load: 22, estimated_load: 100.3 }),
      { figure: '~100', note: null },
    );
  });

  it('says why a ride has no load to trust', () => {
    assert.deepEqual(rideLoad({ ...measured, activity_training_load: null }), {
      figure: null,
      note: 'No training load',
    });
    assert.deepEqual(rideLoad({ ...measured, avg_hr: null, activity_training_load: 4 }), {
      figure: '4',
      note: 'No heart-rate strap',
    });
  });

  it('spares a strapless ride too short to matter', () => {
    assert.equal(
      rideLoad({ ...measured, avg_hr: null, activity_training_load: 3, duration_s: 420 }).note,
      null,
    );
  });
});
