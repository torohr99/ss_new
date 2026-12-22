const express = require('express');
const crypto = require('crypto');
const prisma = require('../lib/prisma');
const authenticateToken = require('../middleware/auth');
const safeErrorMetadata = require('../lib/safeErrorMetadata');
const { fetchTournament, scoreEntry } = require('../services/bracketTournament');

const router = express.Router();
const seasonForNow = () => {
  const now = new Date();
  return now.getUTCMonth() >= 9 ? now.getUTCFullYear() + 1 : now.getUTCFullYear();
};
const makeInviteCode = () => crypto.randomBytes(5).toString('hex').toUpperCase();

router.get('/tournament/:season', authenticateToken, async (req, res) => {
  const season = Number(req.params.season);
  if (!Number.isInteger(season) || season < 2024 || season > 2100) {
    return res.status(400).json({ error: 'Invalid tournament season.' });
  }
  try {
    const tournament = await fetchTournament(season);
    res.set('Cache-Control', 'private, max-age=60');
    res.json(tournament);
  } catch (error) {
    console.error('Bracket tournament feed failed:', safeErrorMetadata(error));
    res.status(503).json({
      error: 'The tournament feed is temporarily unavailable.',
      season,
      provider: 'ESPN scoreboard feed'
    });
  }
});

router.get('/leagues', authenticateToken, async (req, res) => {
  try {
    const season = Number(req.query.season) || seasonForNow();
    const leagues = await prisma.bracketLeague.findMany({
      where: {
        OR: [
          { ownerId: req.user.id },
          { picks: { some: { userId: req.user.id } } }
        ]
      },
      include: {
        owner: { select: { id: true, username: true } },
        picks: {
          where: { bracketData: { contains: `"season":${season}` } },
          select: {
            id: true, userId: true, score: true, bracketData: true,
            user: { select: { id: true, username: true } }
          }
        },
        _count: { select: { picks: true } }
      },
      orderBy: { createdAt: 'desc' },
      take: 50
    });
    res.json(leagues.map(league => ({
      id: league.id, name: league.name, owner: league.owner,
      isPrivate: league.isPrivate, inviteCode: league.ownerId === req.user.id ? league.passcode : undefined,
      members: league.picks.length, myEntry: league.picks.find(pick => pick.userId === req.user.id) || null,
      standings: league.picks.map(pick => ({ userId: pick.userId, username: pick.user.username, score: pick.score }))
        .sort((a, b) => b.score - a.score)
    })));
  } catch (error) {
    console.error('Bracket leagues fetch failed:', safeErrorMetadata(error));
    res.status(500).json({ error: 'Unable to load bracket leagues.' });
  }
});

router.post('/leagues', authenticateToken, async (req, res) => {
  const name = String(req.body?.name || '').trim();
  const season = Number(req.body?.season) || seasonForNow();
  if (name.length < 3 || name.length > 48) return res.status(400).json({ error: 'League names must be 3–48 characters.' });
  if (!Number.isInteger(season) || season < 2024 || season > 2100) return res.status(400).json({ error: 'Invalid season.' });
  try {
    const inviteCode = makeInviteCode();
    const league = await prisma.$transaction(async tx => {
      const created = await tx.bracketLeague.create({
        data: { name, ownerId: req.user.id, isPrivate: true, passcode: inviteCode }
      });
      await tx.bracketPick.create({
        data: {
          leagueId: created.id, userId: req.user.id,
          bracketData: JSON.stringify({ season, picks: {}, submitted: false, championshipScore: null })
        }
      });
      return created;
    });
    res.status(201).json({ id: league.id, name: league.name, inviteCode, season });
  } catch (error) {
    console.error('Bracket league create failed:', safeErrorMetadata(error));
    res.status(500).json({ error: 'Unable to create bracket league.' });
  }
});

router.post('/leagues/join', authenticateToken, async (req, res) => {
  const leagueId = String(req.body?.leagueId || '').trim();
  const inviteCode = String(req.body?.inviteCode || '').trim().toUpperCase();
  const season = Number(req.body?.season) || seasonForNow();
  if (!leagueId || !inviteCode) return res.status(400).json({ error: 'League ID and invite code are required.' });
  try {
    if (!Number.isInteger(season) || season < 2024 || season > 2100) {
      return res.status(400).json({ error: 'Invalid tournament season.' });
    }
    const league = await prisma.bracketLeague.findUnique({ where: { id: leagueId } });
    if (!league || !league.isPrivate || !league.passcode || league.passcode !== inviteCode) {
      return res.status(404).json({ error: 'League or invite code not found.' });
    }
    const ownerEntry = await prisma.bracketPick.findFirst({ where: { leagueId, userId: league.ownerId } });
    let leagueSeason = null;
    try { leagueSeason = Number(JSON.parse(ownerEntry?.bracketData || '{}').season); } catch {}
    if (leagueSeason && leagueSeason !== season) {
      return res.status(409).json({ error: `This league is for the ${leagueSeason} tournament.` });
    }
    const existing = await prisma.bracketPick.findFirst({ where: { leagueId, userId: req.user.id } });
    if (existing) return res.json({ success: true, alreadyMember: true });
    const memberCount = await prisma.bracketPick.count({ where: { leagueId } });
    if (memberCount >= 25) return res.status(409).json({ error: 'This bracket league has reached its 25-member limit.' });
    await prisma.bracketPick.create({
      data: {
        leagueId, userId: req.user.id,
        bracketData: JSON.stringify({ season, picks: {}, submitted: false, championshipScore: null })
      }
    });
    res.status(201).json({ success: true });
  } catch (error) {
    console.error('Bracket league join failed:', safeErrorMetadata(error));
    res.status(500).json({ error: 'Unable to join bracket league.' });
  }
});

router.get('/leagues/:id', authenticateToken, async (req, res) => {
  try {
    const league = await prisma.bracketLeague.findUnique({
      where: { id: req.params.id },
      include: {
        owner: { select: { id: true, username: true } },
        picks: { include: { user: { select: { id: true, username: true } } } }
      }
    });
    if (!league) return res.status(404).json({ error: 'League not found.' });
    const myEntry = league.picks.find(pick => pick.userId === req.user.id);
    if (!myEntry) return res.status(403).json({ error: 'Join this private league to view it.' });
    const entries = league.picks.map(pick => {
      let data = {};
      try { data = JSON.parse(pick.bracketData || '{}'); } catch {}
      return {
        id: pick.id, userId: pick.userId, username: pick.user.username,
        score: pick.score, submitted: Boolean(data.submitted),
        pickCount: Object.keys(data.picks || {}).length,
        championshipScore: Number.isInteger(data.championshipScore) ? data.championshipScore : null,
        isMine: pick.userId === req.user.id
      };
    });
    const season = (() => { try { return Number(JSON.parse(myEntry.bracketData || '{}').season); } catch { return seasonForNow(); } })();
    let actualChampionshipTotal = null;
    try {
      const tournament = await fetchTournament(season);
      const finalGame = tournament.games.find(game => game.round === 6 && game.completed && game.competitors.length === 2);
      if (finalGame) actualChampionshipTotal = finalGame.competitors.reduce((sum, team) => sum + (Number(team.score) || 0), 0);
    } catch {}
    entries.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (actualChampionshipTotal !== null) {
        const deltaA = a.championshipScore === null ? Number.POSITIVE_INFINITY : Math.abs(a.championshipScore - actualChampionshipTotal);
        const deltaB = b.championshipScore === null ? Number.POSITIVE_INFINITY : Math.abs(b.championshipScore - actualChampionshipTotal);
        if (deltaA !== deltaB) return deltaA - deltaB;
      }
      return a.username.localeCompare(b.username);
    });
    res.json({
      id: league.id, name: league.name, owner: league.owner,
      inviteCode: league.ownerId === req.user.id ? league.passcode : undefined,
      standings: entries, myEntry: myEntry.bracketData
    });
  } catch (error) {
    console.error('Bracket league fetch failed:', safeErrorMetadata(error));
    res.status(500).json({ error: 'Unable to load bracket league.' });
  }
});

router.put('/leagues/:id/entry', authenticateToken, async (req, res) => {
  const season = Number(req.body?.season);
  const picks = req.body?.picks;
  const submitted = Boolean(req.body?.submitted);
  const championshipScore = req.body?.championshipScore == null ? null : Number(req.body.championshipScore);
  if (!Number.isInteger(season) || !picks || typeof picks !== 'object' || Array.isArray(picks) ||
      Object.keys(picks).length > 63 ||
      Object.entries(picks).some(([gameId, teamId]) => !/^\d+$/.test(gameId) || typeof teamId !== 'string' || teamId.length > 32)) {
    return res.status(400).json({ error: 'Invalid bracket picks.' });
  }
  if (championshipScore !== null && (!Number.isInteger(championshipScore) || championshipScore < 0 || championshipScore > 300)) {
    return res.status(400).json({ error: 'Championship score must be between 0 and 300.' });
  }
  try {
    const entry = await prisma.bracketPick.findFirst({ where: { leagueId: req.params.id, userId: req.user.id } });
    if (!entry) return res.status(404).json({ error: 'Join this league before saving a bracket.' });
    const current = JSON.parse(entry.bracketData || '{}');
    if (current.submitted) return res.status(409).json({ error: 'Submitted brackets are locked.' });
    const tournament = await fetchTournament(season);
    const firstTip = tournament.games.map(game => Date.parse(game.date)).filter(Number.isFinite).sort((a, b) => a - b)[0];
    if (!firstTip) return res.status(409).json({ error: 'The official tournament schedule is not available yet.' });
    if (Date.now() >= firstTip) return res.status(409).json({ error: 'Bracket picks are locked after the first tournament game begins.' });
    const pickableGames = tournament.games.filter(game =>
      game.competitors.length === 2 && game.competitors.every(team => team.id)
    );
    const gameById = new Map(pickableGames.map(game => [game.id, game]));
    if (Object.entries(picks).some(([gameId, teamId]) =>
      !gameById.has(gameId) || !gameById.get(gameId).competitors.some(team => team.id === teamId)
    )) {
      return res.status(400).json({ error: 'A pick must select one of the two teams in that tournament matchup.' });
    }
    if (submitted) {
      if (pickableGames.length < 63) {
        return res.status(409).json({ error: 'The complete official tournament bracket is not available yet. You can save a draft and submit once all matchups are published.' });
      }
      if (Object.keys(picks).length !== pickableGames.length) {
        return res.status(400).json({ error: 'Complete every tournament matchup before submitting your bracket.' });
      }
    }
    const updated = await prisma.bracketPick.update({
      where: { id: entry.id },
      data: { bracketData: JSON.stringify({ season, picks, submitted, championshipScore }) }
    });
    res.json({ success: true, id: updated.id, submitted, pickCount: Object.keys(picks).length });
  } catch (error) {
    console.error('Bracket entry save failed:', safeErrorMetadata(error));
    res.status(503).json({ error: error.message?.includes('temporarily unavailable') ? error.message : 'Unable to save bracket entry.' });
  }
});

router.post('/admin/sync/:season', authenticateToken, async (req, res) => {
  try {
    const requester = await prisma.user.findUnique({ where: { id: req.user.id }, select: { role: true } });
    if (requester?.role !== 'ADMIN') return res.status(403).json({ error: 'Administrator access required.' });
    const season = Number(req.params.season);
    if (!Number.isInteger(season) || season < 2024 || season > 2100) {
      return res.status(400).json({ error: 'Invalid tournament season.' });
    }
    const tournament = await fetchTournament(season);
    const completed = tournament.games.filter(game => game.completed && game.competitors.some(team => team.winner));
    let updatedEntries = 0;
    const entries = await prisma.bracketPick.findMany();
    for (const entry of entries) {
      let data;
      try { data = JSON.parse(entry.bracketData || '{}'); } catch { continue; }
      if (Number(data.season) !== season) continue;
      const result = scoreEntry(data.picks || {}, completed);
      await prisma.bracketPick.update({ where: { id: entry.id }, data: { score: result.score } });
      updatedEntries += 1;
    }
    res.json({ season, games: tournament.games.length, completedGames: completed.length, updatedEntries });
  } catch (error) {
    console.error('Bracket result sync failed:', safeErrorMetadata(error));
    res.status(503).json({ error: 'Unable to sync tournament results.' });
  }
});

module.exports = router;
