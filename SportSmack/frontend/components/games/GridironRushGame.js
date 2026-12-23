'use client';

import { useEffect, useMemo, useState } from 'react';
import { readArcadeBest, writeArcadeBest } from '../../lib/games/arcadeRecords';
import {
  createInitialGameState,
  getFieldGoalSuccessChance,
  resolveKick,
  resolvePass,
  resolveRun
} from '../../lib/games/gridironRushEngine';

const PLAYERS = [
  { id: 'QB', name: 'M. Carter', role: 'QB', x: 50, y: 76, color: '#f8fafc' },
  { id: 'RB', name: 'J. Brooks', role: 'RB', x: 50, y: 91, color: '#f8fafc' },
  { id: 'WR1', name: 'A. Reed', role: 'WR', x: 12, y: 72, color: '#f8fafc' },
  { id: 'WR2', name: 'D. Price', role: 'WR', x: 88, y: 72, color: '#f8fafc' },
  { id: 'TE', name: 'T. Wells', role: 'TE', x: 69, y: 78, color: '#f8fafc' }
];
const DEFENDERS = [
  { id: 'CB1', x: 12, y: 45 }, { id: 'CB2', x: 88, y: 45 },
  { id: 'LB1', x: 40, y: 48 }, { id: 'LB2', x: 60, y: 48 },
  { id: 'S1', x: 28, y: 23 }, { id: 'S2', x: 72, y: 23 }
];
const TARGETS = [
  { id: 'WR1', label: 'A. Reed', route: 'SLANT', lane: 'left' },
  { id: 'TE', label: 'T. Wells', route: 'CURL', lane: 'middle' },
  { id: 'WR2', label: 'D. Price', route: 'GO ROUTE', lane: 'right' }
];
const buttonStyle = { minHeight: 54, borderRadius: 10, fontWeight: 800 };

export default function GridironRushGame() {
  const [game, setGame] = useState(createInitialGameState);
  const [playType, setPlayType] = useState('pass');
  const [target, setTarget] = useState('WR1');
  const [opponentScore, setOpponentScore] = useState(0);
  const [lastPlay, setLastPlay] = useState('Choose a play. Your offense is on the field; the computer controls the defense.');
  const [bestScore, setBestScore] = useState(0);
  const [driveNumber, setDriveNumber] = useState(1);
  const [difficulty, setDifficulty] = useState('rookie');
  const [gameOver, setGameOver] = useState(false);
  const targetInfo = TARGETS.find(item => item.id === target) || TARGETS[0];
  const downLabel = ['1ST', '2ND', '3RD', '4TH'][game.down - 1];

  useEffect(() => { setBestScore(readArcadeBest('gridiron-rush')); }, []);
  useEffect(() => {
    if (gameOver) setBestScore(best => {
      const next = Math.max(best, game.score);
      writeArcadeBest('gridiron-rush', next);
      return next;
    });
  }, [gameOver, game.score]);

  const coverage = useMemo(() => {
    const choices = ['Cover 2', 'Man coverage', 'Blitz', 'Zone shell'];
    return choices[(game.plays + driveNumber * 3) % choices.length];
  }, [game.plays, driveNumber]);

  const finishPlay = next => {
    const turnover = next.possession > game.possession;
    if (turnover) {
      const cpuRoll = Math.random();
      const points = cpuRoll < (difficulty === 'pro' ? .62 : difficulty === 'all-pro' ? .72 : .48)
        ? (cpuRoll < .16 ? 7 : 3) : 0;
      setOpponentScore(score => score + points);
      setLastPlay(points ? `Turnover! The CPU answered with ${points === 7 ? 'a touchdown' : 'a field goal'}.` : 'Turnover! Your defense forced a quick stop.');
    } else {
      setLastPlay(next.message);
    }
    setGame(next);
    if (next.plays >= 24 || (next.possession >= 7 && next.status !== 'touchdown')) setGameOver(true);
  };

  const snap = lane => {
    if (game.status === 'touchdown' || gameOver) return;
    const defenseRead = coverage === 'Blitz' ? .10 : coverage === 'Man coverage' ? .04 : 0;
    const roll = Math.random();
    const next = playType === 'run'
      ? resolveRun(game, lane, Math.max(0, Math.min(.999, roll - (lane === 'middle' && coverage === 'Blitz' ? .16 : 0))))
      : resolvePass(game, lane, Math.max(0, Math.min(.999, roll - defenseRead)));
    finishPlay(next);
  };

  const kick = () => finishPlay(resolveKick(game));
  const nextDrive = () => {
    setDriveNumber(value => value + 1);
    setGame(current => ({ ...createInitialGameState(), score: current.score, plays: current.plays, possession: current.possession }));
    setPlayType('pass');
    setLastPlay('New drive. Read the defense and attack the open matchup.');
  };
  const restart = () => {
    setGame(createInitialGameState());
    setOpponentScore(0);
    setDriveNumber(1);
    setPlayType('pass');
    setTarget('WR1');
    setGameOver(false);
    setLastPlay('Kickoff! You control the offense. The computer controls the defense.');
  };

  useEffect(() => {
    const handleKeyDown = event => {
      if (event.target instanceof HTMLElement && ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(event.target.tagName)) return;
      if (event.key === 'ArrowLeft') snap('left');
      if (event.key === 'ArrowUp') snap('middle');
      if (event.key === 'ArrowRight') snap('right');
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const fieldPlayer = (player, defense = false) => (
    <div key={player.id} title={player.name || 'Computer defender'} style={{
      position: 'absolute', left: `${player.x}%`, top: `${player.y}%`, transform: 'translate(-50%,-50%)',
      width: defense ? 28 : 46, height: defense ? 28 : 38, borderRadius: defense ? '50%' : 9,
      display: 'grid', placeItems: 'center', fontSize: defense ? 9 : 10, fontWeight: 900,
      color: defense ? '#fff' : '#10251a', background: defense ? '#e85d5d' : '#f8fafc',
      border: defense ? '2px solid #7f1d1d' : '2px solid #d6a63a',
      boxShadow: '0 2px 5px rgba(0,0,0,.45)', zIndex: 2
    }}>{defense ? 'CPU' : <span style={{ lineHeight: 1.05, textAlign: 'center' }}>{player.role}<br/><small style={{ fontSize: 8 }}>{player.name.split(' ').slice(-1)[0]}</small></span>}</div>
  );

  return (
    <section className="post-card" style={{ padding: 'clamp(1rem, 3vw, 2rem)', overflow: 'hidden' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <div><p style={{ color: 'var(--text-secondary)', margin: 0, letterSpacing: '.12em', fontWeight: 800 }}>SPORTSMACK GRIDIRON · ARCADE SEASON</p><h2 style={{ margin: '.2rem 0' }}>Gridiron Rush</h2><p style={{ margin: 0, color: 'var(--text-secondary)' }}>You call the offense. The computer runs the defense.</p></div>
        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>CPU DIFFICULTY<select value={difficulty} onChange={e => setDifficulty(e.target.value)} style={{ padding: 8, borderRadius: 8 }}><option value="rookie">Rookie</option><option value="pro">Pro</option><option value="all-pro">All-Pro</option></select></label>
      </header>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 8, marginTop: 16, padding: 12, borderRadius: 12, background: '#101b2a', color: 'white', textAlign: 'center' }}>
        <div><small style={{ color: '#9fb3c8' }}>SPORTSMACK</small><div style={{ fontSize: 27, fontWeight: 900 }}>{game.score}</div></div>
        <div><small style={{ color: '#9fb3c8' }}>DRIVE / DOWN</small><div style={{ fontSize: 18, fontWeight: 900 }}>{driveNumber} · {downLabel || '—'}</div><small>{game.yardsToGo} TO GO</small></div>
        <div><small style={{ color: '#9fb3c8' }}>CPU</small><div style={{ fontSize: 27, fontWeight: 900 }}>{opponentScore}</div></div>
      </div>

      <div aria-label="Top down football field with your offensive players in white and computer defenders in red" style={{
        position: 'relative', marginTop: 14, minHeight: 330, borderRadius: 14, overflow: 'hidden',
        border: '3px solid #d8e6d7', backgroundColor: '#176b3c',
        backgroundImage: 'repeating-linear-gradient(0deg, transparent 0, transparent 9.3%, rgba(255,255,255,.16) 9.3%, rgba(255,255,255,.16) 9.8%), repeating-linear-gradient(90deg, rgba(255,255,255,.06) 0, rgba(255,255,255,.06) 9.5%, transparent 9.5%, transparent 19%)'
      }}>
        <div style={{ position: 'absolute', inset: '0 0 auto', height: 32, background: 'rgba(10,50,30,.5)', color: 'white', display: 'flex', justifyContent: 'space-around', alignItems: 'center', fontSize: 11, fontWeight: 900, letterSpacing: '.1em' }}><span>YOUR END ZONE</span><span>50 YD LINE</span><span>CPU END ZONE</span></div>
        <div style={{ position: 'absolute', top: '52%', left: 0, right: 0, borderTop: '2px dashed rgba(255,255,255,.75)' }} />
        <div style={{ position: 'absolute', top: 0, bottom: 0, left: `${Math.min(96, game.yardLine)}%`, borderLeft: '3px solid #fff' }} />
        <div style={{ position: 'absolute', top: 0, bottom: 0, left: `${Math.min(99, game.yardLine + game.yardsToGo)}%`, borderLeft: '3px solid #facc15' }} />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
          <path d="M50 76 Q50 55 50 40" stroke="#facc15" strokeWidth="1.2" strokeDasharray="2 2" fill="none"/>
          <path d="M12 72 Q12 45 32 40" stroke="#dbeafe" strokeWidth="1" strokeDasharray="2 2" fill="none"/>
          <path d="M88 72 Q88 45 68 40" stroke="#dbeafe" strokeWidth="1" strokeDasharray="2 2" fill="none"/>
          <path d="M69 78 Q70 60 78 56" stroke="#dbeafe" strokeWidth="1" strokeDasharray="2 2" fill="none"/>
        </svg>
        {PLAYERS.map((player, index) => fieldPlayer({ ...player, x: Math.max(6, Math.min(94, player.x + (game.plays % 3 - 1) * (index % 2 ? 2 : -2))), y: Math.max(10, player.y - (game.plays % 3) * (index === 0 ? 2 : 5)) }))}
        {DEFENDERS.map((player, index) => fieldPlayer({ ...player, x: Math.max(5, Math.min(95, player.x + (game.plays % 2 ? 3 : -3))), y: player.y + (game.plays % 3) * 3 }, true))}
        <div style={{ position: 'absolute', left: 8, bottom: 8, color: 'white', fontSize: 11, fontWeight: 900, textShadow: '0 1px 3px #000' }}>WHITE = YOUR TEAM</div>
        <div style={{ position: 'absolute', right: 8, bottom: 8, color: '#fee2e2', fontSize: 11, fontWeight: 900, textShadow: '0 1px 3px #000' }}>RED = CPU DEFENSE</div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
        <strong>{downLabel || 'DRIVE COMPLETE'} &nbsp;·&nbsp; {game.yardsToGo} yards to first</strong>
        <span style={{ color: 'var(--text-secondary)', fontSize: 13 }}>Ball at your {game.yardLine}-yard mark · {game.plays} snaps</span>
      </div>
      <div style={{ display: 'flex', gap: 8, margin: '12px 0' }}>
        <button type="button" className={playType === 'pass' ? 'btn-primary' : 'btn-secondary'} onClick={() => setPlayType('pass')} style={{ ...buttonStyle, flex: 1 }}>🏈 PASS PLAY</button>
        <button type="button" className={playType === 'run' ? 'btn-primary' : 'btn-secondary'} onClick={() => setPlayType('run')} style={{ ...buttonStyle, flex: 1 }}>💨 RUN PLAY</button>
        {game.down === 4 && <button type="button" className="btn-secondary" onClick={() => setPlayType('kick')} style={{ ...buttonStyle, flex: 1 }}>🦵 KICK</button>}
      </div>

      {playType === 'pass' && game.status !== 'touchdown' && !gameOver && <div style={{ padding: 12, borderRadius: 12, background: 'rgba(127,127,127,.1)', marginBottom: 12 }}>
        <strong>Choose your receiver</strong><div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 8, marginTop: 8 }}>
          {TARGETS.map(receiver => <button type="button" key={receiver.id} onClick={() => setTarget(receiver.id)} aria-pressed={target === receiver.id} className={target === receiver.id ? 'btn-primary' : 'btn-secondary'} style={{ minHeight: 64, padding: 6 }}><strong>{receiver.label}</strong><small style={{ display: 'block' }}>{receiver.route}</small></button>)}
        </div><small style={{ color: 'var(--text-secondary)' }}>Selected: {targetInfo.label}. The CPU coverage is currently: {coverage}.</small>
      </div>}

      {playType === 'kick' && game.down === 4 && game.status !== 'touchdown' && !gameOver ? <button type="button" className="btn-primary" onClick={kick} style={{ width: '100%', ...buttonStyle }}>Attempt {117 - game.yardLine}-yard field goal · {Math.round(getFieldGoalSuccessChance(game.yardLine) * 100)}% estimated chance</button> : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 8 }}>
          {['left', 'middle', 'right'].map((lane, index) => <button type="button" key={lane} className="btn-primary" disabled={game.status === 'touchdown' || gameOver || playType === 'kick'} onClick={() => snap(lane)} style={{ ...buttonStyle, minHeight: 70 }}><span style={{ display: 'block', fontSize: 22 }}>{['↖', '↑', '↗'][index]}</span>{playType === 'pass' ? ['LEFT TARGET', 'TIGHT END', 'RIGHT TARGET'][index] : ['SWEEP LEFT', 'POWER RUN', 'SWEEP RIGHT'][index]}</button>)}
        </div>
      )}

      <div aria-live="polite" style={{ marginTop: 14, padding: 14, borderRadius: 12, background: 'rgba(127,127,127,.12)' }}>
        <strong>COACH'S FILM ROOM</strong><p style={{ margin: '.35rem 0' }}>{lastPlay}</p><small style={{ color: 'var(--text-secondary)' }}>Computer defensive call: {coverage}. Read the shell, choose a receiver or attack a running lane.</small>
      </div>

      {(game.status === 'touchdown' || gameOver) && <div style={{ marginTop: 14, padding: 16, borderRadius: 12, background: 'linear-gradient(135deg,rgba(234,179,8,.2),rgba(34,197,94,.16))', textAlign: 'center' }}>
        <h3 style={{ margin: 0 }}>{gameOver ? (game.score > opponentScore ? '🏆 YOU WIN!' : game.score === opponentScore ? '🤝 OVERTIME TIE!' : 'CPU TAKES THE WIN') : '🎉 TOUCHDOWN! +7'}</h3>
        <p style={{ margin: '.4rem 0 1rem' }}>Final / current score: SportSmack {game.score} – CPU {opponentScore}</p>
        <button type="button" className="btn-primary" onClick={gameOver ? restart : nextDrive}>{gameOver ? 'Play rematch' : 'Start next drive'}</button>
      </div>}

      <footer style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginTop: 14, color: 'var(--text-secondary)', fontSize: 12 }}>
        <span>PERSONAL BEST: {bestScore}</span><span>Keyboard: ← left · ↑ middle · → right</span><button type="button" className="btn-secondary" onClick={restart}>Reset game</button>
      </footer>
    </section>
  );
}
