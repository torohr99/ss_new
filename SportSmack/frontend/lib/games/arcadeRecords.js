const STORAGE_KEY = 'sportsmack:arcade-records:v1';

export function readArcadeBest(gameId) {
  if (typeof window === 'undefined') return 0;
  try {
    const records = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '{}');
    const value = records?.[gameId]?.best;
    return Number.isFinite(value) && value >= 0 ? value : 0;
  } catch {
    return 0;
  }
}

export function writeArcadeBest(gameId, score) {
  if (typeof window === 'undefined' || !gameId || !Number.isFinite(score) || score < 0) return;
  try {
    const records = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '{}');
    const previous = Number.isFinite(records?.[gameId]?.best) ? records[gameId].best : 0;
    records[gameId] = { best: Math.max(previous, score), updatedAt: new Date().toISOString() };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Storage may be disabled or full; the game remains playable without records.
  }
}
