function normalizeId(value) {
  return String(value);
}

function validateOwnershipTransfers({
  leagues,
  transfers,
  currentUserId,
  leagueType
}) {
  if (!Array.isArray(transfers)) {
    const error = new Error(`Ownership transfers for ${leagueType} leagues are required.`);
    error.status = 400;
    error.code = 'INVALID_OWNERSHIP_TRANSFERS';
    throw error;
  }

  const transferByLeague = new Map();
  for (const transfer of transfers) {
    if (!transfer || transfer.leagueId === undefined || transfer.newOwnerId === undefined) {
      const error = new Error('Each ownership transfer must include leagueId and newOwnerId.');
      error.status = 400;
      error.code = 'INVALID_OWNERSHIP_TRANSFERS';
      throw error;
    }

    const key = normalizeId(transfer.leagueId);
    if (transferByLeague.has(key)) {
      const error = new Error('A league can only have one ownership transfer.');
      error.status = 400;
      error.code = 'DUPLICATE_OWNERSHIP_TRANSFER';
      throw error;
    }
    transferByLeague.set(key, transfer.newOwnerId);
  }

  if (transferByLeague.size !== leagues.length) {
    const error = new Error('Select an existing member as the new owner of every league you own.');
    error.status = 409;
    error.code = 'OWNERSHIP_TRANSFER_REQUIRED';
    throw error;
  }

  return leagues.map(league => {
    const key = normalizeId(league.id);
    const newOwnerId = transferByLeague.get(key);
    if (newOwnerId === undefined) {
      const error = new Error(`Choose a new owner for ${league.name || 'each owned league'}.`);
      error.status = 409;
      error.code = 'OWNERSHIP_TRANSFER_REQUIRED';
      throw error;
    }

    const members = leagueType === 'fantasy' ? (league.teams || []) : (league.picks || []);
    const isExistingMember = members.some(member =>
      Number(member.userId) === Number(newOwnerId) &&
      Number(member.userId) !== Number(currentUserId)
    );

    if (!isExistingMember) {
      const error = new Error(`The selected new owner must already be a member of ${league.name || 'the league'}.`);
      error.status = 409;
      error.code = 'NEW_OWNER_NOT_MEMBER';
      throw error;
    }

    return { leagueId: league.id, newOwnerId: Number(newOwnerId) };
  });
}

module.exports = { validateOwnershipTransfers };
