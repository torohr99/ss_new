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
  { question: 'What is the name of the championship game of the NFL season?', answers: ['World Series', 'Stanley Cup Final', 'Super Bowl', 'NBA Finals'], correct: 2, explanation: 'The NFL champion is decided in the Super Bowl.' },
  { question: 'How many downs does an NFL offense have to gain 10 yards?', answers: ['2', '3', '4', '5'], correct: 2, explanation: 'The offense gets four downs to reach the line to gain.' },
  { question: 'How many seconds are on a standard NBA shot clock?', answers: ['14', '20', '24', '30'], correct: 2, explanation: 'The NBA shot clock gives an offense 24 seconds.' },
  { question: 'How many feet apart are the bases on a regulation MLB diamond?', answers: ['60', '75', '90', '100'], correct: 2, explanation: 'The distance between each base is 90 feet.' },
  { question: 'How far is the soccer penalty spot from the goal line?', answers: ['8 yards', '10 yards', '12 yards', '15 yards'], correct: 2, explanation: 'Penalty kicks are taken from 12 yards out.' },
  { question: 'How many players from one hockey team are normally on the ice, including the goalie?', answers: ['5', '6', '7', '8'], correct: 1, explanation: 'A team normally has five skaters and one goalie on the ice.' }
];

const randomLane = () => DIRECTIONS[Math.floor(Math.random() * DIRECTIONS.length)].id;
const shuffleTrivia = () => {
  const questions = [...TRIVIA];
  for (let index = questions.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [questions[index], questions[swapIndex]] = [questions[swapIndex], questions[index]];
  }
  return questions;
};

const INITIAL = {
  basketball: { shots: 0, score: 0, streak: 0, bestStreak: 0, history: [], made: false, finished: false, message: 'Choose your shot and find your rhythm.' },
  baseball: { pitches: 0, strikes: 0, hits: 0, runs: 0, outs: 0, bases: { first: false, second: false, third: false }, pitchZone: 'middle', finished: false, message: 'Read the pitch and pick a batting zone.' },
  soccer: { shots: 0, goals: 0, history: [], keeperDirection: 'middle', finished: false, message: 'Read the keeper, pick your corner, and finish.' },
  hockey: { shots: 0, goals: 0, history: [], keeperDirection: 'middle', finished: false, message: 'Read the goalie and pick your release.' },
  trivia: { index: 0, score: 0, finished: false, message: 'Ten questions. 100 points for each correct answer.' }
};

export default function SportsMiniGame({ game }) {
  const [state, setState] = useState(() => ({ ...INITIAL[game], ...(['baseball', 'soccer', 'hockey'].includes(game) ? { [game === 'baseball' ? 'pitchZone' : 'keeperDirection']: randomLane() } : {}) }));
  const [lastTrivia, setLastTrivia] = useState(null);
  const [questionSet, setQuestionSet] = useState(shuffleTrivia);
  const [meter, setMeter] = useState(0);
  const resultValue = game === 'basketball' || game === 'trivia' ? state.score : game === 'baseball' ? state.runs : state.goals;
  const [bestResult, setBestResult] = useState(0);\n  const [opponentScore, setOpponentScore] = useState(0);\n  const [cpuMessage, setCpuMessage] = useState('The computer is ready. Make your move.');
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
    setLastTrivia(null);
    if (game === 'trivia') setQuestionSet(shuffleTrivia());
  };
  const action = fn => setState(current => fn(current));

  const shootBasketball = (distance, lane) => {\n    action(current => playBasketballShot(current, distance, lane, Math.random(), meter));\n    const made = Math.random() < (distance === 'three' ? 0.34 : 0.48);\n    if (made) setOpponentScore(score => score + (distance === 'three' ? 3 : 2));\n    setCpuMessage(made ? 'CPU answered with a bucket. You need to keep pace!' : 'CPU missed its response. Take advantage.');\n  };
  const swing = zone => setState(current => {
    const next = playBaseballPitch(current, zone, current.pitchZone, Math.random());
    return next.finished ? next : { ...next, pitchZone: randomLane() };
  });
  const penalty = direction => {\n    action(current => ({ ...takePenalty(current, direction, current.keeperDirection), keeperDirection: randomLane() }));\n    setCpuMessage('The computer goalkeeper read your shot. Change your target next time.');\n  };
  const hockey = (direction, power) => {\n    action(current => ({ ...takeHockeyShot(current, direction, current.keeperDirection, power), keeperDirection: randomLane() }));\n    setCpuMessage(power === 'slap' ? 'The goalie tracked the heavy shot. Mix in a quick release.' : 'The goalie is adjusting. Change your release point.');\n  };
  const trivia = index => {
    const question = questionSet[state.index];
    const result = answerTrivia(state, index, questionSet);
    setLastTrivia({ question: question.question, correct: index === question.correct, correctAnswer: question.answers[question.correct], explanation: question.explanation });
    setState(result);
  };

  return (
    <section className="post-card" style={{ padding: 'clamp(1rem, 3vw, 2rem)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <div>
          <p style={{ color: 'var(--text-secondary)', margin: 0 }}>SPORTSMACK ARCADE</p>
          <h2 style={{ margin: '.2rem 0' }}>{({ basketball: 'Court Kings', baseball: 'Diamond Duel', soccer: 'Matchday Mayhem', hockey: 'Breakaway Blitz', trivia: 'Sports IQ' })[game]}</h2>
        </div>
        <div style={{ textAlign: 'right' }}>
          <strong>{game === 'basketball' ? `${state.score} PTS · ${state.shots}/10 SHOTS · 🔥 ${state.streak} STREAK` : game === 'baseball' ? `${state.runs} RUNS · ${state.outs}/3 OUTS` : game === 'trivia' ? `${state.score} PTS · ${state.index}/${questionSet.length}` : `${state.goals} GOALS · ${state.shots}/5 SHOTS`}</strong>
          <div style={{ color: 'var(--text-secondary)', fontSize: '.8rem', marginTop: '.2rem' }}>BEST THIS VISIT: {bestResult}{game === 'basketball' || game === 'trivia' ? ' PTS' : game === 'baseball' ? ' RUNS' : ' GOALS'}</div>
          {game === 'basketball' && <div style={{ color: 'var(--text-secondary)', fontSize: '.8rem' }}>ROUND BEST STREAK: {state.bestStreak || 0}</div>}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: '.5rem', alignItems: 'center', marginTop: '1rem', padding: '.85rem', borderRadius: '12px', background: '#111c2b', color: '#fff', textAlign: 'center' }}>
        <div><div style={{ fontSize: '.7rem', color: '#9fb3c8', fontWeight: 800 }}>YOU</div><strong style={{ fontSize: '1.35rem' }}>{game === 'baseball' ? state.runs : game === 'soccer' || game === 'hockey' ? state.goals : state.score}</strong></div>
        <div style={{ fontSize: '.72rem', color: '#a9bacb', fontWeight: 900 }}>VS</div>
        <div><div style={{ fontSize: '.7rem', color: '#9fb3c8', fontWeight: 800 }}>{game === 'baseball' ? 'CPU PITCHER' : game === 'soccer' || game === 'hockey' ? 'CPU GOALIE SAVES' : 'CPU'}</div><strong style={{ fontSize: '1.35rem' }}>{game === 'baseball' ? state.strikes + state.outs : game === 'soccer' || game === 'hockey' ? state.shots - state.goals : opponentScore}</strong></div>
      </div>
      <p style={{ margin: '.5rem 0 0', color: 'var(--text-secondary)', fontSize: '.85rem', textAlign: 'center' }}>{cpuMessage}</p>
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
