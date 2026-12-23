const VALID_LANES = new Set(['left', 'middle', 'right']);

function createInitialGameState() {
  return { yardLine: 20, down: 1, yardsToGo: 10, score: 0, plays: 0, possession: 1, status: 'ready', message: 'Pick a lane and start your drive.' };
}

const clamp = (value, min = 1, max = 99) => Math.max(min, Math.min(max, Number(value) || 1));
const rating = (player, key, fallback = 65) => clamp(player?.[key] ?? fallback);
const ability = (player, key, fallback = 65) => (rating(player, key, fallback) - 65) / 100;

function resolveRun(state, lane, randomValue = Math.random(), personnel = {}) {
  if (!VALID_LANES.has(lane)) throw new TypeError('Choose a valid running lane.');
  if (!state || state.status === 'touchdown') return state;
  const roll = Math.max(0, Math.min(0.999999, Number(randomValue)));
  const back = personnel.runningBack || {};
  const blockers = Array.isArray(personnel.blockers) ? personnel.blockers : [];
  const defenders = Array.isArray(personnel.defenders) ? personnel.defenders : [];
  const blocking = blockers.length ? blockers.reduce((sum, p) => sum + rating(p, 'blocking'), 0) / blockers.length : 65;
  const defensiveSpeed = defenders.length ? defenders.reduce((sum, p) => sum + rating(p, 'speed'), 0) / defenders.length : 65;
  const defensiveTackling = defenders.length ? defenders.reduce((sum, p) => sum + rating(p, 'tackling'), 0) / defenders.length : 65;
  const pursuitPenalty = Math.round((defensiveSpeed - 65) / 24) + Math.round((defensiveTackling - 65) / 26);
  const laneBonus = lane === 'middle' ? -1 : 1;
  const stuffedChance = Math.max(.025, Math.min(.55, .12 - ability(back, 'vision') * .22 - ability(back, 'strength') * .12 + (defensiveTackling - 65) / 300 + (defensiveSpeed - 65) / 360 - (blocking - 65) / 320));
  const gain = roll < stuffedChance
    ? 0
    : Math.max(1, Math.floor(roll * (13 + rating(back, 'speed') / 13)) + laneBonus + Math.round((blocking - 65) / 18) + Math.round((rating(back, 'vision') - 65) / 16) + Math.round((rating(back, 'strength') - 65) / 30) - pursuitPenalty);
  const nextYardLine = state.yardLine + gain;
  const plays = state.plays + 1;
  if (nextYardLine >= 100) return { ...state, yardLine: 100, score: state.score + 7, plays, status: 'touchdown', message: 'TOUCHDOWN! The back found daylight behind the line.' };
  if (gain >= state.yardsToGo) return { ...state, yardLine: nextYardLine, down: 1, yardsToGo: Math.min(10, 100 - nextYardLine), plays, status: 'ready', message: `First down! Your back gained ${gain} yards behind a ${Math.round(blocking)}-rated line.` };
  if (state.down >= 4) return { ...state, yardLine: 20, down: 1, yardsToGo: 10, plays, possession: state.possession + 1, status: 'ready', message: `Turnover on downs. The defense stopped the run after ${gain} yards.` };
  return { ...state, yardLine: nextYardLine, down: state.down + 1, yardsToGo: state.yardsToGo - gain, plays, status: 'ready', message: gain === 0 ? 'The defensive front plugged the running lane.' : `Run for ${gain} yards. Blocking and ball-carrier vision created the gain.` };
}

function resolvePass(state, lane, randomValue = Math.random(), personnel = {}) {
  if (!VALID_LANES.has(lane)) throw new TypeError('Choose a valid passing lane.');
  if (!state || state.status === 'touchdown') return state;
  const roll = Math.max(0, Math.min(.999999, Number(randomValue)));
  const qb = personnel.quarterback || {};
  const receiver = personnel.receiver || {};
  const defender = personnel.defender || {};
  const blocker = personnel.passProtection || {};
  const blockers = Array.isArray(personnel.blockers) ? personnel.blockers : [];
  const lineProtection = blockers.length ? blockers.reduce((sum, player) => sum + rating(player, 'blocking'), 0) / blockers.length : rating(blocker, 'blocking', 65);
  const throwDepth = personnel.throwDepth || 'standard';
  const depthFactor = throwDepth === 'quick' ? .9 : throwDepth === 'deep' ? 1.2 : 1;
  const windowBonus = personnel.receiverWindow === true ? .08 : 0;
  const protection = lineProtection;
  const pressure = Math.max(0, (72 - protection) / 180);
  const blockerHelp = Math.max(0, (protection - 65) / 260);
  const arm = ability(qb, 'armStrength');
  const accuracy = ability(qb, 'accuracy');
  const route = ability(receiver, 'routeRunning');
  const catching = ability(receiver, 'catching');
  const speed = ability(receiver, 'speed');
  const coverage = rating(defender, 'coverage', 65);
  const separation = Math.max(-.25, Math.min(.28, route * .52 + speed * .3 - (coverage - 65) / 160 + blockerHelp));
  const interceptionChance = Math.max(.015, .075 - accuracy * .08 + (coverage - 65) / 850 + pressure * .22 + (throwDepth === 'deep' ? .035 : 0));
  const interception = roll < interceptionChance;
  const completionChance = Math.max(.12, Math.min(.96, .69 + accuracy * .58 + catching * .4 + separation - pressure + arm * .12 + windowBonus + (throwDepth === 'quick' ? .08 : throwDepth === 'deep' ? -.1 : 0)));
  const completion = !interception && roll >= interceptionChance + (1 - interceptionChance) * (1 - completionChance);
  const yards = completion ? Math.max(2, Math.floor(roll * (throwDepth === 'deep' ? 27 : throwDepth === 'quick' ? 11 : 19) * depthFactor + rating(receiver, 'speed') / 12 + rating(qb, 'armStrength') / 24 + separation * 20) + Math.round((rating(receiver, 'routeRunning') - 65) / 10)) : 0;
  const plays = state.plays + 1;
  if (interception) return { ...state, yardLine: 20, down: 1, yardsToGo: 10, plays, possession: state.possession + 1, message: 'INTERCEPTED! ' + (defender.name || 'The defender') + ' read the ' + throwDepth + ' throw and undercut the route.' };
  if (!completion) {
    if (state.down >= 4) return { ...state, yardLine: 20, down: 1, yardsToGo: 10, plays, possession: state.possession + 1, message: 'Incomplete under pressure on fourth down. Turnover.' };
    return { ...state, down: state.down + 1, plays, message: pressure > .1 ? 'Pressure arrived before the ' + throwDepth + ' route developed. Incomplete.' : 'The ' + (receiver.name || 'receiver') + ' could not finish the catch. Incomplete.' };
  }
  const nextYardLine = state.yardLine + yards;
  if (nextYardLine >= 100) return { ...state, yardLine: 100, score: state.score + 7, plays, status: 'touchdown', message: 'TOUCHDOWN! A perfectly placed pass and a great catch.' };
  if (yards >= state.yardsToGo) return { ...state, yardLine: nextYardLine, down: 1, yardsToGo: Math.min(10, 100 - nextYardLine), plays, message: 'Complete! ' + yards + ' yards to ' + (receiver.name || 'your receiver') + '. ' + Math.round(separation * 100) + '% matchup separation; ' + throwDepth + ' window hit.' };
  if (state.down >= 4) return { ...state, yardLine: 20, down: 1, yardsToGo: 10, plays, possession: state.possession + 1, message: `Complete for ${yards}, but short. Turnover on downs.` };
  return { ...state, yardLine: nextYardLine, down: state.down + 1, yardsToGo: state.yardsToGo - yards, plays, message: 'Complete to ' + (receiver.name || 'your receiver') + ' for ' + yards + ' yards. QB accuracy, arm strength, route running, and catching shaped the play.' };
}

function getFieldGoalSuccessChance(yardLine, kicker = {}) {
  const distance = 117 - yardLine;
  return Math.max(.05, Math.min(.95, .95 - Math.max(0, distance - 25) * .025 + (rating(kicker, 'kickAccuracy', 65) - 65) / 220));
}

function resolveKick(state, randomValue = Math.random(), kicker = {}) {
  if (!state || state.status === 'touchdown') return state;
  if (state.down !== 4) throw new TypeError('A field goal can only be attempted on fourth down.');
  const roll = Math.max(0, Math.min(.999999, Number(randomValue)));
  const distance = 117 - state.yardLine;
  const good = roll < getFieldGoalSuccessChance(state.yardLine, kicker);
  return { ...state, down: 1, yardLine: 20, yardsToGo: 10, score: state.score + (good ? 3 : 0), plays: state.plays + 1, possession: state.possession + 1, status: 'ready', message: good ? `FIELD GOAL IS GOOD! ${distance}-yard kick.` : `NO GOOD! The ${distance}-yard attempt misses.` };
}

function resolveDefensivePlay(state, lane, randomValue = Math.random(), personnel = {}) {
  if (!VALID_LANES.has(lane)) throw new TypeError('Choose a valid defensive lane.');
  const roll = Math.max(0, Math.min(.999999, Number(randomValue)));
  const defender = personnel.defender || {}; const runner = personnel.runner || {};
  const blockers = Array.isArray(personnel.blockers) ? personnel.blockers : [];
  const blocking = blockers.length ? blockers.reduce((sum, player) => sum + rating(player, 'blocking'), 0) / blockers.length : 65;
  const pursuit = (rating(defender, 'speed') - 65) / 180; const tackling = (rating(defender, 'tackling') - 65) / 160;
  const runnerSpeed = (rating(runner, 'speed') - 65) / 190; const runnerStrength = (rating(runner, 'strength') - 65) / 200;
  const blockImpact = (blocking - 65) / 190;
  const stopChance = Math.max(.12, Math.min(.9, .56 + tackling + pursuit - runnerSpeed - runnerStrength - blockImpact));
  const stopped = roll < stopChance;
  const yards = stopped ? Math.max(0, Math.floor(roll * 5 + pursuit * 4)) : Math.max(2, Math.floor(roll * 13 + runnerSpeed * 8 + runnerStrength * 4 + blockImpact * 6));
  return { defensiveStops: Number(state?.defensiveStops || 0) + (stopped ? 1 : 0), defensiveYardsAllowed: Number(state?.defensiveYardsAllowed || 0) + yards, lastDefensivePlay: { lane, stopped, yards, defenderId: defender.id || null }, message: stopped ? (defender.name || 'Your defender') + ' made the tackle for ' + yards + ' yards. Pursuit and tackling won the rep.' : (runner.name || 'The CPU runner') + ' broke through for ' + yards + ' yards. Get into the lane earlier and finish the tackle.' };
}

function calculatePassWindow(personnel = {}, coverageType = 'zone') {
  const receiver = personnel.receiver || {}; const defender = personnel.defender || {}; const blocker = personnel.passProtection || {};
  const blockers = Array.isArray(personnel.blockers) ? personnel.blockers : [];
  const lineProtection = blockers.length ? blockers.reduce((sum, player) => sum + rating(player, 'blocking'), 0) / blockers.length : rating(blocker, 'blocking');
  const separation = (rating(receiver, 'routeRunning') - 65) * .4 + (rating(receiver, 'speed') - 65) * .25 + (rating(receiver, 'catching') - 65) * .1 + (lineProtection - 65) * .08 - (rating(defender, 'coverage') - 65) * .38;
  return { separation: Math.round(separation * 10) / 10, window: separation >= 23 ? 'wide open' : separation >= 12 ? 'good' : separation >= 3 ? 'tight' : 'covered', pressure: rating(blocker, 'blocking') < 70 ? 'heavy' : rating(blocker, 'blocking') < 84 ? 'moderate' : 'clean', coverageType };
}

module.exports = { calculatePassWindow, createInitialGameState, getFieldGoalSuccessChance, resolveDefensivePlay, resolveKick, resolvePass, resolveRun };
