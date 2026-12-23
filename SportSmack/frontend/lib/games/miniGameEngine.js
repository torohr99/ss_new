const LANES = ['left', 'middle', 'right'];

function playBasketballShot(state, distance, lane, roll = Math.random(), timing = 50, skills = {}) {
  if (!['two', 'three'].includes(distance) || !LANES.includes(lane)) {
    throw new TypeError('Choose a valid shot and lane.');
  }
  if (state.finished) return state;
  const timingBonus = timing >= 42 && timing <= 58 ? 0.22 : timing >= 30 && timing <= 70 ? 0 : -0.18;
  const skillBonus = ((Number(skills.shooting) || 65) - 65) / 220 + ((Number(skills.release) || 65) - 65) / 350 + (Number(state.driveAdvantage) || 0);
  const successChance = Math.max(0.05, Math.min(0.98, (distance === 'two' ? 0.72 : 0.42) + (lane === 'middle' ? 0.05 : 0) + timingBonus + skillBonus));
  const made = roll < successChance;
  const shots = state.shots + 1;
  const score = state.score + (made ? distance === 'three' ? 3 : 2 : 0);
  const streak = made ? (state.streak || 0) + 1 : 0;
  return {
    shots,
    score,
    streak,
    bestStreak: Math.max(state.bestStreak || 0, streak),
    history: [...(state.history || []), made],
    made,
    finished: shots >= 10,
    driveAdvantage: 0,
    message: made ? `BUCKET! +${distance === 'three' ? 3 : 2} points.` : 'Off the rim. Reset and get the next one.'
  };
}

function playBaseballPitch(state, zone, pitchZone, contactRoll = Math.random(), skills = {}) {
  if (!LANES.includes(zone) || !LANES.includes(pitchZone)) {
    throw new TypeError('Choose a valid batting zone.');
  }
  if (state.finished) return state;
  const contactChance = Math.max(.35, Math.min(.92, .72 + ((Number(skills.contact) || 65) - 65) / 220));
  const contact = zone === pitchZone && contactRoll < contactChance;
  const foul = zone !== pitchZone && contactRoll < 0.2;
  const strikes = contact ? 0 : Math.min(3, state.strikes + (foul && state.strikes === 2 ? 0 : 1));
  const outs = state.outs + (!contact && !foul && strikes >= 3 ? 1 : 0);
  const bases = state.bases || { first: false, second: false, third: false };
  let nextBases = { ...bases };
  let runsScored = 0;
  let hitType = null;

  if (contact) {
    if (contactRoll < Math.max(.04, .1 + ((Number(skills.power) || 65) - 65) / 420)) {
      hitType = 'HOME RUN';
      runsScored = 1 + Number(bases.first) + Number(bases.second) + Number(bases.third);
      nextBases = { first: false, second: false, third: false };
    } else if (contactRoll < 0.18) {
      hitType = 'TRIPLE';
      runsScored = Number(bases.first) + Number(bases.second) + Number(bases.third);
      nextBases = { first: false, second: false, third: true };
    } else if (contactRoll < 0.4) {
      hitType = 'DOUBLE';
      runsScored = Number(bases.second) + Number(bases.third);
      nextBases = { first: false, second: true, third: Boolean(bases.first) };
    } else {
      hitType = 'SINGLE';
      runsScored = Number(bases.third);
      nextBases = { first: true, second: Boolean(bases.first), third: Boolean(bases.second) };
    }
  }

  return {
    ...state,
    pitches: state.pitches + 1,
    strikes: strikes >= 3 ? 0 : strikes,
    hits: state.hits + (contact ? 1 : 0),
    runs: state.runs + runsScored,
    outs,
    bases: nextBases,
    lastHit: hitType,
    finished: outs >= 3 || state.pitches + 1 >= 12,
    message: contact ? `${hitType}! ${runsScored ? `${runsScored} run${runsScored === 1 ? '' : 's'} score.` : 'Runner advances.'}` : foul ? 'FOUL BALL. Stay alive!' : strikes >= 3 ? 'STRIKE THREE! You are out.' : 'Swing and a miss.'
  };
}

function takePenalty(state, direction, keeperDirection, roll = Math.random(), skills = {}) {
  if (!LANES.includes(direction) || !LANES.includes(keeperDirection) || !Number.isFinite(roll) || roll < 0 || roll > 1) {
    throw new TypeError('Choose a valid shot direction.');
  }
  if (state.finished) return state;
  const finishing = ((Number(skills.finishing) || 65) - 65) / 240;
  const passBonus = Number(state.passAdvantage) || 0;
  const goal = roll < Math.max(.04, Math.min(.96, (direction === keeperDirection ? 0.12 : 0.82) + finishing + passBonus));
  const shots = state.shots + 1;
  const goals = state.goals + (goal ? 1 : 0);
  return {
    shots,
    goals,
    history: [...(state.history || []), goal],
    finished: shots >= 5,
    passAdvantage: 0,
    message: goal ? 'GOAL! Pick your spot and bury it.' : 'SAVED! The keeper guessed correctly.'
  };
}

function takeHockeyShot(state, direction, goalieDirection, power = 'wrist', roll = Math.random(), skills = {}) {
  if (!LANES.includes(direction) || !LANES.includes(goalieDirection) || !['wrist', 'slap'].includes(power)) {
    throw new TypeError('Choose a valid shot.');
  }
  if (state.finished) return state;
  if (!Number.isFinite(roll) || roll < 0 || roll > 1) throw new TypeError('Choose a valid shot.');
  const accuracy = ((Number(skills.accuracy) || 65) - 65) / 260;
  const powerBonus = power === 'slap' ? ((Number(skills.power) || 65) - 65) / 320 : 0;
  const checkBonus = Number(state.checkAdvantage) || 0;
  const goal = roll < Math.max(.04, Math.min(.96, (direction === goalieDirection ? (power === 'slap' ? 0.28 : 0.1) : (power === 'slap' ? 0.72 : 0.84)) + accuracy + powerBonus + checkBonus));
  const shots = state.shots + 1;
  const goals = state.goals + (goal ? 1 : 0);
  return {
    shots,
    goals,
    history: [...(state.history || []), goal],
    finished: shots >= 5,
    checkAdvantage: 0,
    message: goal ? 'LIGHT THE LAMP! What a finish.' : 'Glove save! The goalie shuts the door.'
  };
}

function answerTrivia(state, answerIndex, questions) {
  if (state?.finished) return state;
  const question = Array.isArray(questions) ? questions[state?.index] : null;
  if (!question || !Array.isArray(question.answers) || !Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex >= question.answers.length) {
    throw new TypeError('Choose a valid answer.');
  }
  const correct = answerIndex === questions[state.index].correct;
  const score = state.score + (correct ? 100 : 0);
  const index = state.index + 1;
  return {
    index,
    score,
    finished: index >= questions.length,
    message: correct ? 'Correct! +100 points.' : `Not quite. ${questions[state.index].explanation}`
  };
}

function resolveBasketballDrive(state, lane, roll = Math.random(), athlete = {}, defender = {}) {
  if (!LANES.includes(lane)) throw new TypeError('Choose a valid driving lane.');
  const speed = Number(athlete.speed) || 65; const handle = Number(athlete.handling) || 65; const defense = Number(defender.defense) || 75;
  const advantage = Math.max(-.12, Math.min(.18, (speed - 65) / 260 + (handle - 65) / 300 - (defense - 70) / 380 + (roll < .5 ? .02 : -.02)));
  return { ...state, driveAdvantage: advantage, message: advantage > .06 ? 'You beat the on-ball defender off the dribble. A clean shooting window is developing.' : advantage < -.04 ? 'The defender cuts off the lane. Reset your feet or move the ball.' : 'You create a small driving angle. The help defender is rotating.' };
}

function advanceBaseRunners(state, aggressiveness = 'safe', roll = Math.random(), athlete = {}) {
  if (!['safe', 'aggressive'].includes(aggressiveness)) throw new TypeError('Choose safe or aggressive baserunning.');
  const bases = state.bases || { first: false, second: false, third: false };
  const occupied = ['first','second','third'].filter(base => bases[base]);
  if (!occupied.length) return { ...state, message: 'No runners on base to advance.' };
  const speed = Number(athlete.speed) || 65; const risk = aggressiveness === 'aggressive' ? .28 - (speed - 65) / 400 : .06 - (speed - 65) / 700;
  if (roll < Math.max(.02, risk)) { const leadBase = bases.third ? 'third' : bases.second ? 'second' : 'first'; const outs = Math.min(3, state.outs + 1); return { ...state, outs, bases: { ...bases, [leadBase]: false }, finished: outs >= 3, message: 'The defense throws out your lead runner trying to take the extra base.' }; }
  const next = { first: false, second: false, third: false }; let runs = 0;
  occupied.forEach(base => { const destination = base === 'first' ? 'second' : base === 'second' ? 'third' : 'home'; if (destination === 'home') runs += 1; else next[destination] = true; });
  return { ...state, runs: state.runs + runs, bases: next, message: aggressiveness === 'aggressive' ? 'Aggressive baserunning! Your runners take the extra base.' : 'Runners advance safely on the read.' };
}

function resolveSoccerPass(state, lane, roll = Math.random(), passer = {}, receiver = {}, defender = {}) {
  if (!LANES.includes(lane)) throw new TypeError('Choose a passing lane.');
  const passing = Number(passer.passing) || 65; const pace = Number(receiver.pace) || 65; const tackling = Number(defender.tackling) || 70;
  const successChance = Math.max(.2, Math.min(.95, .64 + (passing - 65) / 220 + (pace - 65) / 400 - (tackling - 65) / 280));
  const success = roll < successChance;
  return { ...state, passAdvantage: success ? .1 : -.08, message: success ? 'Sharp pass into the ' + lane + ' channel. Your attacker receives in stride.' : 'The defender reads the passing lane and intercepts. Recover your shape.' };
}

function resolveHockeyCheck(state, lane, roll = Math.random(), skater = {}, opponent = {}) {
  if (!LANES.includes(lane)) throw new TypeError('Choose a checking lane.');
  const strength = Number(skater.checking) || 65; const balance = Number(opponent.balance) || 70;
  const successChance = Math.max(.15, Math.min(.92, .58 + (strength - 65) / 220 - (balance - 70) / 260));
  const success = roll < successChance;
  return { ...state, checkAdvantage: success ? .12 : -.05, message: success ? 'Clean body check in the ' + lane + ' lane. You recover possession and create a shooting chance.' : 'The opponent absorbs the check and keeps the puck. Stay disciplined.' };
}

function resolveBaseballFielding(state, lane, roll = Math.random(), fielder = {}, cpuBatter = {}) {
  if (!LANES.includes(lane)) throw new TypeError('Choose a fielding lane.');
  const range = Number(fielder.range) || 70; const arm = Number(fielder.arm) || 70; const batterSpeed = Number(cpuBatter.speed) || 70;
  const successChance = Math.max(.15, Math.min(.9, .52 + (range - 70) / 180 + (arm - 70) / 320 - (batterSpeed - 70) / 260));
  const out = roll < successChance;
  return { ...state, fieldingOuts: Number(state.fieldingOuts || 0) + (out ? 1 : 0), cpuRunsAllowed: Number(state.cpuRunsAllowed || 0) + (out ? 0 : 1), message: out ? 'Great range and a strong throw from the ' + lane + ' side. Batter retired.' : 'The CPU batter beats the throw. Work on your first step and arm accuracy.' };
}

function resolveHockeyPass(state, lane, roll = Math.random(), passer = {}, receiver = {}, defender = {}) {
  if (!LANES.includes(lane)) throw new TypeError('Choose a passing lane.');
  const passing = Number(passer.passing) || 65; const hands = Number(receiver.hands) || 65; const stick = Number(defender.stickChecking) || 70;
  const success = roll < Math.max(.2, Math.min(.95, .65 + (passing - 65) / 230 + (hands - 65) / 400 - (stick - 70) / 300));
  return { ...state, checkAdvantage: success ? .1 : -.06, message: success ? 'Tape-to-tape pass through the ' + lane + ' lane. One-timer chance created.' : 'The defender breaks up the pass and disrupts the cycle.' };
}

function resolveBasketballDefense(state, lane, roll = Math.random(), defender = {}, attacker = {}) {
  if (!LANES.includes(lane)) throw new TypeError('Choose a defensive lane.');
  const defense = Number(defender.defense) || 70; const speed = Number(defender.speed) || 70; const shooting = Number(attacker.shooting) || 75;
  const stop = roll < Math.max(.12, Math.min(.88, .48 + (defense - 70) / 180 + (speed - 70) / 300 - (shooting - 75) / 280));
  return { ...state, defensiveStops: Number(state.defensiveStops || 0) + (stop ? 1 : 0), defenseBoost: stop ? .18 : 0, driveAdvantage: stop ? .08 : -.08, message: stop ? 'You cut off the ' + lane + ' lane and force a pickup. Defensive stop!' : 'The CPU beats your stance to the ' + lane + ' side. Recover and contest.' };
}

function resolveSoccerDefense(state, lane, roll = Math.random(), defender = {}, attacker = {}) {
  if (!LANES.includes(lane)) throw new TypeError('Choose a defensive lane.');
  const tackling = Number(defender.tackling) || 70; const pace = Number(attacker.pace) || 78; const positioning = Number(defender.composure) || 70;
  const won = roll < Math.max(.12, Math.min(.9, .52 + (tackling - 70) / 180 + (positioning - 70) / 350 - (pace - 78) / 260));
  return { ...state, defensiveStops: Number(state.defensiveStops || 0) + (won ? 1 : 0), passAdvantage: won ? .1 : -.1, message: won ? 'You step across the ' + lane + ' channel, win the tackle, and launch a counterattack.' : 'The attacker slips past your challenge. Track back and protect the box.' };
}

module.exports = { advanceBaseRunners, answerTrivia, playBaseballPitch, playBasketballShot, resolveBaseballFielding, resolveBasketballDefense, resolveBasketballDrive, resolveHockeyCheck, resolveHockeyPass, resolveSoccerDefense, resolveSoccerPass, takeHockeyShot, takePenalty };
