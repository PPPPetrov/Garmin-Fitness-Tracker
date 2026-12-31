import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { placeOf, rideHref, scrollAfter, seasonHref, type Place } from './route';

describe('placeOf', () => {
  it('reads a screen, and a ride by its id', () => {
    assert.deepEqual(placeOf('#trends'), { screen: 'trends' });
    assert.deepEqual(placeOf('#ride/123'), { screen: 'ride', rideId: 123 });
  });

  it('reads a season by its year, the whole history, and the newest season without either', () => {
    assert.deepEqual(placeOf('#season/2025'), { screen: 'season', season: 2025 });
    assert.deepEqual(placeOf('#season/all'), { screen: 'season', season: 'all' });
    assert.deepEqual(placeOf('#season'), { screen: 'season', season: 'latest' });
  });

  it('opens Overview for an address it does not know', () => {
    const unknown = ['', '#', '#nothing', '#ride', '#ride/', '#ride/12x', '#ride/-1'];
    for (const hash of [...unknown, '#season/', '#season/x', '#season/20255', '#season/latest']) {
      assert.deepEqual(placeOf(hash), { screen: 'overview' }, hash);
    }
  });

  it('reads back the address a ride is linked by', () => {
    assert.deepEqual(placeOf(rideHref(20481234567)), { screen: 'ride', rideId: 20481234567 });
  });

  it('reads back the address a season is linked by', () => {
    for (const season of [2025, 'all', 'latest'] as const) {
      assert.deepEqual(placeOf(seasonHref(season)), { screen: 'season', season });
    }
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
