const TEAM_NAMES = ['Lake City Lions', 'Metro Knights', 'Riverhawks', 'Summit Wolves', 'Coastal Sharks', 'Capital Comets', 'Iron Valley Forge', 'Desert Scorpions'];

function nextRandom(seed) {
  let value = (seed >>> 0) || 1;
  value ^= value << 13; value ^= value >>> 17; value ^= value << 5;
  return { seed: value >>> 0, value: (value >>> 0) / 4294967296 };
}

function makeSchedule(teamIds, seed) {
  const rotation = [...teamIds];
  const games = [];
  let week = 1;
  for (let round = 0; round < rotation.length - 1; round += 1) {
    const pairings = [];
    for (let i = 0; i < rotation.length / 2; i += 1) {
      const home = rotation[i];
      const away = rotation[rotation.length - 1 - i];
      pairings.push({ id: `s${round + 1}-g${i + 1}`, week, home, away, played: false, homeScore: null, awayScore: null });
    }
    games.push(...pairings);
    const fixed = rotation[0];
    const rest = rotation.slice(1);
    rest.unshift(rest.pop());
    rotation.splice(0, rotation.length, fixed, ...rest);
    week += 1;
  }
  const firstHalf = games.map((game, index) => ({
    ...game,
    id: `s${Math.floor(index / (teamIds.length / 2)) + 1}-g${index % (teamIds.length / 2) + 1}`
  }));
  const secondHalf = firstHalf.map((game, index) => ({
    ...game, id: `s2-${game.id}`, week: game.week + teamIds.length - 1,
    home: game.away, away: game.home, played: false, homeScore: null, awayScore: null
  }));
  return { games: [...firstHalf, ...secondHalf], seed };
}

function standingsFor(career) {
  const rows = career.teams.map(team => ({ ...team, wins: 0, losses: 0, pointsFor: 0, pointsAgainst: 0 }));
  const byId = new Map(rows.map(row => [row.id, row]));
  for (const game of career.schedule) {
    if (!game.played) continue;
    const home = byId.get(game.home); const away = byId.get(game.away);
    home.pointsFor += game.homeScore; home.pointsAgainst += game.awayScore;
    away.pointsFor += game.awayScore; away.pointsAgainst += game.homeScore;
    if (game.homeScore > game.awayScore) { home.wins += 1; away.losses += 1; }
    else if (game.awayScore > game.homeScore) { away.wins += 1; home.losses += 1; }
  }
  return rows.sort((a, b) => b.wins - a.wins || (b.pointsFor - b.pointsAgainst) - (a.pointsFor - a.pointsAgainst) || b.pointsFor - a.pointsFor || a.name.localeCompare(b.name));
}

function simulateScore(seed) {
  let next = nextRandom(seed); const first = 10 + Math.floor(next.value * 25);
  next = nextRandom(next.seed); const second = 10 + Math.floor(next.value * 25);
  return { seed: next.seed, homeScore: Math.round(first / 3) * 3, awayScore: Math.round(second / 3) * 3 };
}

function createCareer({ teamId = 'team-1', seed = 20261222 } = {}) {
  const teams = TEAM_NAMES.map((name, index) => ({ id: `team-${index + 1}`, name }));
  if (!teams.some(team => team.id === teamId)) throw new TypeError('Choose a team in this league.');
  let rosterSeed = seed >>> 0;
  const rosters = Object.fromEntries(teams.map(team => {
    const players = ['QB', 'RB', 'WR', 'DEF'].map((position, index) => {
      const roll = nextRandom(rosterSeed); rosterSeed = roll.seed;
      return { id: `${team.id}-${position}`, name: [ 'Avery Cole', 'Jordan Brooks', 'Casey Morgan', 'Riley Hayes' ][index], position, rating: 68 + Math.floor(roll.value * 25), development: 0 };
    });
    return [team.id, players];
  }));
  const schedule = makeSchedule(teams.map(team => team.id), rosterSeed);
  return {
    schemaVersion: 1, rulesVersion: 1, careerId: `career-${seed >>> 0}`, seed: schedule.seed,
    season: 1, phase: 'regular-season', week: 1, userTeamId: teamId, teams,
    schedule: schedule.games, playoffs: [], championId: null, careerHistory: [], rosters, trainingFocus: 'balanced', weeklyDecisions: []
  };
}

function advanceWeek(career, focus = 'balanced', gamePlan = 'balanced') {
  if (!career || career.phase !== 'regular-season') throw new TypeError('The regular season is not active.');
  const weekGames = career.schedule.filter(game => game.week === career.week);
  if (!weekGames.length) throw new Error('No games found for this week.');
  if (!['balanced', 'offense', 'defense', 'development'].includes(focus)) throw new TypeError('Choose a valid weekly focus.');
  if (!['balanced', 'aerial', 'ground', 'defensive'].includes(gamePlan)) throw new TypeError('Choose a valid game plan.');
  let seed = career.seed;
  const userRoster = career.rosters[career.userTeamId] || [];
  const trained = userRoster.map(player => {
    const applies = focus === 'development' || (focus === 'offense' && ['QB', 'RB', 'WR'].includes(player.position)) || (focus === 'defense' && player.position === 'DEF');
    return applies ? { ...player, rating: Math.min(99, player.rating + 1), development: player.development + 1 } : player;
  });
  const updated = career.schedule.map(game => {
    if (game.week !== career.week || game.played) return game;
    const result = simulateScore(seed); seed = result.seed;
    if (result.homeScore === result.awayScore) result.homeScore += 3;
    const userGame = game.home === career.userTeamId || game.away === career.userTeamId;
    if (userGame) {
      const avg = trained.reduce((sum, player) => sum + player.rating, 0) / Math.max(1, trained.length);
      const rosterBonus = Math.round((avg - 80) / 8);
      const offenseBonus = gamePlan === 'aerial' ? 5 : gamePlan === 'ground' ? 3 : 0;
      const defenseBonus = gamePlan === 'defensive' ? 4 : 0;
      if (game.home === career.userTeamId) {
        result.homeScore = Math.max(0, result.homeScore + rosterBonus + offenseBonus);
        result.awayScore = Math.max(0, result.awayScore - defenseBonus);
      } else {
        result.awayScore = Math.max(0, result.awayScore + rosterBonus + offenseBonus);
        result.homeScore = Math.max(0, result.homeScore - defenseBonus);
      }
      if (result.homeScore === result.awayScore) result.homeScore += 3;
    }
    return { ...game, ...result, played: true };
  });
  const next = { ...career, seed, schedule: updated, rosters: { ...career.rosters, [career.userTeamId]: trained }, trainingFocus: focus, weeklyDecisions: [...career.weeklyDecisions, { season: career.season, week: career.week, focus, gamePlan }] };
  const finalWeek = Math.max(...updated.map(game => game.week));
  if (career.week >= finalWeek) {
    const standings = standingsFor(next);
    return { ...next, phase: 'playoffs', week: career.week, playoffs: [{ round: 'semifinals', games: [
      { id: 'p1', home: standings[0].id, away: standings[3].id, played: false },
      { id: 'p2', home: standings[1].id, away: standings[2].id, played: false }
    ] }], standings };
  }
  return { ...next, week: career.week + 1 };
}

function playPlayoffRound(career) {
  if (!career || career.phase !== 'playoffs') throw new TypeError('The playoffs are not active.');
  const round = career.playoffs[career.playoffs.length - 1];
  if (round.games.every(game => game.played)) throw new Error('This playoff round is already complete.');
  let seed = career.seed;
  const games = round.games.map(game => {
    const result = simulateScore(seed); seed = result.seed;
    if (result.homeScore === result.awayScore) result.homeScore += 3;
    return { ...game, ...result, played: true, winner: result.homeScore > result.awayScore ? game.home : game.away };
  });
  const winners = games.map(game => game.winner);
  const next = { ...career, seed, playoffs: [...career.playoffs.slice(0, -1), { ...round, games }] };
  if (round.round === 'semifinals') {
    return { ...next, playoffs: [...next.playoffs, { round: 'championship', games: [{ id: 'final', home: winners[0], away: winners[1], played: false }] }] };
  }
  return { ...next, phase: 'offseason', championId: winners[0], careerHistory: [...career.careerHistory, { season: career.season, championId: winners[0], userTeamId: career.userTeamId, userFinish: standingsFor(career).findIndex(team => team.id === career.userTeamId) + 1 }] };
}

function startNextSeason(career) {
  if (!career || career.phase !== 'offseason') throw new TypeError('Complete the championship before starting the offseason.');
  const schedule = makeSchedule(career.teams.map(team => team.id), career.seed);
  const rosters = Object.fromEntries(Object.entries(career.rosters).map(([teamId, players]) => [teamId, players.map(player => ({ ...player, rating: Math.min(99, player.rating + (player.development > 3 ? 2 : 1)), development: 0 }))]));
  return { ...career, season: career.season + 1, phase: 'regular-season', week: 1, seed: schedule.seed, schedule: schedule.games, playoffs: [], championId: null, rosters, weeklyDecisions: [] };
}

module.exports = { createCareer, standingsFor, advanceWeek, playPlayoffRound, startNextSeason };
