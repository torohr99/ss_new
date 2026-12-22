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

function resolvePass(state, lane, randomValue = Math.random()) {
  if (!VALID_LANES.has(lane)) {
    throw new TypeError('Choose a valid passing lane.');
  }
  if (!state || state.status === 'touchdown') return state;

  const roll = Math.max(0, Math.min(0.999999, Number(randomValue)));
  const interception = roll < 0.08;
  const completion = roll >= 0.22;
  const yards = completion ? Math.max(4, Math.floor(roll * 29) + (lane === 'middle' ? 3 : 0)) : 0;
  const plays = state.plays + 1;

  if (interception) {
    return {
      ...state,
      yardLine: 20,
      down: 1,
      yardsToGo: 10,
      plays,
      possession: state.possession + 1,
      message: 'INTERCEPTED! The defense takes possession.'
    };
  }

  if (!completion) {
    if (state.down >= 4) {
      return {
        ...state,
        yardLine: 20,
        down: 1,
        yardsToGo: 10,
        plays,
        possession: state.possession + 1,
        message: 'Incomplete on fourth down. Turnover on downs.'
      };
    }
    return {
      ...state,
      down: state.down + 1,
      plays,
      message: 'Pass falls incomplete. Next down.'
    };
  }

  const nextYardLine = state.yardLine + yards;
  if (nextYardLine >= 100) {
    return {
      ...state,
      yardLine: 100,
      score: state.score + 7,
      plays,
      status: 'touchdown',
      message: 'TOUCHDOWN! A perfect strike for seven.'
    };
  }

  if (yards >= state.yardsToGo) {
    return {
      ...state,
      yardLine: nextYardLine,
      down: 1,
      yardsToGo: Math.min(10, 100 - nextYardLine),
      plays,
      message: `Complete! ${yards} yards and a fresh set of downs.`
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
      message: `Complete for ${yards}, but short of the marker. Turnover on downs.`
    };
  }

  return {
    ...state,
    yardLine: nextYardLine,
    down: state.down + 1,
    yardsToGo: state.yardsToGo - yards,
    plays,
    message: `Complete for ${yards} yards. Keep moving!`
  };
}

function getFieldGoalSuccessChance(yardLine) {
  const distance = 117 - yardLine;
  return Math.max(0.05, Math.min(0.95, 0.95 - Math.max(0, distance - 25) * 0.025));
}

function resolveKick(state, randomValue = Math.random()) {
  if (!state || state.status === 'touchdown') return state;
  if (state.down !== 4) {
    throw new TypeError('A field goal can only be attempted on fourth down.');
  }
  const roll = Math.max(0, Math.min(0.999999, Number(randomValue)));
  const distance = 117 - state.yardLine;
  const successChance = getFieldGoalSuccessChance(state.yardLine);
  const good = roll < successChance;
  return {
    ...state,
    down: 1,
    yardLine: 20,
    yardsToGo: 10,
    score: state.score + (good ? 3 : 0),
    plays: state.plays + 1,
    possession: state.possession + 1,
    status: 'ready',
    message: good
      ? `FIELD GOAL IS GOOD! ${distance}-yard kick adds three points.`
      : `NO GOOD! The ${distance}-yard attempt misses. Turnover.`
  };
}

module.exports = { createInitialGameState, getFieldGoalSuccessChance, resolveKick, resolvePass, resolveRun };
