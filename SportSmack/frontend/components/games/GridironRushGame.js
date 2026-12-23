'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { readArcadeBest, writeArcadeBest } from '../../lib/games/arcadeRecords';
import { awardAthleteExperience, loadAthleteRoster, saveAthleteRoster, trainAthleteAttribute } from '../../lib/games/athleteProgression';
import { calculatePassWindow, createInitialGameState, getFieldGoalSuccessChance, resolveDefensivePlay, resolveKick, resolvePass, resolveRun } from '../../lib/games/gridironRushEngine';

const OFFENSE = [
  { id: 'QB', name: 'M. Carter', role: 'QB', number: 12, x: 50, y: 79, level: 84, armStrength: 91, accuracy: 86, speed: 62 },
  { id: 'RB', name: 'J. Brooks', role: 'RB', number: 22, x: 50, y: 91, level: 82, speed: 91, vision: 85, strength: 76 },
  { id: 'WR1', name: 'A. Reed', role: 'WR', number: 11, x: 14, y: 75, level: 88, speed: 94, routeRunning: 90, catching: 82 },
  { id: 'WR2', name: 'D. Price', role: 'WR', number: 4, x: 86, y: 75, level: 79, speed: 88, routeRunning: 76, catching: 79 },
  { id: 'TE', name: 'T. Wells', role: 'TE', number: 87, x: 68, y: 80, level: 81, speed: 72, routeRunning: 82, catching: 88 },
  { id: 'LT', name: 'R. Stone', role: 'LT', number: 72, x: 34, y: 83, level: 86, blocking: 91 },
  { id: 'LG', name: 'P. Grant', role: 'LG', number: 65, x: 42, y: 83, level: 80, blocking: 82 },
  { id: 'C', name: 'E. Cole', role: 'C', number: 55, x: 50, y: 83, level: 83, blocking: 87 },
  { id: 'RG', name: 'B. Hayes', role: 'RG', number: 68, x: 58, y: 83, level: 78, blocking: 80 },
  { id: 'RT', name: 'K. Moore', role: 'RT', number: 74, x: 66, y: 83, level: 85, blocking: 89 }
];
const DEFENSE = [
  { id: 'CB1', name: 'CPU CB', role: 'CB', number: 21, x: 14, y: 48, level: 83, coverage: 86, speed: 88, tackling: 74 },
  { id: 'CB2', name: 'CPU CB', role: 'CB', number: 23, x: 86, y: 48, level: 79, coverage: 80, speed: 84, tackling: 76 },
  { id: 'LB1', name: 'CPU LB', role: 'LB', number: 54, x: 39, y: 54, level: 82, coverage: 78, speed: 80, tackling: 88 },
  { id: 'LB2', name: 'CPU LB', role: 'LB', number: 58, x: 61, y: 54, level: 80, coverage: 76, speed: 78, tackling: 85 },
  { id: 'S1', name: 'CPU S', role: 'S', number: 31, x: 30, y: 29, level: 85, coverage: 89, speed: 86, tackling: 81 },
  { id: 'S2', name: 'CPU S', role: 'S', number: 32, x: 70, y: 29, level: 81, coverage: 83, speed: 82, tackling: 80 },
  { id: 'EDGE', name: 'CPU EDGE', role: 'EDGE', number: 90, x: 50, y: 68, level: 87, coverage: 55, speed: 84, tackling: 91 }
];
const RECEIVERS = OFFENSE.filter(player => ['WR1', 'WR2', 'TE'].includes(player.id));
const BLOCKERS = OFFENSE.filter(player => ['LT', 'LG', 'C', 'RG', 'RT'].includes(player.id));
const buttonStyle = { minHeight: 52, borderRadius: 10, fontWeight: 800 };
const avg = values => Math.round(values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length));
const playerLevel = player => player.level || avg(Object.values(player).filter(value => typeof value === 'number' && value <= 99));
const attributeLabel = player => {
  if (player.role === 'QB') return `ARM ${player.armStrength} · ACC ${player.accuracy}`;
  if (player.role === 'RB') return `SPD ${player.speed} · VIS ${player.vision} · STR ${player.strength}`;
  if (player.role === 'WR' || player.role === 'TE') return `SPD ${player.speed} · RTE ${player.routeRunning} · CAT ${player.catching}`;
  if (['CB','LB','S','EDGE'].includes(player.role)) return `SPD ${player.speed} · COV ${player.coverage} · TKL ${player.tackling}`;
  return `BLK ${player.blocking}`;
};

export default function GridironRushGame() {
  const [game, setGame] = useState(createInitialGameState);
  const [offensePlayers, setOffensePlayers] = useState(() => loadAthleteRoster('gridiron-rush-offense', OFFENSE));
  const [defensePlayers, setDefensePlayers] = useState(() => loadAthleteRoster('gridiron-rush-defense', DEFENSE));
  const [trainingPlayerId, setTrainingPlayerId] = useState('QB');
  const [trainingAttribute, setTrainingAttribute] = useState('accuracy');
  const [trainingDefenderId, setTrainingDefenderId] = useState('LB1');
  const [trainingDefenderAttribute, setTrainingDefenderAttribute] = useState('tackling');
  const offenseRoster = offensePlayers;
  const defenseRoster = defensePlayers;
  const receivers = offenseRoster.filter(player => ['WR1','WR2','TE'].includes(player.id));
  const blockers = offenseRoster.filter(player => ['LT','LG','C','RG','RT'].includes(player.id));
  const [playType, setPlayType] = useState('pass');
  const [target, setTarget] = useState('WR1');
  const [opponentScore, setOpponentScore] = useState(0);
  const [lastPlay, setLastPlay] = useState('Choose a play. Select a receiver directly on the field.');
  const [bestScore, setBestScore] = useState(0);
  const [driveNumber, setDriveNumber] = useState(1);
  const [difficulty, setDifficulty] = useState('rookie');
  const [gameOver, setGameOver] = useState(false);
  const [playAnimation, setPlayAnimation] = useState(false);
  const [playFrame, setPlayFrame] = useState(0);
  const [throwDepth, setThrowDepth] = useState('standard');
  const [defenseMode, setDefenseMode] = useState(false);
  const [selectedDefenderId, setSelectedDefenderId] = useState('LB1');
  const [defenseStats, setDefenseStats] = useState({ defensiveStops: 0, defensiveYardsAllowed: 0 });
  const [fullscreen, setFullscreen] = useState(false);
  const fieldRef = useRef(null);
  const targetInfo = receivers.find(item => item.id === target) || receivers[0];
  const downLabel = ['1ST', '2ND', '3RD', '4TH'][game.down - 1];
  const coverage = useMemo(() => ['Cover 2', 'Man coverage', 'Blitz', 'Zone shell'][(game.plays + driveNumber * 3) % 4], [game.plays, driveNumber]);
  const selectedDefender = defenseMode ? (defenseRoster.find(player => player.id === selectedDefenderId) || defenseRoster[2]) : coverage === 'Blitz' ? defenseRoster[6] : target === 'WR1' ? defenseRoster[0] : target === 'WR2' ? defenseRoster[1] : defenseRoster[3];
  const selectedReceiver = targetInfo;

  useEffect(() => { setBestScore(readArcadeBest('gridiron-rush')); }, []);
  useEffect(() => { saveAthleteRoster('gridiron-rush-offense', offensePlayers); }, [offensePlayers]);
  useEffect(() => { saveAthleteRoster('gridiron-rush-defense', defensePlayers); }, [defensePlayers]);
  useEffect(() => {
    if (gameOver) setBestScore(best => {
      const next = Math.max(best, game.score);
      writeArcadeBest('gridiron-rush', next);
      return next;
    });
  }, [gameOver, game.score]);
  useEffect(() => {
    const onFullscreenChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const finishPlay = next => {
    const turnover = next.possession > game.possession;
    if (turnover) {
      const cpuRoll = Math.random();
      const points = cpuRoll < (difficulty === 'pro' ? .62 : difficulty === 'all-pro' ? .72 : .48) ? (cpuRoll < .16 ? 7 : 3) : 0;
      setOpponentScore(score => score + points);
      setLastPlay(points ? `Turnover! CPU answered with ${points === 7 ? 'a touchdown' : 'a field goal'}.` : 'Turnover! Your defense forced a quick stop.');
    } else setLastPlay(next.message);
    setGame(next);
    setPlayFrame(0);
    setPlayAnimation(true);
    let frame = 0;
    const animationTimer = window.setInterval(() => { frame += 1; setPlayFrame(frame); if (frame >= 12) { window.clearInterval(animationTimer); setPlayAnimation(false); } }, 75);
    if (next.plays >= 24 || (next.possession >= 7 && next.status !== 'touchdown')) setGameOver(true);
  };

  const snap = lane => {
    if (game.status === 'touchdown' || gameOver || defenseMode) return;
    const defenseRead = coverage === 'Blitz' ? .10 : coverage === 'Man coverage' ? .04 : 0;
    const roll = Math.max(0, Math.min(.999, Math.random() - (coverage === 'Blitz' ? .08 : 0)));
    const quarterback = offenseRoster.find(player => player.id === 'QB');
    const runningBack = offenseRoster.find(player => player.id === 'RB');
    const next = playType === 'run'
      ? resolveRun(game, lane, roll, { runningBack, blockers, defenders: defenseRoster })
      : resolvePass(game, lane, Math.max(0, Math.min(.999, roll - defenseRead)), {
        quarterback, receiver: selectedReceiver, defender: selectedDefender,
        blockers, passProtection: blockers[Math.floor(Math.random() * blockers.length)], throwDepth,
        receiverWindow: calculatePassWindow({ receiver: selectedReceiver, defender: selectedDefender, passProtection: blockers[2], blockers }, coverage).window === 'wide open'
      });
    finishPlay(next);
    setOffensePlayers(current => awardAthleteExperience(current, playType === 'run' ? 'RB' : target, 24));
    if (playType === 'pass') setOffensePlayers(current => awardAthleteExperience(current, 'QB', 12));
    setOffensePlayers(current => current.map(player => ['LT','LG','C','RG','RT'].includes(player.id) ? awardAthleteExperience([player], player.id, 5)[0] : player));
  };

  const kick = () => finishPlay(resolveKick(game, Math.random(), { kickAccuracy: 82 }));
  const runDefensiveRep = lane => {
    const defender = DEFENSE.find(player => player.id === selectedDefenderId) || DEFENSE[2];
    const result = resolveDefensivePlay(defenseStats, lane, Math.random(), { defender, runner: { name: 'CPU tailback', speed: 84, strength: 82 }, blockers });
    setDefensePlayers(current => awardAthleteExperience(current, defender.id, 24));
    setDefenseStats(result);
    setLastPlay(result.message);
    setPlayFrame(0); setPlayAnimation(true);
    let frame = 0; const timer = window.setInterval(() => { frame += 1; setPlayFrame(frame); if (frame >= 12) { window.clearInterval(timer); setPlayAnimation(false); } }, 75);
  };
  const nextDrive = () => {
    setDriveNumber(value => value + 1);
    setGame(current => ({ ...createInitialGameState(), score: current.score, plays: current.plays, possession: current.possession }));
    setPlayType('pass');
    setLastPlay('New drive. Read the defensive front and attack the matchup.');
  };
  const trainFootballPlayer = () => setOffensePlayers(current => trainAthleteAttribute(current, trainingPlayerId, trainingAttribute));
  const trainFootballDefender = () => setDefensePlayers(current => trainAthleteAttribute(current, trainingDefenderId, trainingDefenderAttribute));
  const restart = () => {
    setGame(createInitialGameState());
    setOpponentScore(0);
    setDriveNumber(1);
    setPlayType('pass');
    setTarget('WR1');
    setThrowDepth('standard'); setDefenseMode(false); setDefenseStats({ defensiveStops: 0, defensiveYardsAllowed: 0 });
    setGameOver(false);
    setLastPlay('Kickoff! You control the offense. The computer controls the defense.');
  };
  const toggleFullscreen = async () => {
    if (!fieldRef.current) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await fieldRef.current.requestFullscreen();
    } catch (error) {
      setLastPlay('Fullscreen is unavailable in this browser. You can still enlarge the field using browser zoom.');
    }
  };

  const fieldPlayer = (player, defense = false) => {
    const selected = defense ? (defenseMode && player.id === selectedDefenderId) : (!defenseMode && player.id === target && playType === 'pass');
    const isBlocker = !defense && blockers.some(item => item.id === player.id);
    const progress = playAnimation ? playFrame / 12 : 0;
    const pursuitX = defenseMode || playType === 'run' ? 50 : targetInfo.x;
    const pursuitY = defenseMode || playType === 'run' ? 59 : 39;
    const moving = progress > 0 && (defense || isBlocker || ['RB', 'WR1', 'WR2', 'TE'].includes(player.id));
    const routeX = player.id === 'WR1' ? 18 : player.id === 'WR2' ? 82 : player.id === 'TE' ? 74 : 50;
    const x = defense ? player.x + (pursuitX - player.x) * progress * (player.role === 'EDGE' ? .62 : .42) : isBlocker ? player.x + (player.x < 50 ? 2 : -2) * progress : player.id === 'RB' ? player.x + (progress * (target === 'WR1' ? -4 : 4)) : ['WR1','WR2','TE'].includes(player.id) ? player.x + (routeX - player.x) * progress : player.x;
    const y = defense ? player.y + (pursuitY - player.y) * progress * (player.role === 'EDGE' ? .8 : .55) : isBlocker ? player.y - progress * 8 : player.id === 'RB' ? player.y - progress * 31 : ['WR1','WR2','TE'].includes(player.id) ? player.y - progress * (player.id === 'TE' ? 25 : 38) : player.y;
    return (
      <button key={player.id} type="button" onClick={() => {
        if (defense) { if (defenseMode) setSelectedDefenderId(player.id); return; }
        if (defenseMode) return;
        if (player.id === 'RB') setPlayType('run');
        else if (receivers.some(receiver => receiver.id === player.id)) { setPlayType('pass'); setTarget(player.id); }
      }} aria-label={`${player.name}, ${player.role}, level ${playerLevel(player)}`} aria-pressed={selected} title={`${player.name} · Level ${playerLevel(player)} · ${attributeLabel(player)}`} style={{
        position: 'absolute', left: `${x}%`, top: `${y}%`, transform: 'translate(-50%,-50%)',
        width: (defenseMode ? !defense : defense) ? 38 : isBlocker ? 42 : 54, minHeight: (defenseMode ? !defense : defense) ? 38 : isBlocker ? 42 : 54,
        borderRadius: (defenseMode ? !defense : defense) ? '50%' : 12, display: 'grid', placeItems: 'center', gap: 0,
        color: (defenseMode ? !defense : defense) ? '#fff' : '#10251a', background: (defenseMode ? !defense : defense) ? '#dc4c4c' : selected ? '#fde047' : defense ? '#16a34a' : '#f8fafc',
        border: selected ? '3px solid #facc15' : (defenseMode ? !defense : defense) ? '2px solid #7f1d1d' : '2px solid #d6a63a',
        boxShadow: selected ? '0 0 0 5px rgba(250,204,21,.28),0 3px 8px #0008' : '0 2px 6px #0008',
        zIndex: moving ? 8 : 3, cursor: (defenseMode ? defense : !defense) && !isBlocker ? 'pointer' : 'default',
        fontWeight: 900, fontSize: defense ? 10 : 11, padding: 2, lineHeight: 1.05,
        animation: moving ? 'gridironMove .85s ease-out' : 'none'
      }}>{(defenseMode ? !defense : defense) ? <><span>{player.number}</span><small>{player.role} · L{playerLevel(player)}</small>{selected && <small>USER</small>}</> : <><span style={{ fontSize: 11 }}>{player.number} · {player.role}</span><strong style={{ fontSize: 12 }}>L{playerLevel(player)}</strong><small>{player.name.split(' ').slice(-1)[0]}</small></>}</button>
    );
  };

  return (
    <section className="post-card" style={{ padding: 'clamp(1rem, 3vw, 2rem)', overflow: 'hidden' }}>
      <style>{`@keyframes gridironMove { 0% { transform: translate(-50%,-50%) scale(1); } 45% { filter: brightness(1.35); } 100% { transform: translate(-50%,-50%) scale(1.02); } }`}</style>
      <header style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <div><p style={{ color: 'var(--text-secondary)', margin: 0, letterSpacing: '.12em', fontWeight: 800 }}>SPORTSMACK GRIDIRON · ARCADE SEASON</p><h2 style={{ margin: '.2rem 0' }}>Gridiron Rush</h2><p style={{ margin: 0, color: 'var(--text-secondary)' }}>Pick your playmakers. Player ratings affect separation, catches, pressure, and blocking.</p></div>
        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>CPU DIFFICULTY<select value={difficulty} onChange={e => setDifficulty(e.target.value)} style={{ padding: 8, borderRadius: 8 }}><option value="rookie">Rookie</option><option value="pro">Pro</option><option value="all-pro">All-Pro</option></select></label>
      </header>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 8, marginTop: 16, padding: 12, borderRadius: 12, background: '#101b2a', color: 'white', textAlign: 'center' }}>
        <div><small style={{ color: '#9fb3c8' }}>SPORTSMACK</small><div style={{ fontSize: 27, fontWeight: 900 }}>{game.score}</div></div>
        <div><small style={{ color: '#9fb3c8' }}>DRIVE / DOWN</small><div style={{ fontSize: 18, fontWeight: 900 }}>{driveNumber} · {downLabel || '—'}</div><small>{game.yardsToGo} TO GO</small></div>
        <div><small style={{ color: '#9fb3c8' }}>CPU</small><div style={{ fontSize: 27, fontWeight: 900 }}>{opponentScore}</div></div>
      </div>

      <div ref={fieldRef} style={{ background: '#0d281b', padding: fullscreen ? 18 : 0, borderRadius: 16, marginTop: 14 }}>
        {fullscreen && <div style={{ color: '#fff', padding: '0 0 10px', fontWeight: 900 }}>GRIDIRON RUSH · FULL FIELD VIEW</div>}
        <div aria-label="Interactive football field with clickable offensive players and visible computer defenders" style={{
          position: 'relative', width: '100%', minHeight: fullscreen ? '78vh' : 'min(68vw, 570px)', height: fullscreen ? '78vh' : 'min(68vw, 570px)',
          borderRadius: 14, overflow: 'hidden', border: '3px solid #d8e6d7', backgroundColor: '#176b3c',
          backgroundImage: 'repeating-linear-gradient(0deg, transparent 0, transparent 9.3%, rgba(255,255,255,.16) 9.3%, rgba(255,255,255,.16) 9.8%), repeating-linear-gradient(90deg, rgba(255,255,255,.06) 0, rgba(255,255,255,.06) 9.5%, transparent 9.5%, transparent 19%)'
        }}>
          <div style={{ position: 'absolute', inset: '0 0 auto', height: 32, background: 'rgba(10,50,30,.5)', color: 'white', display: 'flex', justifyContent: 'space-around', alignItems: 'center', fontSize: 11, fontWeight: 900, letterSpacing: '.1em' }}><span>YOUR END ZONE</span><span>50 YD LINE</span><span>CPU END ZONE</span></div>
          <div style={{ position: 'absolute', top: '55%', left: 0, right: 0, borderTop: '2px dashed rgba(255,255,255,.8)' }} />
          <div style={{ position: 'absolute', top: 0, bottom: 0, left: '50%', borderLeft: '2px solid rgba(255,255,255,.2)' }} />
          <div style={{ position: 'absolute', top: 0, bottom: 0, left: `${Math.min(96, game.yardLine)}%`, borderLeft: '3px solid #fff' }} />
          <div style={{ position: 'absolute', top: 0, bottom: 0, left: `${Math.min(99, game.yardLine + game.yardsToGo)}%`, borderLeft: '3px solid #facc15' }} />
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
            <path d="M50 83 Q50 65 50 50" stroke="#facc15" strokeWidth="1.2" strokeDasharray="2 2" fill="none"/>
            <path d="M14 75 Q12 47 31 35" stroke="#dbeafe" strokeWidth="1" strokeDasharray="2 2" fill="none"/>
            <path d="M86 75 Q88 47 69 35" stroke="#dbeafe" strokeWidth="1" strokeDasharray="2 2" fill="none"/>
            <path d="M68 80 Q72 60 79 55" stroke="#dbeafe" strokeWidth="1" strokeDasharray="2 2" fill="none"/>
            <path d="M14 48 Q30 43 39 55 M86 48 Q70 43 61 55" stroke="#fecaca" strokeWidth="1.4" strokeDasharray="2 2" fill="none"/>
          </svg>
          {offenseRoster.map(player => fieldPlayer(player))}
          {defenseRoster.map(player => fieldPlayer(player, true))}
          <div style={{ position: 'absolute', left: 8, bottom: 8, color: 'white', fontSize: 11, fontWeight: 900, textShadow: '0 1px 3px #000' }}>WHITE = OFFENSE · CLICK RB OR RECEIVER</div>
          <div style={{ position: 'absolute', right: 8, bottom: 8, color: '#fee2e2', fontSize: 11, fontWeight: 900, textShadow: '0 1px 3px #000' }}>RED = CPU DEFENSE</div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, padding: '10px 2px 0', color: fullscreen ? '#fff' : 'var(--text-secondary)', fontSize: 12 }}>
          <span>{defenseMode ? 'Click a green defender to control them, then read the CPU running lane.' : 'Click a white skill player to select them. Click the RB to switch to a run.'}</span>
          <button type="button" className="btn-secondary" onClick={toggleFullscreen}>{fullscreen ? 'Exit fullscreen' : '⛶ Expand field / Fullscreen'}</button>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
        <strong>{downLabel || 'DRIVE COMPLETE'} · {game.yardsToGo} yards to first</strong>
        <span style={{ color: 'var(--text-secondary)', fontSize: 13 }}>Ball at your {game.yardLine}-yard mark · {game.plays} snaps</span>
      </div>
      <div style={{ display: 'flex', gap: 8, margin: '12px 0', flexWrap: 'wrap' }}>
        <button type="button" className={defenseMode ? 'btn-primary' : 'btn-secondary'} onClick={() => setDefenseMode(value => !value)} style={{ ...buttonStyle, flex: '1 1 160px' }}>{defenseMode ? '🛡️ DEFENSE CONTROL ON' : '🛡️ PLAY DEFENSE'}</button>
        <button type="button" disabled={defenseMode} className={playType === 'pass' ? 'btn-primary' : 'btn-secondary'} onClick={() => setPlayType('pass')} style={{ ...buttonStyle, flex: 1 }}>🏈 PASS PLAY</button>
        <button type="button" disabled={defenseMode} className={playType === 'run' ? 'btn-primary' : 'btn-secondary'} onClick={() => setPlayType('run')} style={{ ...buttonStyle, flex: 1 }}>💨 RUN PLAY</button>
        {game.down === 4 && !defenseMode && <button type="button" className="btn-secondary" onClick={() => setPlayType('kick')} style={{ ...buttonStyle, flex: 1 }}>🦵 KICK</button>}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 8, margin: '12px 0' }}>
        {[offenseRoster[0], playType === 'run' ? offenseRoster[1] : targetInfo, ...blockers.slice(0, 2)].map(player => <div key={player.id} style={{ border: '1px solid var(--border-color,rgba(127,127,127,.25))', borderRadius: 10, padding: 9, background: 'rgba(127,127,127,.07)' }}><strong>{player.name} · {player.role}</strong><div style={{ fontSize: 20, fontWeight: 900 }}>LEVEL {playerLevel(player)}</div><small style={{ color: 'var(--text-secondary)' }}>{attributeLabel(player)}</small></div>)}
      </div>

      {defenseMode && <div style={{ padding: 12, borderRadius: 12, background: 'rgba(34,197,94,.1)', marginBottom: 12 }}><strong>DEFENSIVE DRIVE · CONTROL {selectedDefender.name}</strong><p style={{ margin: '.3rem 0', color: 'var(--text-secondary)' }}>Stops: {defenseStats.defensiveStops} · Yards allowed: {defenseStats.defensiveYardsAllowed} · Selected defender: L{selectedDefender.level} · SPD {selectedDefender.speed} · TKL {selectedDefender.tackling}</p><div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 8 }}>{['left','middle','right'].map(lane => <button type="button" key={lane} className="btn-primary" onClick={() => runDefensiveRep(lane)} style={buttonStyle}>READ {lane.toUpperCase()}<small style={{display:'block'}}>RUN FIT</small></button>)}</div></div>}
      {!defenseMode && playType === 'pass' && game.status !== 'touchdown' && !gameOver && <div style={{ padding: 12, borderRadius: 12, background: 'rgba(127,127,127,.1)', marginBottom: 12 }}>
        <strong>Choose your receiver · click a player above or on the field</strong><div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 8, marginTop: 8 }}>
          {receivers.map(receiver => <button type="button" key={receiver.id} onClick={() => setTarget(receiver.id)} aria-pressed={target === receiver.id} className={target === receiver.id ? 'btn-primary' : 'btn-secondary'} style={{ minHeight: 66, padding: 6 }}><strong>{receiver.name}</strong><small style={{ display: 'block' }}>L{playerLevel(receiver)} · {receiver.routeRunning} route · {receiver.catching} catch</small></button>)}
        </div><label style={{display:'inline-grid',gap:4,marginTop:8,fontWeight:700}}>THROW DEPTH<select value={throwDepth} onChange={event => setThrowDepth(event.target.value)} style={{padding:6,borderRadius:8}}><option value="quick">Quick · safer, shorter</option><option value="standard">Standard · balanced</option><option value="deep">Deep · longer, riskier</option></select></label><small style={{ color: 'var(--text-secondary)', display:'block', marginTop:6 }}>Coverage: {coverage}. Matchup: {targetInfo.name} vs {selectedDefender.role} (L{selectedDefender.level}). Pass window: {calculatePassWindow({receiver:selectedReceiver,defender:selectedDefender,passProtection:BLOCKERS[2]},coverage).window}; protection: {calculatePassWindow({receiver:selectedReceiver,defender:selectedDefender,passProtection:BLOCKERS[2]},coverage).pressure}.</small>
      </div>}

      {!defenseMode && playType === 'kick' && game.down === 4 && game.status !== 'touchdown' && !gameOver ? <button type="button" className="btn-primary" onClick={kick} style={{ width: '100%', ...buttonStyle }}>Attempt {117 - game.yardLine}-yard field goal · {Math.round(getFieldGoalSuccessChance(game.yardLine, { kickAccuracy: 82 }) * 100)}% estimated chance</button> : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 8 }}>
          {['left', 'middle', 'right'].map((lane, index) => <button type="button" key={lane} className="btn-primary" disabled={game.status === 'touchdown' || gameOver || playType === 'kick'} onClick={() => snap(lane)} style={{ ...buttonStyle, minHeight: 70 }}><span style={{ display: 'block', fontSize: 22 }}>{['↖', '↑', '↗'][index]}</span>{playType === 'pass' ? ['THROW LEFT', 'THROW MIDDLE', 'THROW RIGHT'][index] : ['SWEEP LEFT', 'POWER RUN', 'SWEEP RIGHT'][index]}</button>)}
        </div>
      )}

      <div aria-live="polite" style={{ marginTop: 14, padding: 14, borderRadius: 12, background: 'rgba(127,127,127,.12)' }}>
        <strong>COACH'S FILM ROOM</strong><p style={{ margin: '.35rem 0' }}>{lastPlay}</p><small style={{ color: 'var(--text-secondary)' }}>CPU call: {coverage}. Pass protection rating, quarterback arm/accuracy, receiver route/catching/speed, and defender coverage all affect outcomes.</small>
      </div>

      {(game.status === 'touchdown' || gameOver) && <div style={{ marginTop: 14, padding: 16, borderRadius: 12, background: 'linear-gradient(135deg,rgba(234,179,8,.2),rgba(34,197,94,.16))', textAlign: 'center' }}>
        <h3 style={{ margin: 0 }}>{gameOver ? (game.score > opponentScore ? '🏆 YOU WIN!' : game.score === opponentScore ? '🤝 OVERTIME TIE!' : 'CPU TAKES THE WIN') : '🎉 TOUCHDOWN! +7'}</h3>
        <p style={{ margin: '.4rem 0 1rem' }}>Final / current score: SportSmack {game.score} – CPU {opponentScore}</p>
        <button type="button" className="btn-primary" onClick={gameOver ? restart : nextDrive}>{gameOver ? 'Play rematch' : 'Start next drive'}</button>
      </div>}
      <footer style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginTop: 14, color: 'var(--text-secondary)', fontSize: 12 }}>
        <span>PERSONAL BEST: {bestScore}</span><span>Players show levels and key attributes</span><button type="button" className="btn-secondary" onClick={restart}>Reset game</button>
      </footer>
    </section>
  );
}
