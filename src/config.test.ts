import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { displayTimeZone } from './config.js';

const OWN = Intl.DateTimeFormat().resolvedOptions().timeZone;

describe('displayTimeZone', () => {
  it('is the one asked for', () => {
    assert.equal(displayTimeZone('Asia/Tokyo'), 'Asia/Tokyo');
  });

  it("is the computer's own when none is asked for", () => {
    assert.equal(displayTimeZone(undefined), OWN);
    assert.equal(displayTimeZone(''), OWN);
  });

  it("is the computer's own when there is no such zone, which would stop every page", () => {
    assert.equal(displayTimeZone('Not/AZone'), OWN);
  });

  it('is UTC when the computer names a zone that Node cannot use', () => {
    assert.equal(displayTimeZone(undefined, 'Etc/Unknown'), 'UTC');
    assert.equal(displayTimeZone('Asia/Tokyo', 'Etc/Unknown'), 'Asia/Tokyo');
  });
});
