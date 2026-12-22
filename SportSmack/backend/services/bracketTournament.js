const axios = require('axios');

const ESPN_SCOREBOARD = 'https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard';
const ROUND_POINTS = [10, 20, 40, 80, 160, 320];
const CACHE_TTL_MS = 60 * 1000;
const cache = new Map();

function tournamentStart(year) {
  const marchFirst = new Date(Date.UTC(year, 2, 1));
  const firstThursday = 1 + ((4 - marchFirst.getUTCDay() + 7) % 7);
  const thirdThursday = firstThursday + 14;
  return new Date(Date.UTC(year, 2, thirdThursday));
}

function getRound(date, year) {
  if (!date || !Number.isFinite(Date.parse(date))) return 0;
  const start = tournamentStart(year);
  const day = Math.floor((Date.parse(date) - start.getTime()) / 86400000);
  if (day < 0) return 0;
  if (day <= 1) return 1;
  if (day <= 4) return 2;
  if (day <= 8) return 3;
  if (day <= 10) return 4;
  if (day <= 16) return 5;
  return 6;
}

function normalizeEvent(event, year) {
  const competition = event.competitions?.[0];
  if (!competition) return null;
  const competitors = (competition.competitors || []).map(team => {
    const rawSeed = team.seed ?? team.rank?.current ?? team.rank ?? team.team?.seed;
    const numericSeed = Number(rawSeed);
    return {
    id: String(team.team?.id || team.id || ''),
    name: team.team?.displayName || team.team?.name || 'TBD',
    abbreviation: team.team?.abbreviation || '',
    seed: Number.isInteger(numericSeed) && numericSeed >= 1 && numericSeed <= 16 ? numericSeed : null,
    score: team.score ?? null,
    winner: Boolean(team.winner),
    record: team.records?.find(record => record.type === 'total')?.summary || null,
    logo: team.team?.logo || team.team?.logos?.[0]?.href || null
  };
  });
  const status = competition.status?.type || {};
  const venue = competition.venue || {};
  return {
    id: String(event.id),
    name: event.name || event.shortName || 'NCAA Tournament game',
    date: event.date || null,
    round: getRound(event.date, year),
    roundName: ['First Four', 'Round of 64', 'Round of 32', 'Sweet 16', 'Elite Eight', 'Final Four', 'Championship'][getRound(event.date, year)] || 'Tournament',
    status: status.detail || status.description || 'Scheduled',
    state: status.state || 'pre',
    completed: Boolean(status.completed),
    venue: venue.fullName || null,
    city: venue.address?.city || null,
    stateCode: venue.address?.state || null,
    broadcast: competition.broadcasts?.[0]?.names?.join(', ') || null,
    attendance: competition.attendance || null,
    competitors
  };
}

async function fetchTournament(year) {
  const cached = cache.get(year);
  if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) return cached.value;
  const response = await axios.get(ESPN_SCOREBOARD, {
    params: { dates: String(year), seasontype: 3, groups: 100, limit: 500 },
    timeout: 12000,
    headers: { Accept: 'application/json' }
  });
  const games = (response.data.events || [])
    .map(event => normalizeEvent(event, year))
    .filter(Boolean)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const teams = new Map();
  for (const game of games) for (const team of game.competitors) {
    if (team.id) teams.set(team.id, team);
  }
  const value = {
    season: year,
    provider: 'ESPN scoreboard feed',
    officialBracketReleased: games.some(game => game.competitors.length === 2 && game.competitors.every(team => team.seed)),
    lastUpdated: new Date().toISOString(),
    games,
    teams: [...teams.values()]
  };
  cache.set(year, { cachedAt: Date.now(), value });
  return value;
}

function scoreEntry(picks, games) {
  let score = 0;
  let correct = 0;
  let decided = 0;
  for (const game of games) {
    if (!game.completed) continue;
    const winner = game.competitors.find(team => team.winner);
    if (!winner) continue;
    decided += 1;
    if (String(picks?.[game.id] || '') === winner.id) {
      correct += 1;
      score += ROUND_POINTS[Math.max(0, game.round - 1)] || 0;
    }
  }
  return { score, correct, decided };
}

module.exports = { fetchTournament, scoreEntry, ROUND_POINTS, getRound };
