import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Async } from '../api.js';
import { emptyText, trendsSubtitle } from './trendsCopy.js';

const loading: Async<{ rows: number[] }> = { state: 'loading' };
const failed: Async<{ rows: number[] }> = { state: 'error', message: 'It stopped.' };
const read = (rows: number[]): Async<{ rows: number[] }> => ({ state: 'ready', data: { rows } });

describe('emptyText', () => {
  it('says a list is empty once it has been read', () => {
    assert.equal(emptyText(read([]), 'No rides imported yet.'), 'No rides imported yet.');
  });

  it('says nothing about a list that could not be read', () => {
    /* Years of rides may be behind it, and the rider would take them for gone. */
    assert.equal(emptyText(failed, 'No rides imported yet.'), null);
    assert.equal(emptyText(loading, 'No rides imported yet.'), null);
  });

  it('says nothing about a list with something in it', () => {
    assert.equal(emptyText(read([1]), 'No rides imported yet.'), null);
  });
});

describe('trendsSubtitle', () => {
  it('names the range the figures are from', () => {
    assert.equal(trendsSubtitle(read([1]), 'the last year'), 'Training load over the last year.');
  });

  it('does not call a range empty before it has been read', () => {
    assert.equal(trendsSubtitle(loading, 'the last year'), 'Training load over the last year.');
    assert.equal(trendsSubtitle(failed, 'the last year'), 'Your figures could not be loaded.');
  });

  it('says so when there are no days in it', () => {
    assert.equal(trendsSubtitle(read([]), 'the last year'), 'No days in this range yet.');
  });
});
