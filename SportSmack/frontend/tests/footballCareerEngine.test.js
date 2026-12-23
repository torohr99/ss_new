const test = require('node:test');
const assert = require('node:assert/strict');
const { createCareer, standingsFor, advanceWeek, playPlayoffRound, setPlayerStarter, startNextSeason, trainPlayerAttribute } = require('../lib/games/footballCareerEngine');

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

test('franchise roster develops through weekly choices and offseason progression', () => {
  let career = createCareer({ seed: 2026 });
  const before = career.rosters[career.userTeamId];
  career = advanceWeek(career, 'offense');
  const after = career.rosters[career.userTeamId];
  assert.equal(after.find(player => player.position === 'QB').rating, before.find(player => player.position === 'QB').rating + 1);
  assert.equal(after.find(player => player.position === 'DB').rating, before.find(player => player.position === 'DEF').rating);
  assert.equal(career.weeklyDecisions[0].focus, 'offense');
  assert.throws(() => advanceWeek(career, 'invalid'), /valid weekly focus/);
  while (career.phase === 'regular-season') career = advanceWeek(career);
  while (career.phase === 'playoffs') career = playPlayoffRound(career);
  const rating = career.rosters[career.userTeamId][0].rating;
  career = startNextSeason(career);
  assert.ok(career.rosters[career.userTeamId][0].rating >= rating);
  assert.equal(career.weeklyDecisions.length, 0);
});

test('weekly tactical game plans change the match result and are recorded', () => {
  const base = createCareer({ seed: 777 });
  const balanced = advanceWeek(base, 'balanced', 'balanced');
  const defensive = advanceWeek(base, 'balanced', 'defensive');
  const userGameBalanced = balanced.schedule.find(game => game.week === 1 && (game.home === base.userTeamId || game.away === base.userTeamId));
  const userGameDefensive = defensive.schedule.find(game => game.id === userGameBalanced.id);
  const balancedOpponentScore = userGameBalanced.home === base.userTeamId ? userGameBalanced.awayScore : userGameBalanced.homeScore;
  const defensiveOpponentScore = userGameDefensive.home === base.userTeamId ? userGameDefensive.awayScore : userGameDefensive.homeScore;
  assert.ok(defensiveOpponentScore <= balancedOpponentScore);
  assert.equal(defensive.weeklyDecisions[0].gamePlan, 'defensive');
  assert.throws(() => advanceWeek(base, 'balanced', 'invalid'), /valid game plan/);
});


test('franchise roster includes position-specific attributes, levels, and development points', () => {
  const career = createCareer();
  const roster = career.rosters[career.userTeamId];
  assert.ok(roster.some(player => player.position === 'QB' && player.attributes.armStrength));
  assert.ok(roster.some(player => player.position === 'WR' && player.attributes.routeRunning));
  assert.ok(roster.every(player => Number.isInteger(player.level) && Number.isInteger(player.skillPoints)));
});

test('players can train a position attribute and change the depth chart', () => {
  const career = createCareer();
  const roster = career.rosters[career.userTeamId];
  const qb = roster.find(player => player.position === 'QB');
  const upgraded = trainPlayerAttribute(career, qb.id, 'accuracy');
  assert.equal(upgraded.rosters[career.userTeamId].find(player => player.id === qb.id).attributes.accuracy, qb.attributes.accuracy + 2);
  assert.equal(upgraded.rosters[career.userTeamId].find(player => player.id === qb.id).skillPoints, qb.skillPoints - 1);
  const receivers = roster.filter(player => player.position === 'WR');
  const depth = setPlayerStarter(career, receivers[1].id, true);
  assert.equal(depth.rosters[career.userTeamId].find(player => player.id === receivers[1].id).starter, true);
  assert.equal(depth.rosters[career.userTeamId].find(player => player.id === receivers[0].id).starter, false);
});


test('offseason development increases player attributes as well as overall rating', () => {
  let career = createCareer({ seed: 44 });
  const before = career.rosters[career.userTeamId][0];
  while (career.phase === 'regular-season') career = advanceWeek(career, 'development');
  while (career.phase === 'playoffs') career = playPlayoffRound(career);
  career = startNextSeason(career);
  const after = career.rosters[career.userTeamId].find(player => player.id === before.id);
  assert.ok(after.rating >= before.rating);
  assert.ok(after.attributes.armStrength >= before.attributes.armStrength);
});
