'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../app/context/AuthContext';
import { loadCloudGameSave, writeCloudGameSave } from '../../lib/games/cloudGameSaves';
import { readArcadeBest, writeArcadeBest } from '../../lib/games/arcadeRecords';
import { awardAthleteExperience, loadAthleteRoster, mergeAthleteRosters, saveAthleteRoster, trainAthleteAttribute } from '../../lib/games/athleteProgression';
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
  const { user, loading: authLoading } = useAuth();
  const [saveStatus, setSaveStatus] = useState('Progress saved on this device');
  const cloudReady = useRef(false);
  const cloudRevision = useRef(0);
  const cloudQueue = useRef(Promise.resolve());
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
  const [routes, setRoutes] = useState({ WR1: 'slant', WR2: 'go', TE: 'out' });
  const [formation, setFormation] = useState('spread');
  const [runConcept, setRunConcept] = useState('inside');
  const [animationType, setAnimationType] = useState('pass');
  const [animationTarget, setAnimationTarget] = useState('WR1');
  const [animationRoutes, setAnimationRoutes] = useState({ WR1: 'slant', WR2: 'go', TE: 'out' });
  const [target, setTarget] = useState('WR1');
  const [opponentScore, setOpponentScore] = useState(0);
  const [lastPlay, setLastPlay] = useState('Choose a play. Select a receiver directly on the field.');
  const [bestScore, setBestScore] = useState(0);
  const [driveNumber, setDriveNumber] = useState(1);
  const [difficulty, setDifficulty] = useState('rookie');
  const [gameOver, setGameOver] = useState(false);
  const [playAnimation, setPlayAnimation] = useState(false);
  const [playFrame, setPlayFrame] = useState(0);
  const [playPhase, setPlayPhase] = useState('ready');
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
  const routeSkillBonus = ({ slant: 6, go: 4, out: 5, post: 2, curl: 3, drag: 5 })[routes[target]] || 0;
  const selectedReceiver = { ...targetInfo, routeRunning: Math.min(99, (targetInfo.routeRunning || 70) + routeSkillBonus) };

  useEffect(() => { setBestScore(readArcadeBest('gridiron-rush')); }, []);
  useEffect(() => {
    cloudReady.current = false;
    if (authLoading) return undefined;
    if (!user) {
      setSaveStatus('Player development saved on this device · sign in to sync');
      return undefined;
    }
    let active = true;
    (async () => {
      const localOffense = loadAthleteRoster('gridiron-rush-offense', OFFENSE);
      const localDefense = loadAthleteRoster('gridiron-rush-defense', DEFENSE);
      const localBest = readArcadeBest('gridiron-rush');
      try {
        const saved = await loadCloudGameSave('gridiron-rush');
        if (!active) return;
        if (saved) {
          if (saved.schemaVersion !== 1 || saved.state?.schemaVersion !== 1 || !Array.isArray(saved.state.offensePlayers) || !Array.isArray(saved.state.defensePlayers)) {
            setSaveStatus('Cloud progress version is newer · local progress preserved');
            return;
          }
          cloudRevision.current = saved.revision;
          setOffensePlayers(mergeAthleteRosters(localOffense, saved.state.offensePlayers));
          setDefensePlayers(mergeAthleteRosters(localDefense, saved.state.defensePlayers));
          setBestScore(Math.max(localBest, Number(saved.state.bestScore) || 0));
          setSaveStatus('Account progress loaded');
        } else {
          const created = await writeCloudGameSave('gridiron-rush', { schemaVersion: 1, offensePlayers: localOffense, defensePlayers: localDefense, bestScore: localBest }, 0);
          if (!active) return;
          cloudRevision.current = created.revision;
          setSaveStatus('Progress synced to your SportSmack account');
        }
        if (active) cloudReady.current = true;
      } catch {
        if (active) setSaveStatus('Cloud sync unavailable · local progress preserved');
      }
    })();
    return () => { active = false; };
  }, [user?.id, authLoading]);
  useEffect(() => {
    if (!user || !cloudReady.current) return undefined;
    const timer = window.setTimeout(() => {
      cloudQueue.current = cloudQueue.current.then(async () => {
        const saved = await writeCloudGameSave('gridiron-rush', { schemaVersion: 1, offensePlayers, defensePlayers, bestScore }, cloudRevision.current);
        cloudRevision.current = saved.revision;
        setSaveStatus('Player development saved to your account');
      }).catch(error => setSaveStatus(error.conflict
        ? 'Progress changed on another device · reload before continuing'
        : 'Cloud sync paused · local progress remains saved'));
    }, 900);
    return () => window.clearTimeout(timer);
  }, [offensePlayers, defensePlayers, bestScore, user?.id]);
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
    setPlayPhase('result');
    let frame = 0;
    const animationTimer = window.setInterval(() => { frame += 1; setPlayFrame(frame); if (frame >= 12) { window.clearInterval(animationTimer); setPlayAnimation(false); } }, 75);
    if (next.plays >= 24 || (next.possession >= 7 && next.status !== 'touchdown')) setGameOver(true);
  };

  const animatePlay = () => {
    setPlayFrame(0);
    setPlayAnimation(true);
    let frame = 0;
    const timer = window.setInterval(() => {
      frame += 1;
      setPlayFrame(frame);
      if (frame >= 12) {
        window.clearInterval(timer);
        setPlayAnimation(false);
      }
    }, 75);
  };

  const snap = lane => {
    if (game.status === 'touchdown' || gameOver || defenseMode || playPhase === 'routes') return;
    const quarterback = offenseRoster.find(player => player.id === 'QB');
    const runningBack = offenseRoster.find(player => player.id === 'RB');
    const selectedRunLane = runConcept === 'outside-left' ? 'left' : runConcept === 'outside-right' ? 'right' : runConcept === 'counter' ? (lane === 'left' ? 'right' : lane === 'right' ? 'left' : 'middle') : runConcept === 'power' ? 'middle' : lane;
    setAnimationRoutes({ ...routes });
    setAnimationTarget(target);
    if (playType === 'pass') {
      setAnimationType('pass');
      setPlayPhase('routes');
      setLastPlay('Ball snapped! Watch the routes develop, then tap an open receiver to throw.');
      animatePlay();
      return;
    }
    setAnimationType('run');
    const roll = Math.max(0, Math.min(.999, Math.random() - (coverage === 'Blitz' ? .08 : 0)));
    const next = resolveRun(game, selectedRunLane, roll, { runningBack, blockers, defenders: defenseRoster });
    finishPlay(next);
    setPlayPhase('result');
    setOffensePlayers(current => awardAthleteExperience(current, 'RB', 24));
    setOffensePlayers(current => current.map(player => ['LT','LG','C','RG','RT'].includes(player.id) ? awardAthleteExperience([player], player.id, 5)[0] : player));
  };

  const throwToReceiver = receiverId => {
    if (playPhase !== 'routes') return;
    const receiver = receivers.find(player => player.id === receiverId);
    if (!receiver) return;
    const defenseRead = coverage === 'Blitz' ? .10 : coverage === 'Man coverage' ? .04 : 0;
    const roll = Math.max(0, Math.min(.999, Math.random() - (coverage === 'Blitz' ? .08 : 0)));
    const receiverWithSkill = { ...receiver, routeRunning: Math.min(99, (receiver.routeRunning || 70) + (({ slant: 6, go: 4, out: 5, post: 2, curl: 3, drag: 5 })[routes[receiverId]] || 0)) };
    const defender = receiverId === 'WR1' ? defenseRoster[0] : receiverId === 'WR2' ? defenseRoster[1] : defenseRoster[3];
    const next = resolvePass(game, 'middle', Math.max(0, Math.min(.999, roll - defenseRead)), {
      quarterback: offenseRoster.find(player => player.id === 'QB'),
      receiver: receiverWithSkill,
      defender,
      blockers,
      passProtection: blockers[Math.floor(Math.random() * blockers.length)],
      throwDepth: 'standard',
      receiverWindow: calculatePassWindow({ receiver: receiverWithSkill, defender, passProtection: blockers[2], blockers }, coverage).window === 'wide open'
    });
    setTarget(receiverId);
    setAnimationTarget(receiverId);
    setAnimationType('pass');
    setPlayPhase('result');
    finishPlay(next);
    setOffensePlayers(current => awardAthleteExperience(current, receiverId, 24));
    setOffensePlayers(current => awardAthleteExperience(current, 'QB', 12));
    setOffensePlayers(current => current.map(player => ['LT','LG','C','RG','RT'].includes(player.id) ? awardAthleteExperience([player], player.id, 5)[0] : player));
  };

  const kick = () => { setAnimationType('kick'); finishPlay(resolveKick(game, Math.random(), { kickAccuracy: 82 })); };
  const runDefensiveRep = lane => {
    const defender = DEFENSE.find(player => player.id === selectedDefenderId) || DEFENSE[2];
    setAnimationType('defense');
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
    setPlayPhase('ready');
    setLastPlay('New drive. Read the defensive front and attack the matchup.');
  };
  const trainFootballPlayer = () => setOffensePlayers(current => trainAthleteAttribute(current, trainingPlayerId, trainingAttribute));
  const trainFootballDefender = () => setDefensePlayers(current => trainAthleteAttribute(current, trainingDefenderId, trainingDefenderAttribute));
  const restart = () => {
    setGame(createInitialGameState());
    setPlayPhase('ready');
    setOpponentScore(0);
    setDriveNumber(1);
    setPlayType('pass');
    setTarget('WR1'); setRoutes({ WR1:'slant', WR2:'go', TE:'out' }); setFormation('spread'); setRunConcept('inside'); setAnimationType('pass'); setAnimationTarget('WR1');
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

  const routeDestination = (player, routeSet = routes) => {
    const route = routeSet[player.id] || (player.id === 'TE' ? 'out' : 'go');
    const side = player.id === 'WR1' ? -1 : 1;
    const startX = formation === 'bunch' ? ({ WR1: 27, WR2: 36, TE: 64 }[player.id] || player.x) : formation === 'trips' ? ({ WR1: 72, WR2: 82, TE: 90 }[player.id] || player.x) : player.x;
    if (route === 'go') return { x: startX, y: 12 };
    if (route === 'slant') return { x: Math.max(7, Math.min(93, startX + side * 24)), y: 31 };
    if (route === 'out') return { x: player.id === 'WR1' ? 5 : 95, y: 44 };
    if (route === 'post') return { x: player.id === 'WR1' ? 64 : 36, y: 23 };
    if (route === 'curl') return { x: startX + side * 5, y: 49 };
    return { x: player.id === 'WR1' ? 60 : 40, y: 63 };
  };
  const fieldPlayer = (player, defense = false) => {
    const selected = defense ? (defenseMode && player.id === selectedDefenderId) : (!defenseMode && player.id === target && playType === 'pass');
    const isBlocker = !defense && blockers.some(item => item.id === player.id);
    const progress = playAnimation ? playFrame / 12 : 0;
    const selectedRouteEnd = routeDestination(targetInfo, animationRoutes);
    const pursuitX = defenseMode || animationType === 'run' || playType === 'run' ? 50 : selectedRouteEnd.x;
    const pursuitY = defenseMode || animationType === 'run' || playType === 'run' ? 59 : selectedRouteEnd.y;
    const moving = progress > 0 && (defense || isBlocker || ['RB', 'WR1', 'WR2', 'TE'].includes(player.id));
    const routeEnd = routeDestination(player, animationRoutes);
    const runDirection = runConcept === 'outside-left' ? -16 : runConcept === 'outside-right' ? 16 : runConcept === 'counter' ? (target === 'WR1' ? 12 : -12) : 0;
    const formationX = formation === 'bunch' ? ({ WR1: 27, WR2: 36, TE: 64 }[player.id] || player.x) : formation === 'trips' ? ({ WR1: 72, WR2: 82, TE: 90 }[player.id] || player.x) : player.x;
    const x = defense ? player.x + (pursuitX - player.x) * progress * (player.role === 'EDGE' ? .82 : .68) : isBlocker ? player.x + (player.x < 50 ? 3 : -3) * progress : player.id === 'RB' ? player.x + progress * runDirection : ['WR1','WR2','TE'].includes(player.id) ? formationX + (routeEnd.x - formationX) * progress : player.x;
    const y = defense ? player.y + (pursuitY - player.y) * progress * (player.role === 'EDGE' ? .9 : .72) : isBlocker ? player.y - progress * 9 : player.id === 'RB' ? player.y - progress * 31 : ['WR1','WR2','TE'].includes(player.id) ? player.y + (routeEnd.y - player.y) * progress : player.y;
    return (
      <button key={player.id} type="button" onClick={() => {
        if (defense) { if (defenseMode) setSelectedDefenderId(player.id); return; }
        if (defenseMode) return;
        if (playPhase === 'routes' && receivers.some(receiver => receiver.id === player.id)) { throwToReceiver(player.id); return; }
        if (playPhase !== 'ready') return;
        if (player.id === 'RB') setPlayType('run');
        else if (receivers.some(receiver => receiver.id === player.id)) { setPlayType('pass'); setTarget(player.id); }
      }} aria-label={`${player.name}, ${player.role}, level ${playerLevel(player)}`} aria-pressed={selected} title={`${player.name} · Level ${playerLevel(player)} · ${attributeLabel(player)}`} style={{
        position: 'absolute', left: `${x}%`, top: `${y}%`, transform: 'translate(-50%,-50%)',
        width: 42, height: 58, minHeight: 58, padding: 0, border: 0, background: 'transparent', display: 'grid', placeItems: 'center', zIndex: moving ? 8 : 3,
        cursor: (defenseMode ? defense : !defense) && !isBlocker ? 'pointer' : 'default', filter: selected || (!defense && playPhase === 'routes' && receivers.some(item => item.id === player.id)) ? 'drop-shadow(0 0 9px #fde047)' : 'drop-shadow(0 2px 3px #0009)',
        transition: 'left 75ms linear, top 75ms linear, filter 150ms ease', animation: moving ? 'gridironRun .45s ease-in-out infinite alternate' : 'none'
      }}>
        <svg viewBox="0 0 48 64" width="46" height="60" role="img" aria-label={`${player.role} number ${player.number}`}>
          <ellipse cx="24" cy="59" rx="13" ry="3" fill="#06140d" opacity=".45"/><path d="M17 43L13 56L19 58L24 47L29 58L35 56L31 43Z" fill="#18202b" stroke="#d1d5db" strokeWidth="1"/><path d="M15 54L10 59L20 60L23 57L27 60L38 59L33 54" fill="#111827" stroke="#e5e7eb" strokeWidth="1"/>
          <path d="M12 23Q24 16 36 23L34 44Q24 50 14 44Z" fill={defense ? '#c92f3d' : '#f4f7fb'} stroke={selected ? '#facc15' : '#172033'} strokeWidth="2"/><path d="M12 25L5 37L10 40L18 31M36 25L43 37L38 40L30 31" fill="none" stroke={defense ? '#a91f30' : '#d8a77e'} strokeWidth="5" strokeLinecap="round"/>
          <path d="M15 23Q24 13 33 23L32 28L16 28Z" fill={defense ? '#991b2b' : '#1d4ed8'} stroke="#111827" strokeWidth="1.5"/><circle cx="24" cy="15" r="8" fill="#e8b994" stroke="#172033" strokeWidth="1.5"/><path d="M16 13Q16 4 24 4Q33 4 32 14L29 12L19 12Z" fill={defense ? '#991b2b' : '#1d4ed8'} stroke="#111827" strokeWidth="1.5"/><path d="M17 15Q24 18 31 15" stroke="#f8fafc" strokeWidth="2.5" fill="none"/><text x="24" y="39" textAnchor="middle" fontSize="10" fontWeight="900" fill={defense ? '#fff' : '#14213d'}>{player.number}</text>{selected && <circle cx="24" cy="31" r="22" fill="none" stroke="#fde047" strokeWidth="2" strokeDasharray="3 2"/>}
        </svg><span style={{ position: 'absolute', top: -5, left: '50%', transform: 'translateX(-50%)', fontSize: 9, fontWeight: 900, color: '#fff', whiteSpace: 'nowrap', textShadow: '0 1px 3px #000,0 0 3px #000' }}>{player.role} · L{playerLevel(player)}</span>
      </button>
    );
  };

  return (
    <section ref={fieldRef} className="post-card gridiron-fullscreen-root" style={{ padding: fullscreen ? 'clamp(12px,2vw,24px)' : 'clamp(1rem, 3vw, 2rem)', overflow: fullscreen ? 'auto' : 'hidden', background: fullscreen ? '#081b13' : undefined, color: fullscreen ? '#f8fafc' : undefined }}>
      <style>{`.gridiron-fullscreen-root:fullscreen { width:100vw; height:100dvh; max-width:none; margin:0; border-radius:0; box-sizing:border-box; overflow:auto; background:#071a12; color:#f8fafc; } .gridiron-fullscreen-root:fullscreen .gridiron-field { height:min(82vh,900px) !important; min-height:560px !important; } .gridiron-fullscreen-root:fullscreen button,.gridiron-fullscreen-root:fullscreen select { touch-action:manipulation; }`}</style>
      <p role="status" aria-live="polite" style={{ margin: '0 0 8px', color: 'var(--text-secondary)', fontSize: '.82rem' }}>{saveStatus}</p>
      <header style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <div><p style={{ color: 'var(--text-secondary)', margin: 0, letterSpacing: '.12em', fontWeight: 800 }}>SPORTSMACK GRIDIRON · ARCADE SEASON</p><h2 style={{ margin: '.2rem 0' }}>Gridiron Rush</h2><p style={{ margin: 0, color: 'var(--text-secondary)' }}>Pick your playmakers. Player ratings affect separation, catches, pressure, and blocking.</p></div>
        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>CPU DIFFICULTY<select value={difficulty} onChange={e => setDifficulty(e.target.value)} style={{ padding: 8, borderRadius: 8 }}><option value="rookie">Rookie</option><option value="pro">Pro</option><option value="all-pro">All-Pro</option></select></label>
      </header>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 8, marginTop: 16, padding: 12, borderRadius: 12, background: '#101b2a', color: 'white', textAlign: 'center' }}>
        <div><small style={{ color: '#9fb3c8' }}>SPORTSMACK</small><div style={{ fontSize: 27, fontWeight: 900 }}>{game.score}</div></div>
        <div><small style={{ color: '#9fb3c8' }}>DRIVE / DOWN</small><div style={{ fontSize: 18, fontWeight: 900 }}>{driveNumber} · {downLabel || '—'}</div><small>{game.yardsToGo} TO GO</small></div>
        <div><small style={{ color: '#9fb3c8' }}>CPU</small><div style={{ fontSize: 27, fontWeight: 900 }}>{opponentScore}</div></div>
      </div>

      <div style={{ background: '#0d281b', padding: fullscreen ? 8 : 0, borderRadius: 16, marginTop: 14 }}>
        {fullscreen && <div style={{ color: '#fff', padding: '0 0 10px', fontWeight: 900 }}>GRIDIRON RUSH · FULL FIELD VIEW</div>}
        <div className="gridiron-field" aria-label="Interactive football field with clickable offensive players and visible computer defenders" style={{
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
            {receivers.map(receiver => { const end = routeDestination(receiver, animationRoutes); const sx = formation === 'bunch' ? ({ WR1: 27, WR2: 36, TE: 64 }[receiver.id] || receiver.x) : formation === 'trips' ? ({ WR1: 72, WR2: 82, TE: 90 }[receiver.id] || receiver.x) : receiver.x; return <path key={receiver.id} d={`M${sx} 75 Q${(sx + end.x) / 2} ${Math.max(8,end.y - 8)} ${end.x} ${end.y}`} stroke={receiver.id === target ? '#fde047' : '#dbeafe'} strokeWidth={receiver.id === target ? '1.5' : '1'} strokeDasharray="2 2" fill="none" opacity=".9"/>; })}
            <path d="M14 48 Q30 43 39 55 M86 48 Q70 43 61 55" stroke="#fecaca" strokeWidth="1.4" strokeDasharray="2 2" fill="none"/>
          </svg>
          {offenseRoster.map(player => fieldPlayer(player))}
          {defenseRoster.map(player => fieldPlayer(player, true))}
          {(() => { const p = playAnimation ? playFrame / 12 : 0; const from = animationType === 'run' ? { x: 50, y: 91 } : animationType === 'defense' ? { x: 50, y: 60 } : { x: 50, y: 79 }; const end = routeDestination(receivers.find(item => item.id === animationTarget) || receivers[0], animationRoutes); const to = animationType === 'run' ? { x: 50 + (runConcept === 'outside-left' ? -16 : runConcept === 'outside-right' ? 16 : runConcept === 'counter' ? (target === 'WR1' ? 12 : -12) : 0), y: 34 } : animationType === 'defense' ? { x: 50, y: 34 } : end; const x = from.x + (to.x - from.x) * p; const arc = throwDepth === 'deep' ? 27 : throwDepth === 'quick' ? 9 : 19; const y = from.y + (to.y - from.y) * p - (animationType === 'pass' ? Math.sin(p * Math.PI) * arc : 0); return <div aria-label="Football in play" style={{ position:'absolute',left:`${x}%`,top:`${y}%`,transform:'translate(-50%,-50%) rotate(-25deg)',width:25,height:15,borderRadius:'50%',background:'#9a4b20',border:'2px solid #f6d4a4',boxShadow:'0 2px 5px #0009',zIndex:12,transition:'left 75ms linear,top 75ms linear' }}><span style={{ position:'absolute',left:8,top:5,width:8,borderTop:'2px dashed #fff' }}/></div>; })()}
          <div style={{ position: 'absolute', left: 8, bottom: 8, color: 'white', fontSize: 11, fontWeight: 900, textShadow: '0 1px 3px #000' }}>{defenseMode ? 'WHITE = YOUR DEFENSE · CLICK A PLAYER' : 'WHITE = OFFENSE · CLICK RB OR RECEIVER'}</div>
          <div style={{ position: 'absolute', right: 8, bottom: 8, color: '#fee2e2', fontSize: 11, fontWeight: 900, textShadow: '0 1px 3px #000' }}>{defenseMode ? 'RED = CPU OFFENSE' : 'RED = CPU DEFENSE'}</div>
          <div style={{position:'absolute',left:'2%',right:'2%',bottom:'2%',zIndex:20,display:'flex',flexWrap:'wrap',alignItems:'center',justifyContent:'center',gap:7,padding:8,borderRadius:12,background:'rgba(3,12,20,.88)',backdropFilter:'blur(6px)',color:'#fff'}}>
            <button type="button" className="btn-secondary" onClick={()=>setDefenseMode(value=>!value)} style={{padding:'8px 10px'}}>{defenseMode?'OFFENSE':'DEFENSE'}</button>
            {!defenseMode && <button type="button" className="btn-primary" onClick={()=>setPlayType(value=>value==='pass'?'run':'pass')} style={{padding:'9px 13px',fontWeight:900}}>{playType==='pass'?'🏈 PASS':'💨 RUN'}</button>}
            {!defenseMode && playType==='pass' && <span style={{fontSize:12,fontWeight:900,color:playPhase==='routes'?'#fde047':'#fff'}}>{playPhase==='routes'?'TAP A RECEIVER TO THROW':`TARGET ${targetInfo.role} · L${playerLevel(targetInfo)}`}</span>}
            {!defenseMode && playType==='pass' && <select aria-label="Set receiver route" value={routes[target]||'go'} onChange={event=>setRoutes(current=>({...current,[target]:event.target.value}))} style={{maxWidth:135,padding:8,borderRadius:8}}><option value="slant">Slant</option><option value="go">Go</option><option value="out">Out</option><option value="post">Post</option><option value="curl">Curl</option><option value="drag">Drag</option></select>}
            {defenseMode ? <button type="button" className="btn-primary" onClick={()=>runDefensiveRep('middle')} style={{padding:'10px 16px'}}>READ & TACKLE</button> : <button type="button" className="btn-primary" disabled={playAnimation||playPhase==='routes'||game.status==='touchdown'||gameOver} onClick={()=>snap(playType==='run'?(runConcept==='outside-left'?'left':runConcept==='outside-right'?'right':'middle'):'middle')} style={{padding:'10px 20px',fontWeight:1000,fontSize:15}}>{playPhase==='routes'?'CHOOSE A RECEIVER':'SNAP THE BALL'}</button>}
            <button type="button" onClick={toggleFullscreen} className="btn-secondary" style={{padding:'8px 10px'}}>{fullscreen?'EXIT FULLSCREEN':'⛶ FULLSCREEN'}</button>
          </div>
        </div>
        {!fullscreen && <div style={{display:'flex',justifyContent:'space-between',gap:8,padding:'10px 2px 0',color:'var(--text-secondary)',fontSize:12}}><span>Snap the ball, then tap a receiver to throw.</span><button type="button" className="btn-secondary" onClick={toggleFullscreen}>⛶ Expand field / Fullscreen</button></div>}
        </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
        <strong>{downLabel || 'DRIVE COMPLETE'} · {game.yardsToGo} yards to first</strong>
        <span style={{ color: 'var(--text-secondary)', fontSize: 13 }}>Ball at your {game.yardLine}-yard mark · {game.plays} snaps</span>
      </div>
      {!fullscreen && <>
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
      {!defenseMode && playType !== 'kick' && game.status !== 'touchdown' && !gameOver && <div style={{ padding: 12, borderRadius: 12, background: 'rgba(127,127,127,.1)', marginBottom: 12 }}>
        <strong>CALL THE PLAY · customize before every snap</strong><div style={{ display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:8,marginTop:8 }}>
          <label style={{display:'grid',gap:4,fontWeight:800,fontSize:12}}>FORMATION<select value={formation} onChange={event=>setFormation(event.target.value)} style={{padding:8,borderRadius:8}}><option value="spread">Spread · balanced</option><option value="bunch">Bunch · tight receivers</option><option value="trips">Trips · overload right</option></select></label>
          {playType === 'run' ? <label style={{display:'grid',gap:4,fontWeight:800,fontSize:12}}>RUN CONCEPT<select value={runConcept} onChange={event=>setRunConcept(event.target.value)} style={{padding:8,borderRadius:8}}><option value="inside">Inside zone</option><option value="power">Power · downhill</option><option value="outside-left">Outside zone left</option><option value="outside-right">Outside zone right</option><option value="counter">Counter · misdirection</option></select></label> : receivers.map(receiver=><label key={receiver.id} style={{display:'grid',gap:4,fontWeight:800,fontSize:12}}>{receiver.role} ROUTE<select value={routes[receiver.id]||'go'} onChange={event=>setRoutes(current=>({...current,[receiver.id]:event.target.value}))} style={{padding:8,borderRadius:8}}><option value="slant">Slant</option><option value="go">Go / streak</option><option value="out">Out</option><option value="post">Post</option><option value="curl">Curl</option><option value="drag">Drag / cross</option></select></label>)}
        </div>
        {playType === 'pass' && <>
          <strong style={{display:'block',marginTop:10}}>Choose your receiver · click a player above or on the field</strong>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 8, marginTop: 8 }}>
            {receivers.map(receiver => <button type="button" key={receiver.id} onClick={() => setTarget(receiver.id)} aria-pressed={target === receiver.id} className={target === receiver.id ? 'btn-primary' : 'btn-secondary'} style={{ minHeight: 66, padding: 6 }}><strong>{receiver.name}</strong><small style={{ display: 'block' }}>L{playerLevel(receiver)} · {receiver.routeRunning} route · {receiver.catching} catch</small></button>)}
          </div>
          <label style={{display:'inline-grid',gap:4,marginTop:8,fontWeight:700}}>THROW DEPTH<select value={throwDepth} onChange={event => setThrowDepth(event.target.value)} style={{padding:6,borderRadius:8}}><option value="quick">Quick · safer, shorter</option><option value="standard">Standard · balanced</option><option value="deep">Deep · longer, riskier</option></select></label>
          <small style={{ color: 'var(--text-secondary)', display:'block', marginTop:6 }}>Coverage: {coverage}. Matchup: {targetInfo.name} vs {selectedDefender.role} (L{selectedDefender.level}). Pass window: {calculatePassWindow({receiver:selectedReceiver,defender:selectedDefender,passProtection:blockers[2]},coverage).window}; protection: {calculatePassWindow({receiver:selectedReceiver,defender:selectedDefender,passProtection:blockers[2]},coverage).pressure}.</small>
        </>}
      </div>}

      {!defenseMode && playType === 'kick' && game.down === 4 && game.status !== 'touchdown' && !gameOver ? <button type="button" className="btn-primary" onClick={kick} style={{ width: '100%', ...buttonStyle }}>Attempt {117 - game.yardLine}-yard field goal · {Math.round(getFieldGoalSuccessChance(game.yardLine, { kickAccuracy: 82 }) * 100)}% estimated chance</button> : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 8 }}>
          {['left', 'middle', 'right'].map((lane, index) => <button type="button" key={lane} className="btn-primary" disabled={game.status === 'touchdown' || gameOver || playType === 'kick'} onClick={() => snap(lane)} style={{ ...buttonStyle, minHeight: 70 }}><span style={{ display: 'block', fontSize: 22 }}>{['↖', '↑', '↗'][index]}</span>{playType === 'pass' ? ['SNAP · THROW LEFT', 'SNAP · THROW MIDDLE', 'SNAP · THROW RIGHT'][index] : ['SNAP · SWEEP LEFT', 'SNAP · POWER RUN', 'SNAP · SWEEP RIGHT'][index]}</button>)}
        </div>
      )}

      </>}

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
