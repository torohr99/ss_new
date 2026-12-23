const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

export async function loadCloudGameSave(gameKey, slotKey = 'main') {
  const response = await fetch(
    `${API_BASE}/api/games/saves/${encodeURIComponent(gameKey)}/${encodeURIComponent(slotKey)}`,
    { credentials: 'include', cache: 'no-store' }
  );
  if (response.status === 404) return null;
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Unable to load cloud save.');
  return body.save;
}

export async function writeCloudGameSave(gameKey, state, expectedRevision, slotKey = 'main') {
  const response = await fetch(
    `${API_BASE}/api/games/saves/${encodeURIComponent(gameKey)}/${encodeURIComponent(slotKey)}`,
    {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        schemaVersion: state?.schemaVersion || 1,
        expectedRevision,
        state
      })
    }
  );
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.error || 'Unable to save game progress.');
    error.status = response.status;
    error.conflict = body.conflict === true;
    throw error;
  }
  return body.save;
}
