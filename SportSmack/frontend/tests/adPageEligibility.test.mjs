import test from 'node:test';
import assert from 'node:assert/strict';
import { isAdEligiblePath } from '../lib/ads/pageEligibility.mjs';

test('default-deny policy excludes every route before explicit approval', () => {
  const paths = [
    '/',
    '/insights',
    '/feed',
    '/profile/123',
    '/posts/123',
    '/fantasy',
    '/game-hub',
    '/login',
    '/register',
    '/settings',
    '/admin/moderation',
    '/privacy',
    '/terms'
  ];

  for (const path of paths) {
    assert.equal(isAdEligiblePath(path), false, path);
  }
});

test('invalid and non-path inputs are denied', () => {
  for (const value of [null, undefined, '', 'insights', 'https://example.com/insights', 42]) {
    assert.equal(isAdEligiblePath(value), false);
  }
});

test('query strings and trailing slashes cannot broaden eligibility', () => {
  assert.equal(isAdEligiblePath('/insights?preview=true'), false);
  assert.equal(isAdEligiblePath('/insights/'), false);
  assert.equal(isAdEligiblePath('/feed/?ad=true'), false);
});
