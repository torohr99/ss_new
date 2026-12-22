const VALID_LANES = new Set(['left', 'middle', 'right']);

function createInitialGameState() {
  return {
    yardLine: 20,
    down: 1,
    yardsToGo: 10,
    score: 0,
    plays: 0,
    possession: 1,
    status: 'ready',
    message: 'Pick a lane and start your drive.'
  };
}

function resolveRun(state, lane, randomValue = Math.random()) {
  if (!VALID_LANES.has(lane)) {
    throw new TypeError('Choose a valid running lane.');
  }

  if (!state || state.status === 'touchdown') {
    return state;
  }

  const roll = Math.max(0, Math.min(0.999999, Number(randomValue)));
  const laneBonus = lane === 'middle' ? -2 : 2;
  const gain = roll < 0.12
    ? 0
    : Math.max(1, Math.floor(roll * 17) + laneBonus);
  const nextYardLine = state.yardLine + gain;
  const plays = state.plays + 1;

  if (nextYardLine >= 100) {
    return {
      ...state,
      yardLine: 100,
      score: state.score + 7,
      plays,
      status: 'touchdown',
      message: 'TOUCHDOWN! Seven points on the board.'
    };
  }

  const remaining = Math.max(0, state.yardsToGo - gain);
  if (gain >= state.yardsToGo) {
    return {
      ...state,
      yardLine: nextYardLine,
      down: 1,
      yardsToGo: Math.min(10, 100 - nextYardLine),
      plays,
      status: 'ready',
      message: `First down! You picked up ${gain} yards.`
    };
  }

  if (state.down >= 4) {
    return {
      ...state,
      yardLine: 20,
      down: 1,
      yardsToGo: 10,
      plays,
      possession: state.possession + 1,
      status: 'ready',
      message: `Turnover on downs. The defense held you to ${gain} yards.`
    };
  }

  return {
    ...state,
    yardLine: nextYardLine,
    down: state.down + 1,
    yardsToGo: remaining,
    plays,
    status: 'ready',
    message: gain === 0
      ? 'Stopped at the line. Choose another lane.'
      : `Nice run for ${gain} yards. Keep the drive alive.`
  };
}

module.exports = { createInitialGameState, resolveRun };
