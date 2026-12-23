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
  const rosterNames = ['Avery Cole','Jordan Brooks','Casey Morgan','Riley Hayes','Drew Parker','Micah Stone','Evan Brooks','Noah Reed'];
  const positions = ['QB','RB','WR','WR','TE','OL','DL','DB'];
  const rosters = Object.fromEntries(teams.map(team => {
    const players = positions.map((position, index) => {
      const roll = nextRandom(rosterSeed); rosterSeed = roll.seed;
      const base = 66 + Math.floor(roll.value * 27);
      const attributes = position === 'QB' ? { armStrength: base + 2, accuracy: base, awareness: base - 1 } :
        position === 'RB' ? { speed: base + 3, vision: base, strength: base - 2 } :
        position === 'WR' ? { speed: base + 3, routeRunning: base, catching: base - 1 } :
        position === 'TE' ? { speed: base - 2, blocking: base + 2, catching: base } :
        position === 'OL' ? { blocking: base + 3, strength: base + 1, awareness: base - 2 } :
        position === 'DL' ? { passRush: base + 2, tackling: base + 1, strength: base } :
        { speed: base + 2, coverage: base + 1, tackling: base - 1 };
      const rating = Math.round(Object.values(attributes).reduce((sum, value) => sum + value, 0) / Object.keys(attributes).length);
      return { id: team.id + '-player-' + (index + 1), name: rosterNames[index], position, rating, level: Math.max(1, Math.floor(rating / 10)), xp: 0, skillPoints: 1, starter: index !== 3, development: 0, attributes };
    });
    return [team.id, players];
  }));
  const schedule = makeSchedule(teams.map(team => team.id), rosterSeed);
  return {
    schemaVersion: 2, rulesVersion: 2, careerId: `career-${seed >>> 0}`, seed: schedule.seed,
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
    const applies = focus === 'development' || (focus === 'offense' && ['QB', 'RB', 'WR', 'TE', 'OL'].includes(player.position)) || (focus === 'defense' && ['DL', 'DB'].includes(player.position));
    const xpTotal = (player.xp || 0) + (player.starter ? 30 : 18);
    const levelUps = Math.floor(xpTotal / 100);
    const attributes = applies ? Object.fromEntries(Object.entries(player.attributes || {}).map(([key, value], index) => [key, Math.min(99, value + (index === 0 ? 1 : 0))])) : player.attributes;
    const rating = attributes ? Math.round(Object.values(attributes).reduce((sum, value) => sum + value, 0) / Object.keys(attributes).length) : player.rating;
    return { ...player, attributes, rating: applies ? Math.min(99, Math.max(player.rating + 1, rating)) : player.rating, xp: xpTotal % 100, level: Math.min(99, (player.level || 1) + levelUps), skillPoints: (player.skillPoints || 0) + levelUps, development: applies ? player.development + 1 : player.development };
  });
  const updated = career.schedule.map(game => {
    if (game.week !== career.week || game.played) return game;
    const result = simulateScore(seed); seed = result.seed;
    if (result.homeScore === result.awayScore) result.homeScore += 3;
    const userGame = game.home === career.userTeamId || game.away === career.userTeamId;
    if (userGame) {
      const starters = trained.filter(player => player.starter !== false);
      const avg = starters.reduce((sum, player) => sum + player.rating, 0) / Math.max(1, starters.length);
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
  const rosters = Object.fromEntries(Object.entries(career.rosters).map(([teamId, players]) => [teamId, players.map(player => {
    const growth = player.development > 3 ? 2 : 1;
    const attributes = player.attributes ? Object.fromEntries(Object.entries(player.attributes).map(([key, value]) => [key, Math.min(99, value + growth)])) : player.attributes;
    const rating = Math.min(99, player.rating + growth);
    return { ...player, attributes, rating, level: Math.max(player.level || 1, Math.floor(rating / 10)), development: 0 };
  })]));
  return { ...career, season: career.season + 1, phase: 'regular-season', week: 1, seed: schedule.seed, schedule: schedule.games, playoffs: [], championId: null, rosters, weeklyDecisions: [] };
}


function trainPlayerAttribute(career, playerId, attribute) {
  const roster = career?.rosters?.[career.userTeamId] || [];
  const player = roster.find(item => item.id === playerId);
  if (!player) throw new TypeError('Choose a player on your roster.');
  if (!player.attributes || !Object.prototype.hasOwnProperty.call(player.attributes, attribute)) throw new TypeError('Choose a valid player attribute.');
  if ((player.skillPoints || 0) < 1) throw new Error('This player needs another level-up before training an attribute.');
  if (player.attributes[attribute] >= 99) throw new Error('That attribute is already maxed out.');
  const attributes = { ...player.attributes, [attribute]: Math.min(99, player.attributes[attribute] + 2) };
  const rating = Math.round(Object.values(attributes).reduce((sum, value) => sum + value, 0) / Object.keys(attributes).length);
  return { ...career, rosters: { ...career.rosters, [career.userTeamId]: roster.map(item => item.id === playerId ? { ...item, attributes, rating, skillPoints: item.skillPoints - 1 } : item) } };
}

function setPlayerStarter(career, playerId, starter) {
  const roster = career?.rosters?.[career.userTeamId] || [];
  const player = roster.find(item => item.id === playerId);
  if (!player) throw new TypeError('Choose a player on your roster.');
  if (!starter && roster.filter(item => item.position === player.position && item.starter !== false).length <= 1) throw new Error('Keep at least one starter at every position.');
  return { ...career, rosters: { ...career.rosters, [career.userTeamId]: roster.map(item => item.position !== player.position ? item : { ...item, starter: item.id === playerId ? starter : (starter ? false : item.starter) }) } };
}

module.exports = { createCareer, standingsFor, advanceWeek, playPlayoffRound, setPlayerStarter, startNextSeason, trainPlayerAttribute };
