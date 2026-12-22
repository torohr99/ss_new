const test = require('node:test');
const assert = require('node:assert/strict');
const { createCareer, standingsFor, advanceWeek, playPlayoffRound, startNextSeason } = require('../lib/games/footballCareerEngine');

function finishSeason(career) {
  while (career.phase === 'regular-season') career = advanceWeek(career);
  while (career.phase === 'playoffs') career = playPlayoffRound(career);
  return career;
}

test('career can complete ten seasons without reload or persistence', () => {
  let career = createCareer({ seed: 42 });
  for (let season = 1; season <= 10; season += 1) {
    career = finishSeason(career);
    assert.equal(career.phase, 'offseason');
    assert.equal(career.season, season);
    assert.equal(career.careerHistory.length, season);
    if (season < 10) career = startNextSeason(career);
  }
  assert.equal(career.careerHistory.length, 10);
});

test('schedule is balanced and standings account for every completed game', () => {
  const career = createCareer({ seed: 7 });
  assert.equal(career.schedule.length, 56);
  assert.equal(new Set(career.schedule.map(game => game.id)).size, 56);
  let current = career;
  for (let i = 0; i < 14; i += 1) current = advanceWeek(current);
  const standings = standingsFor(current);
  assert.equal(standings.length, 8);
  assert.equal(standings.reduce((sum, team) => sum + team.wins + team.losses, 0), 112);
});

test('invalid transitions are rejected', () => {
  const career = createCareer();
  assert.throws(() => playPlayoffRound(career), /playoffs are not active/);
  assert.throws(() => startNextSeason(career), /championship/);
  assert.throws(() => createCareer({ teamId: 'unknown' }), /Choose a team/);
});

test('same seed produces identical multi-season results', () => {
  const a = finishSeason(createCareer({ seed: 123 }));
  const b = finishSeason(createCareer({ seed: 123 }));
  assert.deepEqual(a, b);
});
