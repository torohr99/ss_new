'use client';

import { useEffect, useState } from 'react';
import { readArcadeBest, writeArcadeBest } from '../../lib/games/arcadeRecords';
import {
  createInitialGameState,
  getFieldGoalSuccessChance,
  resolveKick,
  resolvePass,
  resolveRun
} from '../../lib/games/gridironRushEngine';

const LANES = [
  { id: 'left', label: 'LEFT', key: '←' },
  { id: 'middle', label: 'MIDDLE', key: '↑' },
  { id: 'right', label: 'RIGHT', key: '→' }
];

export default function GridironRushGame() {
  const [game, setGame] = useState(createInitialGameState);
  const [playType, setPlayType] = useState('run');
  const [bestScore, setBestScore] = useState(0);
  useEffect(() => { setBestScore(readArcadeBest('gridiron-rush')); }, []);
  useEffect(() => { if (game.status === 'touchdown') setBestScore(best => { const next = Math.max(best, game.score); writeArcadeBest('gridiron-rush', next); return next; }); }, [game.status, game.score]);

  const run = lane => {
    setGame(current => playType === 'pass' ? resolvePass(current, lane) : resolveRun(current, lane));
  };

  const kick = () => {
    setGame(current => resolveKick(current));
    setPlayType('run');
  };

  const reset = () => {
    setGame(current => ({ ...createInitialGameState(), score: current.score, plays: current.plays, possession: current.possession }));
    setPlayType('run');
  };

  useEffect(() => {
    const handleKeyDown = event => {
      const laneByKey = {
        ArrowLeft: 'left',
        ArrowUp: 'middle',
        ArrowRight: 'right'
      };
      const lane = laneByKey[event.key];
      if (!lane || playType === 'kick') return;
      event.preventDefault();
      setGame(current => playType === 'pass' ? resolvePass(current, lane) : resolveRun(current, lane));
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [playType]);

  return (
    <section className="post-card" style={{ padding: 'clamp(1rem, 3vw, 2rem)', overflow: 'hidden' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <div>
          <p style={{ color: 'var(--text-secondary)', margin: 0 }}>ARCADE DRIVE</p>
          <h2 style={{ margin: '0.25rem 0' }}>Gridiron Rush</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '.85rem' }}>Choose a {playType} lane</p>
        </div>
        <div style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap' }}>
          <strong>Score: {game.score}</strong>
          <strong>Best: {bestScore}</strong>
          <strong>Plays: {game.plays}</strong>
        </div>
      </div>

      <div
        aria-label={`Football field. Ball at the ${game.yardLine} yard line.`}
        style={{
          margin: '1.5rem 0',
          padding: '1.25rem',
          borderRadius: '14px',
          border: '2px solid rgba(255,255,255,.35)',
          background: 'repeating-linear-gradient(90deg, #176b3b 0, #176b3b 9.5%, #1b7844 9.5%, #1b7844 19%)',
          color: '#fff',
          minHeight: '190px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          boxShadow: 'inset 0 0 0 2px rgba(255,255,255,.12)'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, letterSpacing: '.08em' }}>
          <span>HOME</span><span>END ZONE</span>
        </div>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '2.75rem', lineHeight: 1 }}>🏈</div>
          <strong style={{ fontSize: '1.15rem' }}>BALL AT {game.yardLine}</strong>
          <div style={{ fontSize: '.85rem', opacity: .9 }}>YARDS TO GOAL</div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
          <span>20</span><span>40</span><span>50</span><span>40</span><span>20</span><span>GOAL</span>
        </div>
      </div>

      <div aria-label={`Ball at the ${game.yardLine} yard line; first down marker at the ${Math.min(100, game.yardLine + game.yardsToGo)} yard line`} style={{ margin: '-.5rem 0 1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '.5rem', fontSize: '.8rem', color: 'var(--text-secondary)', marginBottom: '.4rem' }}>
          <span>LINE OF SCRIMMAGE</span>
          <span>FIRST DOWN LINE</span>
        </div>
        <div style={{ height: '12px', position: 'relative', borderRadius: '999px', background: 'rgba(127,127,127,.2)', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${game.yardLine}%`, background: 'rgba(127,127,127,.32)' }} />
          <div style={{ position: 'absolute', left: `${game.yardLine}%`, top: '-2px', bottom: '-2px', width: '4px', background: '#fff', transform: 'translateX(-50%)' }} />
          <div style={{ position: 'absolute', left: `${Math.min(100, game.yardLine + game.yardsToGo)}%`, top: 0, bottom: 0, width: '3px', background: '#facc15', transform: 'translateX(-50%)' }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '.8rem', color: 'var(--text-secondary)', marginTop: '.35rem' }}>
          <span>{game.yardLine} yards advanced</span>
          <span>{game.yardsToGo} to first down</span>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '.6rem', marginBottom: '.75rem' }}>
        <button type="button" className={playType === 'run' ? 'btn-primary' : 'btn-secondary'} aria-pressed={playType === 'run'} onClick={() => setPlayType('run')} style={{ flex: 1, minHeight: '48px' }}>Run play</button>
        <button type="button" className={playType === 'pass' ? 'btn-primary' : 'btn-secondary'} aria-pressed={playType === 'pass'} onClick={() => setPlayType('pass')} style={{ flex: 1, minHeight: '48px' }}>Pass play</button>
        {game.down === 4 && game.status !== 'touchdown' && <button type="button" className={playType === 'kick' ? 'btn-primary' : 'btn-secondary'} aria-pressed={playType === 'kick'} onClick={() => setPlayType('kick')} style={{ flex: 1, minHeight: '48px' }}>Field goal</button>}
      </div>

      {playType === 'kick' ? (
        <button type="button" className="btn-primary" onClick={kick} disabled={game.down !== 4 || game.status === 'touchdown'} style={{ width: '100%', minHeight: '76px' }}>
          <span style={{ display: 'block', fontSize: '1.2rem' }}>🏈 Attempt field goal</span>
          <span style={{ display: 'block', fontSize: '.85rem', fontWeight: 500 }}>Estimated distance: {117 - game.yardLine} yards · {Math.round(getFieldGoalSuccessChance(game.yardLine) * 100)}% estimated make chance · 3 points</span>
        </button>
      ) : (
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '.75rem' }}>
        {LANES.map(lane => (
          <button
            key={lane.id}
            type="button"
            onClick={() => run(lane.id)}
            disabled={game.status === 'touchdown'}
            className="btn-primary"
            style={{ minHeight: '76px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '.2rem' }}
          >
            <span aria-hidden="true" style={{ fontSize: '1.35rem' }}>{lane.key}</span>
            <span>{lane.label}</span>
          </button>
        ))}
      </div>
      )}

      <div aria-live="polite" style={{ marginTop: '1rem', padding: '1rem', borderRadius: '10px', background: 'var(--bg-secondary, rgba(127,127,127,.12))' }}>
        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', fontWeight: 700 }}>
          <span>{game.down}{game.down === 1 ? 'st' : game.down === 2 ? 'nd' : game.down === 3 ? 'rd' : 'th'} DOWN</span>
          <span>{game.yardsToGo} TO GO</span>
          <span>POSSESSION {game.possession}</span>
        </div>
        <p style={{ margin: '.5rem 0 0' }}>{game.message}</p>
      </div>

      {game.status === 'touchdown' ? (
        <div style={{ marginTop: '1rem' }}>
          <div role="status" style={{ textAlign: 'center', padding: '1rem', borderRadius: '12px', background: 'linear-gradient(135deg, rgba(234,179,8,.22), rgba(34,197,94,.18))', fontSize: '1.2rem', fontWeight: 900 }}>🎉 TOUCHDOWN! +7 POINTS 🎉</div>
          <button type="button" className="btn-primary" onClick={reset} style={{ width: '100%', marginTop: '.75rem' }}>
          Start a new drive
          </button>
        </div>
      ) : (
        <p style={{ color: 'var(--text-secondary)', textAlign: 'center', margin: '1rem 0 0', fontSize: '.9rem' }}>
          Choose run or pass, then use ←, ↑, → or tap a lane. Outside lanes favor rushing gains; the middle adds a passing bonus. On fourth down, you can attempt a field goal for three points.
        </p>
      )}
    </section>
  );
}
