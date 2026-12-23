const LANES = ['left', 'middle', 'right'];

function playBasketballShot(state, distance, lane, roll = Math.random(), timing = 50, skills = {}) {
  if (!['two', 'three'].includes(distance) || !LANES.includes(lane)) {
    throw new TypeError('Choose a valid shot and lane.');
  }
  if (state.finished) return state;
  const timingBonus = timing >= 42 && timing <= 58 ? 0.22 : timing >= 30 && timing <= 70 ? 0 : -0.18;
  const skillBonus = ((Number(skills.shooting) || 65) - 65) / 220 + ((Number(skills.release) || 65) - 65) / 350;\n  const successChance = Math.max(0.05, Math.min(0.98, (distance === 'two' ? 0.72 : 0.42) + (lane === 'middle' ? 0.05 : 0) + timingBonus + skillBonus));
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
    message: made ? `BUCKET! +${distance === 'three' ? 3 : 2} points.` : 'Off the rim. Reset and get the next one.'
  };
}

function playBaseballPitch(state, zone, pitchZone, contactRoll = Math.random(), skills = {}) {
  if (!LANES.includes(zone) || !LANES.includes(pitchZone)) {
    throw new TypeError('Choose a valid batting zone.');
  }
  if (state.finished) return state;
  const contactChance = Math.max(.35, Math.min(.92, .72 + ((Number(skills.contact) || 65) - 65) / 220));\n  const contact = zone === pitchZone && contactRoll < contactChance;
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
  const finishing = ((Number(skills.finishing) || 65) - 65) / 240;\n  const goal = roll < Math.max(.04, Math.min(.96, (direction === keeperDirection ? 0.12 : 0.82) + finishing));
  const shots = state.shots + 1;
  const goals = state.goals + (goal ? 1 : 0);
  return {
    shots,
    goals,
    history: [...(state.history || []), goal],
    finished: shots >= 5,
    message: goal ? 'GOAL! Pick your spot and bury it.' : 'SAVED! The keeper guessed correctly.'
  };
}

function takeHockeyShot(state, direction, goalieDirection, power = 'wrist', roll = Math.random(), skills = {}) {
  if (!LANES.includes(direction) || !LANES.includes(goalieDirection) || !['wrist', 'slap'].includes(power)) {
    throw new TypeError('Choose a valid shot.');
  }
  if (state.finished) return state;
  if (!Number.isFinite(roll) || roll < 0 || roll > 1) throw new TypeError('Choose a valid shot.');
  const accuracy = ((Number(skills.accuracy) || 65) - 65) / 260;\n  const powerBonus = power === 'slap' ? ((Number(skills.power) || 65) - 65) / 320 : 0;\n  const goal = roll < Math.max(.04, Math.min(.96, (direction === goalieDirection ? (power === 'slap' ? 0.28 : 0.1) : (power === 'slap' ? 0.72 : 0.84)) + accuracy + powerBonus));
  const shots = state.shots + 1;
  const goals = state.goals + (goal ? 1 : 0);
  return {
    shots,
    goals,
    history: [...(state.history || []), goal],
    finished: shots >= 5,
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

module.exports = { answerTrivia, playBaseballPitch, playBasketballShot, takeHockeyShot, takePenalty };
