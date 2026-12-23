const STORAGE_KEY = 'sportsmack-arcade-athletes-v1';

function safeRead() {
  if (typeof window === 'undefined') return {};
  try { return JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '{}'); } catch { return {}; }
}

function loadAthleteRoster(game, defaults = []) {
  const saved = safeRead()[game];
  return Array.isArray(saved) && saved.length === defaults.length ? saved : defaults.map(player => ({ ...player, xp: player.xp || 0, skillPoints: player.skillPoints ?? 1 }));
}

function saveAthleteRoster(game, roster) {
  if (typeof window === 'undefined') return;
  try { const all = safeRead(); all[game] = roster; window.localStorage.setItem(STORAGE_KEY, JSON.stringify(all)); } catch { /* local progress is best effort */ }
}


function mergeAthleteRosters(localRoster, cloudRoster) {
  if (!Array.isArray(localRoster) || !Array.isArray(cloudRoster)) return cloudRoster;
  const localById = new Map(localRoster.map(player => [player.id, player]));
  return cloudRoster.map(cloudPlayer => {
    const localPlayer = localById.get(cloudPlayer.id);
    if (!localPlayer) return cloudPlayer;
    const localProgress = (Number(localPlayer.level) || 1) * 100 + (Number(localPlayer.xp) || 0);
    const cloudProgress = (Number(cloudPlayer.level) || 1) * 100 + (Number(cloudPlayer.xp) || 0);
    const progressionSource = localProgress > cloudProgress ? localPlayer : cloudPlayer;
    const merged = {
      ...cloudPlayer,
      level: progressionSource.level,
      xp: progressionSource.xp,
      skillPoints: localProgress > cloudProgress
        ? Math.min(Number(localPlayer.skillPoints) || 0, (Number(cloudPlayer.skillPoints) || 0) + Math.max(0, (Number(localPlayer.level) || 1) - (Number(cloudPlayer.level) || 1)))
        : cloudPlayer.skillPoints
    };
    for (const [key, value] of Object.entries(localPlayer)) {
      if (key === 'level' || key === 'xp' || key === 'skillPoints') continue;
      if (typeof value === 'number' && Number.isFinite(value)) {
        merged[key] = Math.max(Number(merged[key]) || 0, value);
      } else if (key === 'attributes' && value && typeof value === 'object') {
        merged.attributes = { ...(merged.attributes || {}) };
        for (const [attribute, score] of Object.entries(value)) {
          if (Number.isFinite(score)) merged.attributes[attribute] = Math.max(Number(merged.attributes[attribute]) || 0, score);
        }
      } else if (merged[key] === undefined) {
        merged[key] = value;
      }
    }
    return merged;
  });
}

function awardAthleteExperience(roster, playerId, amount = 20) {
  return roster.map(player => {
    if (player.id !== playerId) return player;
    const xp = (player.xp || 0) + amount;
    const levelUps = Math.floor(xp / 100);
    return { ...player, xp: xp % 100, level: Math.min(99, (player.level || 1) + levelUps), skillPoints: (player.skillPoints || 0) + levelUps };
  });
}

function trainAthleteAttribute(roster, playerId, attribute) {
  const player = roster.find(item => item.id === playerId);
  if (!player || !Object.prototype.hasOwnProperty.call(player, attribute) || !Number.isFinite(player[attribute]) || player.skillPoints < 1) return roster;
  return roster.map(item => item.id === playerId ? { ...item, [attribute]: Math.min(99, item[attribute] + 2), skillPoints: item.skillPoints - 1 } : item);
}

module.exports = { awardAthleteExperience, loadAthleteRoster, mergeAthleteRosters, saveAthleteRoster, trainAthleteAttribute };
