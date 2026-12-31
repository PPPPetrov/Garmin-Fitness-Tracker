import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { placeOf, rideHref, scrollAfter, type Place } from './route';

describe('placeOf', () => {
  it('reads a screen, and a ride by its id', () => {
    assert.deepEqual(placeOf('#trends'), { screen: 'trends' });
    assert.deepEqual(placeOf('#ride/123'), { screen: 'ride', rideId: 123 });
  });

  it('opens Overview for an address it does not know', () => {
    for (const hash of ['', '#', '#nothing', '#ride', '#ride/', '#ride/12x', '#ride/-1']) {
      assert.deepEqual(placeOf(hash), { screen: 'overview' }, hash);
    }
  });

  it('reads back the address a ride is linked by', () => {
    assert.deepEqual(placeOf(rideHref(20481234567)), { screen: 'ride', rideId: 20481234567 });
  });
});

describe('scrollAfter', () => {
  const ride: Place = { screen: 'ride', rideId: 1 };
  const list: Place = { screen: 'activities' };

  it('goes back to the place in the list a ride was opened from', () => {
    assert.equal(scrollAfter(ride, list, 640), 640);
  });

  it('opens everything else at its top', () => {
    assert.equal(scrollAfter(list, ride, 640), 0);
    assert.equal(scrollAfter(ride, { screen: 'overview' }, 640), 0);
    assert.equal(scrollAfter({ screen: 'trends' }, list, 640), 0);
  });
});
