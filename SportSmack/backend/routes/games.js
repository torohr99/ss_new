const express = require('express');
const prisma = require('../lib/prisma');
const authenticateToken = require('../middleware/auth');
const safeErrorMetadata = require('../lib/safeErrorMetadata');
const { writeLimiter } = require('../middleware/rateLimits');

const router = express.Router();
const GAME_KEYS = new Set([
  'football-franchise',
  'gridiron-rush',
  'basketball',
  'baseball',
  'soccer',
  'hockey',
  'trivia'
]);
const MAX_STATE_BYTES = 64 * 1024;
const MAX_ACTIVE_SAVES_PER_GAME = 3;
const MAX_SCHEMA_VERSION = 10;

function validKey(value) {
  return typeof value === 'string' && /^[a-z0-9-]{2,40}$/.test(value);
}


function validSaveState(gameKey, schemaVersion, state) {
  if (!state || typeof state !== 'object' || Array.isArray(state) || state.schemaVersion !== schemaVersion) return false;
  if (gameKey === 'football-franchise') {
    if (schemaVersion !== 2 || !Number.isInteger(state.season) || state.season < 1 || state.season > 9999 ||
        !Number.isInteger(state.week) || state.week < 1 || state.week > 100 ||
        !Array.isArray(state.teams) || state.teams.length < 2 || state.teams.length > 32 ||
        !Array.isArray(state.schedule) || state.schedule.length > 1024 ||
        !state.rosters || typeof state.rosters !== 'object' || Array.isArray(state.rosters)) return false;
    const teamIds = new Set(state.teams.map(team => team?.id).filter(id => typeof id === 'string'));
    if (teamIds.size !== state.teams.length || !teamIds.has(state.userTeamId)) return false;
    return state.schedule.every(game => game && typeof game.id === 'string' && Number.isInteger(game.week) &&
      game.week >= 1 && game.week <= 100 && teamIds.has(game.home) && teamIds.has(game.away));
  }
  if (gameKey === 'gridiron-rush') {
    return schemaVersion === 1 && Array.isArray(state.offensePlayers) && state.offensePlayers.length <= 40 &&
      Array.isArray(state.defensePlayers) && state.defensePlayers.length <= 40 &&
      state.offensePlayers.every(player => player && typeof player.id === 'string') &&
      state.defensePlayers.every(player => player && typeof player.id === 'string') &&
      Number.isFinite(state.bestScore) && state.bestScore >= 0 && state.bestScore <= 1_000_000_000;
  }
  return schemaVersion === 1 && Array.isArray(state.roster) && state.roster.length <= 40 &&
    state.roster.every(player => player && typeof player.id === 'string') &&
    Number.isFinite(state.bestResult) && state.bestResult >= 0 && state.bestResult <= 1_000_000_000;
}

function serializeSave(save) {
  return {
    id: save.id,
    gameKey: save.gameKey,
    slotKey: save.slotKey,
    schemaVersion: save.schemaVersion,
    revision: save.revision,
    state: save.state,
    stateBytes: save.stateBytes,
    createdAt: save.createdAt,
    updatedAt: save.updatedAt
  };
}

router.use(authenticateToken);

router.get('/saves/:gameKey', async (req, res) => {
  const { gameKey } = req.params;
  if (!GAME_KEYS.has(gameKey)) return res.status(400).json({ error: 'Unsupported game.' });
  try {
    const saves = await prisma.gameSave.findMany({
      where: { userId: req.user.id, gameKey, archivedAt: null },
      orderBy: { updatedAt: 'desc' },
      take: MAX_ACTIVE_SAVES_PER_GAME
    });
    return res.json({ saves: saves.map(serializeSave) });
  } catch (error) {
    console.error('Game save list failed:', safeErrorMetadata(error));
    return res.status(500).json({ error: 'Unable to load game saves.' });
  }
});

router.get('/saves/:gameKey/:slotKey', async (req, res) => {
  const { gameKey, slotKey } = req.params;
  if (!GAME_KEYS.has(gameKey) || !validKey(slotKey)) return res.status(400).json({ error: 'Invalid game or save slot.' });
  try {
    const save = await prisma.gameSave.findFirst({
      where: { userId: req.user.id, gameKey, slotKey, archivedAt: null }
    });
    if (!save) return res.status(404).json({ error: 'Save not found.' });
    return res.json({ save: serializeSave(save) });
  } catch (error) {
    console.error('Game save fetch failed:', safeErrorMetadata(error));
    return res.status(500).json({ error: 'Unable to load game save.' });
  }
});

router.put('/saves/:gameKey/:slotKey', writeLimiter, async (req, res) => {
  const { gameKey, slotKey } = req.params;
  const { state, schemaVersion = 1, expectedRevision } = req.body || {};
  if (!GAME_KEYS.has(gameKey) || !validKey(slotKey)) return res.status(400).json({ error: 'Invalid game or save slot.' });
  if (!Number.isInteger(schemaVersion) || schemaVersion < 1 || schemaVersion > MAX_SCHEMA_VERSION) {
    return res.status(400).json({ error: 'Unsupported save schema version.' });
  }
  if (!Number.isInteger(expectedRevision) || expectedRevision < 0) {
    return res.status(400).json({ error: 'A valid expectedRevision is required.' });
  }
  if (!validSaveState(gameKey, schemaVersion, state)) {
    return res.status(400).json({ error: 'Save state does not match the supported game schema.' });
  }
  let stateBytes;
  try {
    stateBytes = Buffer.byteLength(JSON.stringify(state), 'utf8');
  } catch {
    return res.status(400).json({ error: 'Save state is not valid JSON.' });
  }
  if (stateBytes > MAX_STATE_BYTES) return res.status(413).json({ error: 'Save is too large. Maximum size is 64 KiB.' });

  try {
    const where = { userId: req.user.id, gameKey, slotKey, archivedAt: null };
    const existing = await prisma.gameSave.findFirst({ where });
    if (!existing) {
      if (expectedRevision !== 0) return res.status(409).json({ error: 'Save does not exist at the expected revision.', conflict: true, currentRevision: null });
      const creation = await prisma.$transaction(async tx => {
        const concurrentActive = await tx.gameSave.findFirst({ where });
        if (concurrentActive) return { conflict: true, currentRevision: concurrentActive.revision };
        const archived = await tx.gameSave.findFirst({
          where: { userId: req.user.id, gameKey, slotKey, archivedAt: { not: null } }
        });
        const activeCount = await tx.gameSave.count({ where: { userId: req.user.id, gameKey, archivedAt: null } });
        if (activeCount >= MAX_ACTIVE_SAVES_PER_GAME) return { limit: true };
        if (archived) {
          const reactivated = await tx.gameSave.updateMany({
            where: { id: archived.id, archivedAt: { not: null } },
            data: { schemaVersion, revision: archived.revision + 1, state, stateBytes, archivedAt: null }
          });
          if (reactivated.count !== 1) return { conflict: true, currentRevision: archived.revision };
          return { save: await tx.gameSave.findFirst({ where }), reactivated: true };
        }
        return {
          save: await tx.gameSave.create({
            data: { userId: req.user.id, gameKey, slotKey, schemaVersion, revision: 1, state, stateBytes }
          }),
          reactivated: false
        };
      }, { isolationLevel: 'Serializable' });
      if (creation.conflict) return res.status(409).json({ error: 'This save changed in another request. Reload before continuing.', conflict: true, currentRevision: creation.currentRevision ?? null });
      if (creation.limit) return res.status(409).json({ error: 'This game already has three active save slots. Archive one before creating another.' });
      return res.status(creation.reactivated ? 200 : 201).json({ save: serializeSave(creation.save) });
    }

    if (existing.revision !== expectedRevision) {
      return res.status(409).json({ error: 'This save changed in another tab or device. Reload the latest save before continuing.', conflict: true, currentRevision: existing.revision });
    }
    const updated = await prisma.gameSave.updateMany({
      where: { ...where, revision: expectedRevision },
      data: { schemaVersion, revision: expectedRevision + 1, state, stateBytes }
    });
    if (updated.count !== 1) {
      const current = await prisma.gameSave.findFirst({ where });
      return res.status(409).json({ error: 'This save changed in another tab or device. Reload the latest save before continuing.', conflict: true, currentRevision: current?.revision ?? null });
    }
    const saved = await prisma.gameSave.findFirst({ where });
    return res.json({ save: serializeSave(saved) });
  } catch (error) {
    if (error?.code === 'P2002' || error?.code === 'P2034') return res.status(409).json({ error: 'A save changed in another request. Reload your saves.', conflict: true });
    console.error('Game save write failed:', safeErrorMetadata(error));
    return res.status(500).json({ error: 'Unable to save game progress.' });
  }
});

router.delete('/saves/:gameKey/:slotKey', writeLimiter, async (req, res) => {
  const { gameKey, slotKey } = req.params;
  if (!GAME_KEYS.has(gameKey) || !validKey(slotKey)) return res.status(400).json({ error: 'Invalid game or save slot.' });
  try {
    const result = await prisma.gameSave.updateMany({
      where: { userId: req.user.id, gameKey, slotKey, archivedAt: null },
      data: { archivedAt: new Date() }
    });
    if (!result.count) return res.status(404).json({ error: 'Save not found.' });
    return res.json({ success: true });
  } catch (error) {
    console.error('Game save archive failed:', safeErrorMetadata(error));
    return res.status(500).json({ error: 'Unable to archive game save.' });
  }
});

module.exports = router;
