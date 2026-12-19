const test = require('node:test');
const assert = require('node:assert/strict');
const { validateOwnershipTransfers } = require('../lib/accountDeletionPolicy');

const fantasyLeagues = [{
  id: 12,
  name: 'Test Fantasy League',
  teams: [{ userId: 10 }, { userId: 11 }]
}];

const bracketLeagues = [{
  id: 'bracket-abc',
  name: 'Test Bracket League',
  picks: [{ userId: 10 }, { userId: 11 }]
}];

test('requires one ownership transfer for every owned league', () => {
  assert.throws(
    () => validateOwnershipTransfers({
      leagues: fantasyLeagues,
      transfers: [],
      currentUserId: 10,
      leagueType: 'fantasy'
    }),
    error => error.code === 'OWNERSHIP_TRANSFER_REQUIRED'
  );
});

test('rejects a new owner who is not already a league member', () => {
  assert.throws(
    () => validateOwnershipTransfers({
      leagues: fantasyLeagues,
      transfers: [{ leagueId: 12, newOwnerId: 99 }],
      currentUserId: 10,
      leagueType: 'fantasy'
    }),
    error => error.code === 'NEW_OWNER_NOT_MEMBER'
  );
});

test('rejects transferring ownership back to the deleting account', () => {
  assert.throws(
    () => validateOwnershipTransfers({
      leagues: fantasyLeagues,
      transfers: [{ leagueId: 12, newOwnerId: 10 }],
      currentUserId: 10,
      leagueType: 'fantasy'
    }),
    error => error.code === 'NEW_OWNER_NOT_MEMBER'
  );
});

test('accepts an existing fantasy league member', () => {
  assert.deepEqual(
    validateOwnershipTransfers({
      leagues: fantasyLeagues,
      transfers: [{ leagueId: 12, newOwnerId: 11 }],
      currentUserId: 10,
      leagueType: 'fantasy'
    }),
    [{ leagueId: 12, newOwnerId: 11 }]
  );
});

test('accepts an existing bracket league participant', () => {
  assert.deepEqual(
    validateOwnershipTransfers({
      leagues: bracketLeagues,
      transfers: [{ leagueId: 'bracket-abc', newOwnerId: 11 }],
      currentUserId: 10,
      leagueType: 'bracket'
    }),
    [{ leagueId: 'bracket-abc', newOwnerId: 11 }]
  );
});

test('rejects duplicate transfer entries for one league', () => {
  assert.throws(
    () => validateOwnershipTransfers({
      leagues: fantasyLeagues,
      transfers: [
        { leagueId: 12, newOwnerId: 11 },
        { leagueId: 12, newOwnerId: 11 }
      ],
      currentUserId: 10,
      leagueType: 'fantasy'
    }),
    error => error.code === 'DUPLICATE_OWNERSHIP_TRANSFER'
  );
});
