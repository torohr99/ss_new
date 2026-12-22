const prisma = require('../lib/prisma');
const { fetchTournament, scoreEntry } = require('./bracketTournament');

let timer = null;
let inFlight = false;

function activeSeason() {
  const now = new Date();
  const month = now.getUTCMonth();
  return month >= 2 && month <= 3 ? now.getUTCFullYear() : null;
}

async function syncBracketScores() {
  if (inFlight) return;
  const season = activeSeason();
  if (!season) return;
  inFlight = true;
  try {
    const tournament = await fetchTournament(season);
    if (!tournament.games.length) return;
    const entries = await prisma.bracketPick.findMany({
      where: { bracketData: { contains: `"season":${season}` } },
      select: { id: true, bracketData: true }
    });
    for (const entry of entries) {
      let data;
      try { data = JSON.parse(entry.bracketData || '{}'); } catch { continue; }
      const result = scoreEntry(data.picks || {}, tournament.games);
      if (result.score !== undefined) {
        await prisma.bracketPick.update({
          where: { id: entry.id },
          data: { score: result.score }
        });
      }
    }
    console.log('Bracket scoring sync completed.', {
      season, games: tournament.games.length, entries: entries.length
    });
  } catch (error) {
    console.error('Bracket scoring sync failed:', error.message || error);
  } finally {
    inFlight = false;
  }
}

function startBracketScheduler() {
  if (timer) return;
  syncBracketScores();
  timer = setInterval(syncBracketScores, 15 * 60 * 1000);
  if (typeof timer.unref === 'function') timer.unref();
}

function stopBracketScheduler() {
  if (timer) clearInterval(timer);
  timer = null;
  return Promise.resolve();
}

module.exports = { startBracketScheduler, stopBracketScheduler, syncBracketScores };
