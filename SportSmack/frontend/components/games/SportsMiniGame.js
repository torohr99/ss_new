'use client';

import { useEffect, useState } from 'react';
import { readArcadeBest, writeArcadeBest } from '../../lib/games/arcadeRecords';
import {
  answerTrivia,
  playBaseballPitch,
  playBasketballShot,
  takeHockeyShot,
  takePenalty
} from '../../lib/games/miniGameEngine';

const DIRECTIONS = [
  { id: 'left', label: 'LEFT' },
  { id: 'middle', label: 'CENTER' },
  { id: 'right', label: 'RIGHT' }
];

const TRIVIA = [
  { question: 'How many points is a free throw worth in basketball?', answers: ['1', '2', '3', '4'], correct: 0, explanation: 'A made free throw is worth one point.' },
  { question: 'How many strikes make an out in baseball?', answers: ['2', '3', '4', '5'], correct: 1, explanation: 'Three strikes make a strikeout.' },
  { question: 'How many players from one soccer team are on the field at kickoff?', answers: ['9', '10', '11', '12'], correct: 2, explanation: 'A team starts with eleven players on the field.' },
  { question: 'How long is a regulation NHL game, excluding overtime?', answers: ['45 minutes', '60 minutes', '75 minutes', '90 minutes'], correct: 1, explanation: 'Three 20-minute periods make 60 minutes.' },
  { question: 'What is the name of the NFL championship game?', answers: ['World Series', 'Stanley Cup Final', 'Super Bowl', 'NBA Finals'], correct: 2, explanation: 'The NFL champion is decided in the Super Bowl.' },
  { question: 'How many downs does an NFL offense have to gain 10 yards?', answers: ['2', '3', '4', '5'], correct: 2, explanation: 'The offense gets four downs to reach the line to gain.' },
  { question: 'How many seconds are on a standard NBA shot clock?', answers: ['14', '20', '24', '30'], correct: 2, explanation: 'The NBA shot clock gives an offense 24 seconds.' },
  { question: 'How far apart are the bases on a regulation MLB diamond?', answers: ['60 feet', '75 feet', '90 feet', '100 feet'], correct: 2, explanation: 'The distance between each base is 90 feet.' },
  { question: 'How far is the soccer penalty spot from the goal line?', answers: ['8 yards', '10 yards', '12 yards', '15 yards'], correct: 2, explanation: 'Penalty kicks are taken from 12 yards out.' },
  { question: 'How many players from one hockey team are normally on the ice, including the goalie?', answers: ['5', '6', '7', '8'], correct: 1, explanation: 'A team normally has five skaters and one goalie on the ice.' },
  { question: 'How many points is a touchdown worth before the try?', answers: ['3', '6', '7', '8'], correct: 1, explanation: 'A touchdown is worth six points; the conversion comes afterward.' },
  { question: 'How many innings are in a standard MLB game?', answers: ['6', '7', '8', '9'], correct: 3, explanation: 'A regulation MLB game has nine innings.' },
  { question: 'How many points is a shot made from beyond the NBA three-point line?', answers: ['2', '3', '4', '5'], correct: 1, explanation: 'A successful shot from beyond the arc is worth three.' },
  { question: 'What is a soccer hat-trick?', answers: ['Two goals', 'Three goals by one player', 'Three assists', 'A penalty save'], correct: 1, explanation: 'A hat-trick is three goals by one player in a match.' },
  { question: 'What trophy is awarded to the NHL playoff champion?', answers: ['Larry O’Brien Trophy', 'Commissioner’s Trophy', 'Stanley Cup', 'Heisman Trophy'], correct: 2, explanation: 'The Stanley Cup is awarded to the NHL playoff champion.' },
  { question: 'What is the term for a basketball player reaching double digits in three statistical categories?', answers: ['Triple-double', 'Double-double', 'Hat-trick', 'Three-point play'], correct: 0, explanation: 'A triple-double means at least ten in three statistical categories.' },
  { question: 'How many points is a safety worth in American football?', answers: ['1', '2', '3', '6'], correct: 1, explanation: 'A safety awards two points to the defensive team.' },
  { question: 'What is a birdie in golf?', answers: ['One over par', 'Two over par', 'One under par', 'Even par'], correct: 2, explanation: 'A birdie is one stroke under par on a hole.' },
  { question: 'How many events are in a decathlon?', answers: ['7', '8', '10', '12'], correct: 2, explanation: 'A decathlon consists of ten track and field events.' },
  { question: 'What does a tennis score of deuce mean?', answers: ['15-all', '30-all', '40-all', 'Game point'], correct: 2, explanation: 'Deuce occurs when both players have reached 40.' },
  { question: 'How many points does a standard rugby union try award?', answers: ['3', '5', '6', '7'], correct: 1, explanation: 'A try is worth five points before the conversion.' },
  { question: 'Which race distance is approximately 26.2 miles?', answers: ['Half marathon', '10K', 'Marathon', '50K'], correct: 2, explanation: 'A marathon is 26 miles and 385 yards, about 26.2 miles.' },
  { question: 'In baseball, what is the term for a batter reaching second base on one hit?', answers: ['Single', 'Double', 'Triple', 'Home run'], correct: 1, explanation: 'A double is a hit that lets the batter reach second base.' },
  { question: 'How many players are on court for one volleyball team during play?', answers: ['5', '6', '7', '8'], correct: 1, explanation: 'Indoor volleyball teams have six players on court.' },
  { question: 'What does a yellow card mean in soccer?', answers: ['Goal awarded', 'Caution', 'Player substitution', 'Match over'], correct: 1, explanation: 'A yellow card is a formal caution.' },
  { question: 'What is the maximum score with one dart in a standard 501 game?', answers: ['20', '50', '60', '100'], correct: 2, explanation: 'A triple 20 scores 60 points.' },
  { question: 'How many points does a made free throw add in basketball?', answers: ['1', '2', '3', '4'], correct: 0, explanation: 'Free throws are worth one point.' },
  { question: 'What is the name of the area where a hockey goalie stands?', answers: ['Crease', 'Box', 'Circle', 'Slot'], correct: 0, explanation: 'The goalie protects the net from within the crease.' },
  { question: 'How many players start for one side in a standard baseball defensive lineup?', answers: ['7', '8', '9', '10'], correct: 2, explanation: 'Nine defensive players take the field.' },
  { question: 'In American football, what is a pick-six?', answers: ['Six rushing yards', 'Interception returned for touchdown', 'A six-point field goal', 'A two-point conversion'], correct: 1, explanation: 'A pick-six is an interception returned for a touchdown.' }
];

const randomLane = () => DIRECTIONS[Math.floor(Math.random() * DIRECTIONS.length)].id;
const shuffleTrivia = () => {
  const questions = [...TRIVIA];
  for (let index = questions.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [questions[index], questions[swapIndex]] = [questions[swapIndex], questions[index]];
  }
  return questions.slice(0, 10);
};

const INITIAL = {
  basketball: { shots: 0, score: 0, streak: 0, bestStreak: 0, history: [], made: false, finished: false, message: 'Choose your shot and find your rhythm.' },
  baseball: { pitches: 0, strikes: 0, hits: 0, runs: 0, outs: 0, bases: { first: false, second: false, third: false }, pitchZone: 'middle', finished: false, message: 'Read the pitch and pick a batting zone.' },
  soccer: { shots: 0, goals: 0, history: [], keeperDirection: 'middle', finished: false, message: 'Read the keeper, pick your corner, and finish.' },
  hockey: { shots: 0, goals: 0, history: [], keeperDirection: 'middle', finished: false, message: 'Read the goalie and pick your release.' },
  trivia: { index: 0, score: 0, finished: false, message: 'Ten random questions from a 30-question sports bank. 100 points for each correct answer.' }
};

export default function SportsMiniGame({ game }) {
  const [state, setState] = useState(() => ({ ...INITIAL[game], ...(['baseball', 'soccer', 'hockey'].includes(game) ? { [game === 'baseball' ? 'pitchZone' : 'keeperDirection']: randomLane() } : {}) }));
  const [lastTrivia, setLastTrivia] = useState(null);
  const [questionSet, setQuestionSet] = useState(shuffleTrivia);
  const [meter, setMeter] = useState(0);
  const resultValue = game === 'basketball' || game === 'trivia' ? state.score : game === 'baseball' ? state.runs : state.goals;
  const [bestResult, setBestResult] = useState(0);
  const [opponentScore, setOpponentScore] = useState(0);
  const [cpuMessage, setCpuMessage] = useState('The computer is ready. Make your move.');
  const [difficulty, setDifficulty] = useState('pro');
  const skillRoll = () => Math.max(0, Math.min(0.999999, Math.random() + (difficulty === 'rookie' ? -0.15 : difficulty === 'all-star' ? 0.12 : 0)));
  useEffect(() => { setBestResult(readArcadeBest(game)); }, [game]);
  const progress = game === 'basketball' ? state.shots / 10 : game === 'baseball' ? state.pitches / 12 : game === 'trivia' ? state.index / questionSet.length : state.shots / 5;
  useEffect(() => {
    if (state.finished) setBestResult(best => { const next = Math.max(best, resultValue); writeArcadeBest(game, next); return next; });
  }, [state.finished, resultValue]);
  useEffect(() => {
    if (game !== 'basketball' || state.finished) return undefined;
    const timer = setInterval(() => setMeter(value => value >= 96 ? 0 : value + 4), 60);
    return () => clearInterval(timer);
  }, [game, state.finished]);
  const reset = () => {
    setState({ ...INITIAL[game], ...(['baseball', 'soccer', 'hockey'].includes(game) ? { [game === 'baseball' ? 'pitchZone' : 'keeperDirection']: randomLane() } : {}) });
    setMeter(0);
    setOpponentScore(0);
    setCpuMessage('The computer is ready. Make your move.');
    setLastTrivia(null);
    if (game === 'trivia') setQuestionSet(shuffleTrivia());
  };
  const action = fn => setState(current => fn(current));

  const shootBasketball = (distance, lane) => {
    action(current => playBasketballShot(current, distance, lane, skillRoll(), meter));
    const made = Math.random() < (difficulty === 'rookie' ? 0.32 : difficulty === 'all-star' ? 0.58 : 0.45);
    if (made) setOpponentScore(score => score + (distance === 'three' ? 3 : 2));
    setCpuMessage(made ? 'CPU answered with a bucket. You need to keep pace!' : 'CPU missed its response. Take advantage.');
  };
  const swing = zone => {
    setState(current => {
      const next = playBaseballPitch(current, zone, current.pitchZone, skillRoll());
      return next.finished ? next : { ...next, pitchZone: randomLane() };
    });
    setCpuMessage('CPU pitcher changed speeds and location. Watch the next pitch and adjust your swing.');
  };
  const penalty = direction => {
    action(current => ({ ...takePenalty(current, direction, current.keeperDirection, skillRoll()), keeperDirection: randomLane() }));
    setCpuMessage('The computer goalkeeper read your shot. Change your target next time.');
  };
  const hockey = (direction, power) => {
    action(current => ({ ...takeHockeyShot(current, direction, current.keeperDirection, power, skillRoll()), keeperDirection: randomLane() }));
    setCpuMessage(power === 'slap' ? 'The goalie tracked the heavy shot. Mix in a quick release.' : 'The goalie is adjusting. Change your release point.');
  };
  const trivia = index => {
    const question = questionSet[state.index];
    const result = answerTrivia(state, index, questionSet);
    setLastTrivia({ question: question.question, correct: index === question.correct, correctAnswer: question.answers[question.correct], explanation: question.explanation });
    setState(result);
    const cpuCorrect = Math.random() < (difficulty === 'rookie' ? 0.48 : difficulty === 'all-star' ? 0.86 : 0.68);
    if (cpuCorrect) setOpponentScore(score => score + 100);
    setCpuMessage(cpuCorrect ? 'CPU got that one right too. Can you build a streak?' : 'CPU missed that question. You have the edge.');
  };

  return (
    <section className="post-card" style={{ padding: 'clamp(1rem, 3vw, 2rem)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <div>
          <p style={{ color: 'var(--text-secondary)', margin: 0 }}>SPORTSMACK ARCADE</p>
          <h2 style={{ margin: '.2rem 0' }}>{({ basketball: 'Court Kings', baseball: 'Diamond Duel', soccer: 'Matchday Mayhem', hockey: 'Breakaway Blitz', trivia: 'Sports IQ' })[game]}</h2>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '.75rem', flexWrap: 'wrap' }}>
          <label style={{ display: 'grid', gap: '.2rem', fontSize: '.7rem', color: 'var(--text-secondary)', fontWeight: 800 }}>CPU LEVEL<select value={difficulty} onChange={event => setDifficulty(event.target.value)} style={{ padding: '.45rem', borderRadius: 8 }}><option value="rookie">Rookie</option><option value="pro">Pro</option><option value="all-star">All-Star</option></select></label>
          <div style={{ textAlign: 'right' }}>
          <strong>{game === 'basketball' ? `${state.score} PTS · ${state.shots}/10 SHOTS · 🔥 ${state.streak} STREAK` : game === 'baseball' ? `${state.runs} RUNS · ${state.outs}/3 OUTS` : game === 'trivia' ? `${state.score} PTS · ${state.index}/${questionSet.length}` : `${state.goals} GOALS · ${state.shots}/5 SHOTS`}</strong>
          <div style={{ color: 'var(--text-secondary)', fontSize: '.8rem', marginTop: '.2rem' }}>BEST THIS VISIT: {bestResult}{game === 'basketball' || game === 'trivia' ? ' PTS' : game === 'baseball' ? ' RUNS' : ' GOALS'}</div>
          {game === 'basketball' && <div style={{ color: 'var(--text-secondary)', fontSize: '.8rem' }}>ROUND BEST STREAK: {state.bestStreak || 0}</div>}
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: '.5rem', alignItems: 'center', marginTop: '1rem', padding: '.85rem', borderRadius: '12px', background: '#111c2b', color: '#fff', textAlign: 'center' }}>
        <div><div style={{ fontSize: '.7rem', color: '#9fb3c8', fontWeight: 800 }}>YOU</div><strong style={{ fontSize: '1.35rem' }}>{game === 'baseball' ? state.runs : game === 'soccer' || game === 'hockey' ? state.goals : state.score}</strong></div>
        <div style={{ fontSize: '.72rem', color: '#a9bacb', fontWeight: 900 }}>VS</div>
        <div><div style={{ fontSize: '.7rem', color: '#9fb3c8', fontWeight: 800 }}>{game === 'baseball' ? 'CPU PITCHER' : game === 'soccer' || game === 'hockey' ? 'CPU GOALIE SAVES' : 'CPU'}</div><strong style={{ fontSize: '1.35rem' }}>{game === 'baseball' ? state.strikes + state.outs : game === 'soccer' || game === 'hockey' ? state.shots - state.goals : opponentScore}</strong></div>
      </div>
      <p style={{ margin: '.5rem 0 0', color: 'var(--text-secondary)', fontSize: '.85rem', textAlign: 'center' }}>{cpuMessage}</p>
      <div aria-label="Game arena with players and the computer opponent" style={{ marginTop: '1rem', minHeight: 146, borderRadius: 14, overflow: 'hidden', position: 'relative', border: '2px solid rgba(255,255,255,.28)', background: game === 'baseball' ? 'linear-gradient(135deg,#b8793d,#d9a65c 48%,#377b45)' : game === 'basketball' ? 'linear-gradient(135deg,#a95e2e,#d18a4d)' : game === 'soccer' ? 'linear-gradient(135deg,#176b3b,#2a8a4e)' : game === 'hockey' ? 'linear-gradient(135deg,#b9d8e9,#e8f4fb)' : 'linear-gradient(135deg,#172554,#312e81)' }}>
        {game === 'baseball' ? <><div style={{ position: 'absolute', width: 106, height: 106, left: '50%', top: 20, transform: 'translateX(-50%) rotate(45deg)', border: '2px solid rgba(255,255,255,.8)', background: 'rgba(238,196,132,.45)' }} /><span style={{ position: 'absolute', left: '50%', top: 42, transform: 'translateX(-50%)', fontSize: 25 }}>⚾</span><span style={{ position: 'absolute', left: '50%', bottom: 10, transform: 'translateX(-50%)', fontSize: 27 }}>🏏</span><span style={{ position: 'absolute', left: 'calc(50% - 70px)', top: 58 }}>🧤</span><span style={{ position: 'absolute', right: 'calc(50% - 70px)', top: 58 }}>🏃</span></> : game === 'basketball' ? <><div style={{ position: 'absolute', inset: 12, border: '2px solid rgba(255,255,255,.8)', borderRadius: 8 }} /><div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, borderLeft: '2px solid rgba(255,255,255,.7)' }} /><span style={{ position: 'absolute', left: '28%', bottom: 14, fontSize: 42 }}>🏀</span><span style={{ position: 'absolute', right: '27%', bottom: 18, fontSize: 38 }}>🧍</span><span style={{ position: 'absolute', right: 10, top: 8, fontSize: 30 }}>🏀</span></> : game === 'soccer' ? <><div style={{ position: 'absolute', left: '25%', right: '25%', top: 12, bottom: 12, border: '3px solid rgba(255,255,255,.85)', borderBottom: 0 }} /><div style={{ position: 'absolute', left: '35%', right: '35%', top: 12, height: 58, border: '2px solid rgba(255,255,255,.65)', borderBottom: 0 }} /><span style={{ position: 'absolute', left: '48%', top: 35, fontSize: 42 }}>🧤</span><span style={{ position: 'absolute', left: '48%', bottom: 6, fontSize: 34 }}>⚽</span><span style={{ position: 'absolute', left: '18%', bottom: 12, fontSize: 34 }}>🧍</span></> : game === 'hockey' ? <><div style={{ position: 'absolute', inset: 10, border: '3px solid rgba(255,255,255,.85)', borderRadius: 60 }} /><div style={{ position: 'absolute', left: '25%', right: '25%', top: 8, bottom: 8, borderLeft: '2px solid rgba(255,255,255,.6)', borderRight: '2px solid rgba(255,255,255,.6)' }} /><span style={{ position: 'absolute', left: '48%', top: 34, fontSize: 40 }}>🥅</span><span style={{ position: 'absolute', left: '30%', bottom: 8, fontSize: 32 }}>🏒</span><span style={{ position: 'absolute', right: '30%', bottom: 8, fontSize: 32 }}>🧍</span></> : <><span style={{ position: 'absolute', left: '50%', top: 20, transform: 'translateX(-50%)', fontSize: 42 }}>🏆</span><span style={{ position: 'absolute', left: '20%', bottom: 14, fontSize: 32 }}>🏃</span><span style={{ position: 'absolute', right: '20%', bottom: 14, fontSize: 32 }}>🧠</span></>}
        <span style={{ position: 'absolute', left: 10, top: 8, fontSize: 10, fontWeight: 900, letterSpacing: '.12em', color: game === 'hockey' ? '#17324d' : '#fff' }}>HOME TEAM</span>
        <span style={{ position: 'absolute', right: 10, top: 8, fontSize: 10, fontWeight: 900, letterSpacing: '.12em', color: game === 'hockey' ? '#17324d' : '#fff' }}>CPU OPPONENT</span>
      </div>
      <div style={{ marginTop: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '.75rem', color: 'var(--text-secondary)', marginBottom: '.35rem' }}>
          <span>ROUND PROGRESS</span>
          <span>{Math.round(progress * 100)}%</span>
        </div>
        <div role="progressbar" aria-label="Round progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} style={{ height: '8px', borderRadius: '999px', background: 'rgba(127,127,127,.2)', overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${Math.round(progress * 100)}%`, borderRadius: '999px', background: 'var(--accent-color)', transition: 'width .2s ease' }} />
        </div>
      </div>

      {['baseball', 'soccer', 'hockey'].includes(game) && !state.finished && (
        <div
          aria-label={game === 'baseball' ? `Pitch location: ${state.pitchZone}` : `Goalkeeper position: ${state.keeperDirection}`}
          style={{ margin: '1.25rem auto', maxWidth: '440px', padding: '1rem', borderRadius: '14px', background: game === 'baseball' ? 'rgba(127,127,127,.10)' : 'linear-gradient(180deg, rgba(30,100,160,.18), rgba(20,80,120,.08))', border: '1px solid var(--border-color, rgba(127,127,127,.25))' }}
        >
          <p style={{ textAlign: 'center', margin: '0 0 .75rem', fontSize: '.8rem', fontWeight: 800, letterSpacing: '.08em', color: 'var(--text-secondary)' }}>
            {game === 'baseball' ? 'PITCH TRACKER' : game === 'soccer' ? 'READ THE GOALKEEPER' : 'READ THE GOALIE'}
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '.5rem' }}>
            {DIRECTIONS.map(direction => {
              const active = game === 'baseball' ? state.pitchZone === direction.id : state.keeperDirection === direction.id;
              return (
                <div key={direction.id} style={{ minHeight: '76px', borderRadius: '10px', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: '.25rem', border: active ? '2px solid var(--accent-color)' : '1px solid rgba(127,127,127,.25)', background: active ? 'rgba(34,197,94,.16)' : 'rgba(127,127,127,.08)' }}>
                  <span aria-hidden="true" style={{ fontSize: '1.7rem' }}>{active ? (game === 'baseball' ? '⚾' : '🧤') : '·'}</span>
                  <strong style={{ fontSize: '.75rem' }}>{direction.label}</strong>
                  {active && <span style={{ fontSize: '.65rem', color: 'var(--accent-color)', fontWeight: 800 }}>{game === 'baseball' ? 'PITCH' : 'COVERED'}</span>}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {game === 'basketball' && !state.finished && (
        <div style={{ marginTop: '1.5rem' }}>
          <div role="img" aria-label="Basketball court and hoop" style={{ position: 'relative', height: '132px', maxWidth: '440px', margin: '0 auto 1rem', overflow: 'hidden', borderRadius: '14px', border: '2px solid rgba(255,255,255,.7)', background: 'linear-gradient(135deg, #a95e2e, #d18a4d 48%, #a95e2e)' }}>
            <div style={{ position: 'absolute', inset: '12px', border: '2px solid rgba(255,255,255,.8)', borderRadius: '8px' }} />
            <div style={{ position: 'absolute', left: '50%', top: '50%', width: '92px', height: '92px', border: '2px solid rgba(255,255,255,.8)', borderRadius: '50%', transform: 'translate(-50%, -50%)' }} />
            <div style={{ position: 'absolute', right: '18%', top: '50%', width: '54px', height: '54px', border: '3px solid rgba(255,255,255,.9)', borderRadius: '50%', transform: 'translate(50%, -50%)' }} />
            <div style={{ position: 'absolute', right: '18%', top: '50%', width: '34px', height: '5px', borderRadius: '5px', background: '#f97316', transform: 'translate(50%, -50%)' }} />
            <span aria-hidden="true" style={{ position: 'absolute', left: '50%', top: '50%', fontSize: '2.5rem', transform: 'translate(-50%, -50%)', filter: 'drop-shadow(0 3px 2px rgba(0,0,0,.3))' }}>🏀</span>
          </div>
          <h3 style={{ textAlign: 'center' }}>Choose your shot</h3>
          <p style={{ color: 'var(--text-secondary)', textAlign: 'center', margin: '.4rem 0 1rem' }}>Time your shot when the marker enters the green zone. Two-pointers are safer; threes are worth more. The center lane adds a small accuracy bonus.</p>
          <div aria-label={`Shot timing: ${meter} percent`} style={{ position: 'relative', height: '18px', borderRadius: '999px', background: 'linear-gradient(90deg, #b45309 0%, #b45309 30%, #16a34a 42%, #16a34a 58%, #b45309 70%, #b45309 100%)', margin: '0 auto 1rem', maxWidth: '520px', overflow: 'hidden' }}>
            <div style={{ position: 'absolute', top: 0, bottom: 0, left: `${meter}%`, width: '4px', background: '#fff', boxShadow: '0 0 8px #fff', transform: 'translateX(-50%)' }} />
          </div>
          <p style={{ textAlign: 'center', fontSize: '.8rem', color: 'var(--text-secondary)', margin: '-.4rem 0 1rem' }}>RELEASE: {meter}% · GREEN WINDOW: 42–58%</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '.6rem' }}>
            {DIRECTIONS.map(d => <button key={d.id} type="button" className="btn-secondary" onClick={() => shootBasketball('two', d.id)} style={{ minHeight: '64px' }}>{d.label}<br />2 PT</button>)}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '.6rem', marginTop: '.6rem' }}>
            {DIRECTIONS.map(d => <button key={d.id} type="button" className="btn-primary" onClick={() => shootBasketball('three', d.id)} style={{ minHeight: '64px' }}>{d.label}<br />3 PT</button>)}
          </div>
        </div>
      )}

      {game === 'baseball' && !state.finished && (
        <div style={{ marginTop: '1.5rem' }}>
          <div style={{ textAlign: 'center', fontSize: '4rem' }} aria-hidden="true">⚾</div>
          <h3 style={{ textAlign: 'center' }}>Read the pitch</h3>
          <p style={{ color: 'var(--text-secondary)', textAlign: 'center', margin: '.4rem 0 1rem' }}>The pitch is coming {state.pitchZone.toUpperCase()}. Choose that zone and swing for contact.</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '.6rem' }}>
            {DIRECTIONS.map(d => <button key={d.id} type="button" className="btn-primary" onClick={() => swing(d.id)} style={{ minHeight: '72px' }}>Swing<br />{d.label}</button>)}
          </div>
          <div aria-label={`Runners on base: first ${state.bases.first ? 'occupied' : 'empty'}, second ${state.bases.second ? 'occupied' : 'empty'}, third ${state.bases.third ? 'occupied' : 'empty'}`} style={{ display: 'flex', justifyContent: 'center', gap: '.6rem', marginTop: '1rem', flexWrap: 'wrap' }}>
            {[['first', '1ST'], ['second', '2ND'], ['third', '3RD']].map(([base, label]) => <div key={base} style={{ minWidth: '76px', textAlign: 'center', padding: '.55rem', borderRadius: '9px', border: state.bases[base] ? '2px solid var(--accent-color)' : '1px solid rgba(127,127,127,.3)', background: state.bases[base] ? 'rgba(34,197,94,.14)' : 'rgba(127,127,127,.08)' }}><strong>{state.bases[base] ? '🏃' : '—'}</strong><div style={{ fontSize: '.7rem', marginTop: '.2rem' }}>{label}</div></div>)}
          </div>
          <p style={{ color: 'var(--text-secondary)', textAlign: 'center', marginTop: '.75rem' }}>Pitches: {state.pitches}/12 · Hits: {state.hits} · Strikes: {state.strikes}</p>
        </div>
      )}

      {game === 'soccer' && !state.finished && (
        <div style={{ marginTop: '1.5rem' }}>
          <div style={{ textAlign: 'center', fontSize: '4rem' }} aria-hidden="true">🥅</div>
          <h3 style={{ textAlign: 'center' }}>Penalty shootout</h3>
          <p style={{ color: 'var(--text-secondary)', textAlign: 'center', margin: '.4rem 0 1rem' }}>Five kicks. Read the keeper's early commitment and shoot for the opposite side.</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '.6rem' }}>
            {DIRECTIONS.map(d => <button key={d.id} type="button" className="btn-primary" onClick={() => penalty(d.id)} aria-label={`Shoot ${d.label.toLowerCase()}`} style={{ minHeight: '72px' }}>{d.label}<br />SHOOT</button>)}
          </div>
        </div>
      )}

      {game === 'hockey' && !state.finished && (
        <div style={{ marginTop: '1.5rem' }}>
          <div style={{ textAlign: 'center', fontSize: '4rem' }} aria-hidden="true">🏒</div>
          <h3 style={{ textAlign: 'center' }}>Shootout showdown</h3>
          <p style={{ color: 'var(--text-secondary)', textAlign: 'center', margin: '.4rem 0 1rem' }}>Five attempts. Read the goalie's stance and aim away from the pressure. Wrist shots are quick; slap shots are powerful.</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '.6rem' }}>
            {DIRECTIONS.map(d => <button key={d.id} type="button" className="btn-secondary" onClick={() => hockey(d.id, 'wrist')} aria-label={`Wrist shot ${d.label.toLowerCase()}`} style={{ minHeight: '64px' }}>{d.label}<br />WRIST</button>)}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '.6rem', marginTop: '.6rem' }}>
            {DIRECTIONS.map(d => <button key={d.id} type="button" className="btn-primary" onClick={() => hockey(d.id, 'slap')} aria-label={`Slap shot ${d.label.toLowerCase()}`} style={{ minHeight: '64px' }}>{d.label}<br />SLAP</button>)}
          </div>
        </div>
      )}

      {['basketball', 'soccer', 'hockey'].includes(game) && (
        <div aria-label="Shot-by-shot scorecard" style={{ display: 'flex', justifyContent: 'center', gap: '.45rem', flexWrap: 'wrap', marginTop: '1rem' }}>
          {Array.from({ length: game === 'basketball' ? 10 : 5 }, (_, index) => {
            const result = state.history[index];
            return (
              <div key={index} aria-label={result === undefined ? `Attempt ${index + 1}, not taken` : `Attempt ${index + 1}, ${result ? 'scored' : 'missed'}`} style={{ width: game === 'basketball' ? '30px' : '42px', height: '34px', borderRadius: '8px', display: 'grid', placeItems: 'center', fontSize: '.75rem', fontWeight: 800, color: result === undefined ? 'var(--text-secondary)' : '#fff', background: result === true ? '#15803d' : result === false ? '#b91c1c' : 'rgba(127,127,127,.15)', border: '1px solid rgba(127,127,127,.25)' }}>
                {result === undefined ? index + 1 : result ? '✓' : '×'}
              </div>
            );
          })}
        </div>
      )}

      {game === 'trivia' && !state.finished && (
        <div style={{ marginTop: '1.5rem' }}>
          <div style={{ textAlign: 'center', fontSize: '3rem' }} aria-hidden="true">🧠</div>
          <p style={{ color: 'var(--text-secondary)', textAlign: 'center' }}>QUESTION {state.index + 1} OF {questionSet.length}</p>
          <h3 style={{ textAlign: 'center', margin: '1rem 0' }}>{questionSet[state.index].question}</h3>
          <div style={{ display: 'grid', gap: '.6rem' }}>
            {questionSet[state.index].answers.map((answer, index) => <button key={answer} type="button" className="btn-secondary" onClick={() => trivia(index)} style={{ padding: '.85rem', textAlign: 'left' }}>{answer}</button>)}
          </div>
          {lastTrivia && <div aria-live="polite" style={{ marginTop: '1rem', padding: '.85rem', borderRadius: '10px', border: '1px solid rgba(127,127,127,.25)', background: 'rgba(127,127,127,.08)' }}><p style={{ margin: '0 0 .35rem', color: 'var(--text-secondary)', fontSize: '.85rem' }}>Previous question: {lastTrivia.question}</p><strong style={{ color: lastTrivia.correct ? '#4ade80' : 'var(--text-primary)' }}>{lastTrivia.correct ? 'Correct answer!' : 'Not quite — here is the answer:'}</strong><p style={{ margin: '.35rem 0', fontWeight: 700 }}>{lastTrivia.correctAnswer}</p><p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '.9rem' }}>{lastTrivia.explanation}</p></div>}
        </div>
      )}

      <p aria-live="polite" style={{ marginTop: '1.25rem', padding: '.9rem', borderRadius: '10px', background: 'rgba(127,127,127,.12)' }}>{state.message}</p>
      {state.finished && (
        <div style={{ textAlign: 'center', marginTop: '1rem' }}>
          <h3>{game === 'trivia' ? `Final score: ${state.score} · CPU: ${opponentScore}` : game === 'basketball' ? `Final score: ${state.score} points · CPU: ${opponentScore}` : game === 'baseball' ? `Final score: ${state.runs} runs` : `Shootout result: ${state.goals}/5 · CPU goalie saves: ${state.shots - state.goals}`}</h3>
          <p style={{ color: 'var(--text-secondary)', margin: '.5rem 0 1rem' }}>Play again and beat your last result.</p>
          <button type="button" className="btn-primary" onClick={reset}>Play again</button>
        </div>
      )}
    </section>
  );
}
