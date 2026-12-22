const test = require('node:test');
const assert = require('node:assert/strict');
const { readArcadeBest, writeArcadeBest } = require('../lib/games/arcadeRecords');

test('stores independent best scores per game and only raises records', () => {
  const values = new Map();
  global.window = { localStorage: { getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, value) } };
  try {
    assert.equal(readArcadeBest('court-kings'), 0);
    writeArcadeBest('court-kings', 420);
    writeArcadeBest('court-kings', 300);
    writeArcadeBest('diamond-duel', 3);
    assert.equal(readArcadeBest('court-kings'), 420);
    assert.equal(readArcadeBest('diamond-duel'), 3);
    assert.equal(readArcadeBest('sports-iq'), 0);
    writeArcadeBest('court-kings', -1);
    assert.equal(readArcadeBest('court-kings'), 420);
  } finally {
    delete global.window;
  }
});

test('gracefully handles unavailable or malformed browser storage', () => {
  global.window = { localStorage: { getItem: () => '{bad json', setItem: () => { throw new Error('quota'); } } };
  try {
    assert.equal(readArcadeBest('gridiron-rush'), 0);
    assert.doesNotThrow(() => writeArcadeBest('gridiron-rush', 10));
  } finally {
    delete global.window;
  }
});
