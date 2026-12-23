const VALID_LANES = new Set(['left', 'middle', 'right']);

function createInitialGameState() {
  return { yardLine: 20, down: 1, yardsToGo: 10, score: 0, plays: 0, possession: 1, status: 'ready', message: 'Pick a play and start your drive.' };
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
  const blocking = blockers.length ? blockers.reduce((sum, p) => sum + rating(p, 'blocking'), 0) / blockers.length : 65;
  const laneBonus = lane === 'middle' ? -1 : 1;
  const gain = roll < Math.max(.035, .12 - ability(back, 'vision') * .22 - ability(back, 'strength') * .12)
    ? 0
    : Math.max(1, Math.floor(roll * (13 + rating(back, 'speed') / 13)) + laneBonus + Math.round((blocking - 65) / 18) + Math.round((rating(back, 'vision') - 65) / 16));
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
  const protection = rating(blocker, 'blocking', 65);
  const pressure = Math.max(0, (72 - protection) / 180);
  const arm = ability(qb, 'armStrength');
  const accuracy = ability(qb, 'accuracy');
  const route = ability(receiver, 'routeRunning');
  const catching = ability(receiver, 'catching');
  const speed = ability(receiver, 'speed');
  const coverage = rating(defender, 'coverage', 65);
  const separation = Math.max(-.18, Math.min(.2, route * .45 + speed * .25 - (coverage - 65) / 180));
  const interceptionChance = Math.max(.025, .08 - accuracy * .08 + (coverage - 65) / 900 + pressure * .2);
  const interception = roll < interceptionChance;
  const completionChance = Math.max(.18, Math.min(.94, .72 + accuracy * .55 + catching * .35 + separation - pressure + arm * .12));
  const completion = !interception && roll >= interceptionChance + (1 - interceptionChance) * (1 - completionChance);
  const yards = completion ? Math.max(3, Math.floor(roll * (18 + rating(receiver, 'speed') / 9 + rating(qb, 'armStrength') / 20)) + Math.round((rating(receiver, 'routeRunning') - 65) / 12)) : 0;
  const plays = state.plays + 1;
  if (interception) return { ...state, yardLine: 20, down: 1, yardsToGo: 10, plays, possession: state.possession + 1, message: 'INTERCEPTED! The defender undercut the route.' };
  if (!completion) {
    if (state.down >= 4) return { ...state, yardLine: 20, down: 1, yardsToGo: 10, plays, possession: state.possession + 1, message: 'Incomplete under pressure on fourth down. Turnover.' };
    return { ...state, down: state.down + 1, plays, message: pressure > .1 ? 'Pressure arrived before the route developed. Incomplete.' : 'The receiver could not finish the catch. Incomplete.' };
  }
  const nextYardLine = state.yardLine + yards;
  if (nextYardLine >= 100) return { ...state, yardLine: 100, score: state.score + 7, plays, status: 'touchdown', message: 'TOUCHDOWN! A perfectly placed pass and a great catch.' };
  if (yards >= state.yardsToGo) return { ...state, yardLine: nextYardLine, down: 1, yardsToGo: Math.min(10, 100 - nextYardLine), plays, message: `Complete! ${yards} yards. Separation and catching ability won the matchup.` };
  if (state.down >= 4) return { ...state, yardLine: 20, down: 1, yardsToGo: 10, plays, possession: state.possession + 1, message: `Complete for ${yards}, but short. Turnover on downs.` };
  return { ...state, yardLine: nextYardLine, down: state.down + 1, yardsToGo: state.yardsToGo - yards, plays, message: `Complete for ${yards} yards. QB accuracy, arm strength, and receiver skills shaped the play.` };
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

module.exports = { createInitialGameState, getFieldGoalSuccessChance, resolveKick, resolvePass, resolveRun };
