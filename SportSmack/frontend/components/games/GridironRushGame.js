'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../app/context/AuthContext';
import { loadCloudGameSave, writeCloudGameSave } from '../../lib/games/cloudGameSaves';
import { readArcadeBest, writeArcadeBest } from '../../lib/games/arcadeRecords';
import { awardAthleteExperience, loadAthleteRoster, mergeAthleteRosters, saveAthleteRoster, trainAthleteAttribute } from '../../lib/games/athleteProgression';
import { calculatePassWindow, createInitialGameState, getFieldGoalSuccessChance, resolveDefensivePlay, resolveKick, resolvePass, resolveRun } from '../../lib/games/gridironRushEngine';
import { fieldPointFromClient, isPointerDrag, nearestReceiverToPoint } from '../../lib/games/gridironRushControls';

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
  const [aimPoint, setAimPoint] = useState(null);
  const [runLaneInput, setRunLaneInput] = useState('middle');
  const pointerStartRef = useRef(null);
  const suppressPlayerClickRef = useRef(false);
  const runLaneRef = useRef('middle');
  const runBoostRef = useRef(false);
  const runDiveRef = useRef(false);
  const [defenseMode, setDefenseMode] = useState(false);
  const [selectedDefenderId, setSelectedDefenderId] = useState('LB1');
  const [defenseStats, setDefenseStats] = useState({ defensiveStops: 0, defensiveYardsAllowed: 0 });
  const [fullscreen, setFullscreen] = useState(false);
  const fieldRef = useRef(null);
  const targetInfo = receivers.find(item => item.id === target) || receivers[0];
  const downLabel = ['1ST', '2ND', '3RD', '4TH'][game.down - 1];
  const coverage = useMemo(() => ['Cover 2', 'Man coverage', 'Blitz', 'Zone shell'][(game.plays + driveNumber * 3) % 4], [game.plays, driveNumber]);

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
    const animationTimer = window.setInterval(() => { frame += 1; setPlayFrame(frame); if (frame >= 12) { window.clearInterval(animationTimer); setPlayAnimation(false); setPlayPhase('ready'); } }, 75);
    if (next.plays >= 24 || (next.possession >= 7 && next.status !== 'touchdown')) setGameOver(true);
  };

  const animatePlay = () => {
    setPlayFrame(0);
    setPlayAnimation(true);
    let frame = 0;
    const timer = window.setInterval(() => {
      frame += 1;
      setPlayFrame(frame);
      if (frame >= 24) {
        window.clearInterval(timer);
        setPlayAnimation(false);
      }
    }, 120);
  };

  const snap = (lane, requestedType = playType) => {
    if (game.status === 'touchdown' || gameOver || defenseMode || playPhase !== 'ready') return;
    const runningBack = offenseRoster.find(player => player.id === 'RB');
    const selectedRunLane = runConcept === 'outside-left' ? 'left' : runConcept === 'outside-right' ? 'right' : runConcept === 'counter' ? (lane === 'left' ? 'right' : lane === 'right' ? 'left' : 'middle') : runConcept === 'power' ? 'middle' : lane;
    setAnimationRoutes({ ...routes });
    setAnimationTarget(target);
    if (requestedType === 'pass') {
      setAnimationType('pass');
      setPlayPhase('routes');
      setLastPlay('Ball snapped! Let the routes develop. Hold a receiver or the field, drag toward the target, then release to throw. You can also tap a receiver.');
      animatePlay();
      return;
    }
    setAnimationType('run');
    runLaneRef.current = selectedRunLane;
    setRunLaneInput(selectedRunLane);
    setPlayPhase('running');
    setLastPlay('HANDOFF! Use ← / → or A / D to steer the running back. Press ↑ to burst forward or ↓ to dive and finish the run.');
    setPlayFrame(0);
    setPlayAnimation(true);
    let runFrame = 0;
    const runAnimationTimer = window.setInterval(() => { runFrame += 1; setPlayFrame(runFrame); if (runFrame >= 24) window.clearInterval(runAnimationTimer); }, 100);
    window.setTimeout(() => {
      const liveLane = runLaneRef.current;
      const roll = Math.max(0, Math.min(.999, Math.random() + (runBoostRef.current ? .12 : 0) + (runDiveRef.current ? .18 : 0) - (coverage === 'Blitz' ? .08 : 0)));
      runBoostRef.current = false;
      runDiveRef.current = false;
      const next = resolveRun(game, liveLane, roll, { runningBack, blockers, defenders: defenseRoster });
      finishPlay(next);
      setOffensePlayers(current => awardAthleteExperience(current, 'RB', 24));
      setOffensePlayers(current => current.map(player => ['LT','LG','C','RG','RT'].includes(player.id) ? awardAthleteExperience([player], player.id, 5)[0] : player));
    }, 2600);
    return;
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
    if (next.status !== 'touchdown' && next.yardLine > game.yardLine) {
      setPlayPhase('running');
      setRunLaneInput('middle');
      runLaneRef.current = 'middle';
      runBoostRef.current = false;
      runDiveRef.current = false;
      setPlayFrame(0);
      setPlayAnimation(true);
      setLastPlay(`COMPLETE! ${receiver.name} has the ball. Use ← / → or A / D to run after the catch; ↑ bursts forward and ↓ dives.`);
      let catchFrame = 0;
      const catchTimer = window.setInterval(() => {
        catchFrame += 1;
        setPlayFrame(catchFrame);
        if (catchFrame >= 18) window.clearInterval(catchTimer);
      }, 100);
      window.setTimeout(() => {
        const extraYards = runLaneRef.current === 'left' || runLaneRef.current === 'right' ? 2 : 0;
        const bonus = (runBoostRef.current ? 2 : 0) + (runDiveRef.current ? 1 : 0) + extraYards;
        const finalYardLine = Math.min(100, next.yardLine + bonus);
        const scored = finalYardLine >= 100;
        const finalNext = { ...next, yardLine: finalYardLine, yardsToGo: scored ? 0 : Math.max(1, next.yardsToGo - bonus), score: next.score + (scored ? 7 : 0), status: scored ? 'touchdown' : next.status, message: scored ? `TOUCHDOWN! ${receiver.name} broke free after the catch.` : bonus ? `Complete to ${receiver.name}; you added ${bonus} yards after the catch.` : next.message };
        runBoostRef.current = false;
        runDiveRef.current = false;
        finishPlay(finalNext);
      }, 1900);
    } else {
      setPlayPhase('result');
      finishPlay(next);
    }
    setOffensePlayers(current => awardAthleteExperience(current, receiverId, 24));
    setOffensePlayers(current => awardAthleteExperience(current, 'QB', 12));
    setOffensePlayers(current => current.map(player => ['LT','LG','C','RG','RT'].includes(player.id) ? awardAthleteExperience([player], player.id, 5)[0] : player));
  };

  const kick = () => { if (playPhase !== 'ready' || playAnimation || gameOver || game.down !== 4) return; setAnimationType('kick'); finishPlay(resolveKick(game, Math.random(), { kickAccuracy: 82 })); };
  const runDefensiveRep = lane => {
    if (playPhase !== 'ready' || playAnimation || gameOver) return;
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
    setDefenseMode(false); setDefenseStats({ defensiveStops: 0, defensiveYardsAllowed: 0 });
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

  const scrimmageY = 62;
  const fieldYForYard = yard => scrimmageY - (yard - game.yardLine) * 2.2;
  const fieldPointFromEvent = (event, rect) => fieldPointFromClient(event.clientX, event.clientY, rect);
  const selectReceiverAtPoint = point => nearestReceiverToPoint(receivers, receiver => routeDestination(receiver, animationRoutes), point);
  const onFieldPointerDown = event => {
    if (event.button !== 0 || event.target.closest('select') || pointerStartRef.current) return;
    const playerButton = event.target.closest('button[data-player-id]');
    if (event.target.closest('button') && !(playPhase === 'routes' && playerButton)) return;
    if (defenseMode || gameOver || game.status === 'touchdown') return;
    if (playPhase !== 'routes' && playPhase !== 'ready') return;
    const rect = event.currentTarget.getBoundingClientRect();
    pointerStartRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      rect,
      playerId: playerButton?.dataset.playerId || null,
      gesture: playPhase === 'ready' ? 'snap' : 'aim'
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    if (playPhase === 'routes') {
      setAimPoint(fieldPointFromEvent(event, rect));
      event.preventDefault();
      return;
    }
    if (playType === 'pass') snap('middle', 'pass');
    else snap(runLaneInput, 'run');
  };
  const onFieldPointerMove = event => {
    const pointer = pointerStartRef.current;
    if (!pointer || pointer.pointerId !== event.pointerId || pointer.gesture === 'snap' && playPhase !== 'routes') return;
    const point = fieldPointFromEvent(event, pointer.rect);
    setAimPoint(point);
    const nearest = selectReceiverAtPoint(point);
    if (nearest && nearest.receiver.id !== target) setTarget(nearest.receiver.id);
    event.preventDefault();
  };
  const onFieldPointerUp = event => {
    const pointer = pointerStartRef.current;
    if (!pointer || pointer.pointerId !== event.pointerId) return;
    pointerStartRef.current = null;
    const dragged = isPointerDrag(pointer.x, pointer.y, event.clientX, event.clientY);
    const point = fieldPointFromEvent(event, pointer.rect);
    setAimPoint(null);
    if (playPhase !== 'routes') return;
    if (!dragged && !receivers.some(receiver => receiver.id === pointer.playerId)) return;
    suppressPlayerClickRef.current = true;
    window.setTimeout(() => { suppressPlayerClickRef.current = false; }, 0);
    const nearest = dragged ? selectReceiverAtPoint(point) : { receiver: receivers.find(receiver => receiver.id === pointer.playerId) };
    if (nearest?.receiver) {
      setTarget(nearest.receiver.id);
      throwToReceiver(nearest.receiver.id);
    }
  };
  const onFieldPointerCancel = event => {
    if (pointerStartRef.current?.pointerId !== event.pointerId) return;
    pointerStartRef.current = null;
    setAimPoint(null);
  };
  useEffect(() => {
    if (playPhase !== 'running') return undefined;
    const onKeyDown = event => {
      const keys = { ArrowLeft:'left', a:'left', A:'left', ArrowRight:'right', d:'right', D:'right', ArrowUp:'middle', w:'middle', W:'middle', ArrowDown:'middle', s:'middle', S:'middle' };
      const lane = keys[event.key];
      if (!lane || event.target.closest('input,textarea,select,[contenteditable="true"]')) return;
      event.preventDefault();
      if (lane !== 'middle') runLaneRef.current = lane;
      if (event.key === 'ArrowUp' || event.key.toLowerCase() === 'w') { runLaneRef.current = 'middle'; runBoostRef.current = true; }
      if (event.key === 'ArrowDown' || event.key.toLowerCase() === 's') runDiveRef.current = true;
      setRunLaneInput(runLaneRef.current);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [playPhase]);
  const routeDestination = (player, routeSet = routes) => {
    const route = routeSet[player.id] || (player.id === 'TE' ? 'out' : 'go');
    const side = player.id === 'WR1' ? -1 : 1;
    const startX = formation === 'bunch' ? ({ WR1: 27, WR2: 36, TE: 64 }[player.id] || player.x) : formation === 'trips' ? ({ WR1: 72, WR2: 82, TE: 90 }[player.id] || player.x) : player.x;
    const depth = route === 'go' ? 30 : route === 'slant' ? 20 : route === 'out' ? 16 : route === 'post' ? 25 : route === 'curl' ? 12 : 9;
    const endY = Math.max(7, scrimmageY - depth * 2.2);
    if (route === 'go') return { x: startX, y: endY };
    if (route === 'slant') return { x: Math.max(7, Math.min(93, startX + side * 20)), y: endY };
    if (route === 'out') return { x: player.id === 'WR1' ? 5 : 95, y: endY };
    if (route === 'post') return { x: player.id === 'WR1' ? 64 : 36, y: endY };
    if (route === 'curl') return { x: startX + side * 5, y: endY };
    return { x: player.id === 'WR1' ? 60 : 40, y: endY };
  };
  const fieldPlayer = (player, defense = false) => {
    const selected = defense ? (defenseMode && player.id === selectedDefenderId) : (!defenseMode && player.id === target && playType === 'pass');
    const isBlocker = !defense && blockers.some(item => item.id === player.id);
    const progress = playPhase === 'routes' || playPhase === 'running' ? playFrame / 24 : playPhase === 'result' && animationType === 'pass' ? 1 : playAnimation ? playFrame / 12 : 0;
    const selectedRouteEnd = routeDestination(targetInfo, animationRoutes);
    const pursuitX = defenseMode || animationType === 'run' || playType === 'run' ? 50 : selectedRouteEnd.x;
    const pursuitY = defenseMode || animationType === 'run' || playType === 'run' ? 59 : selectedRouteEnd.y;
    const moving = playAnimation && progress > 0 && (playPhase === 'routes' || animationType === 'run' || animationType === 'defense') && (defense || isBlocker || ['RB', 'WR1', 'WR2', 'TE'].includes(player.id));
    const routeEnd = routeDestination(player, animationRoutes);
    const runDirection = playPhase === 'running' ? (runLaneInput === 'left' ? -22 : runLaneInput === 'right' ? 22 : 0) : runConcept === 'outside-left' ? -16 : runConcept === 'outside-right' ? 16 : runConcept === 'counter' ? (target === 'WR1' ? 12 : -12) : 0;
    const formationX = formation === 'bunch' ? ({ WR1: 27, WR2: 36, TE: 64 }[player.id] || player.x) : formation === 'trips' ? ({ WR1: 72, WR2: 82, TE: 90 }[player.id] || player.x) : player.x;
    const startY = defense ? scrimmageY - (player.role === 'EDGE' ? 4 : player.role === 'LB' ? 11 : 19) : player.id === 'QB' ? scrimmageY + 6 : player.id === 'RB' ? scrimmageY + 11 : isBlocker ? scrimmageY + 2 : scrimmageY + 1;
    const x = defense ? player.x + (pursuitX - player.x) * progress * (player.role === 'EDGE' ? .82 : .68) : isBlocker ? player.x + (player.x < 50 ? 3 : -3) * progress : player.id === 'RB' ? player.x + progress * runDirection : ['WR1','WR2','TE'].includes(player.id) ? (playPhase === 'running' && player.id === animationTarget ? formationX + (routeEnd.x - formationX) + (runLaneInput === 'left' ? -progress * 18 : runLaneInput === 'right' ? progress * 18 : 0) : formationX + (routeEnd.x - formationX) * progress) : player.x;
    const y = defense ? startY + (pursuitY - startY) * progress * (player.role === 'EDGE' ? .9 : .72) : isBlocker ? startY - progress * 7 : player.id === 'RB' ? startY - progress * (playPhase === 'running' ? 27 : 23) : ['WR1','WR2','TE'].includes(player.id) ? (playPhase === 'running' && player.id === animationTarget ? routeEnd.y - progress * 25 : startY + (routeEnd.y - startY) * progress) : startY;
    return (
      <button key={player.id} type="button" data-player-id={player.id} onClick={() => {
        if (suppressPlayerClickRef.current) return;
        if (defense) { if (defenseMode) setSelectedDefenderId(player.id); return; }
        if (defenseMode) return;
        if (playPhase === 'routes' && receivers.some(receiver => receiver.id === player.id)) { throwToReceiver(player.id); return; }
        if (playPhase !== 'ready') return;
        if (player.id === 'RB') { setPlayType('run'); snap('middle', 'run'); }
        else if (receivers.some(receiver => receiver.id === player.id)) { setPlayType('pass'); setTarget(player.id); }
      }} aria-label={`${player.name}, ${player.role}, level ${playerLevel(player)}`} aria-pressed={selected} title={`${player.name} · Level ${playerLevel(player)} · ${attributeLabel(player)}`} style={{
        position: 'absolute', left: `${x}%`, top: `${y}%`, transform: 'translate(-50%,-50%)',
        width: 42, height: 58, minHeight: 58, padding: 0, border: 0, background: 'transparent', display: 'grid', placeItems: 'center', zIndex: moving ? 8 : 3,
        cursor: (defenseMode ? defense : !defense) && !isBlocker ? 'pointer' : 'default', filter: selected || (!defense && playPhase === 'routes' && receivers.some(item => item.id === player.id)) ? 'drop-shadow(0 0 9px #fde047)' : 'drop-shadow(0 2px 3px #0009)',
        transition: 'left 75ms linear, top 75ms linear, filter 150ms ease', animation: moving ? 'gridironRun .34s ease-in-out infinite alternate' : 'none'
      }}>
        <svg viewBox="0 0 48 64" width="46" height="60" role="img" aria-label={`${player.role} number ${player.number}`}>
          <defs><linearGradient id={`jersey-${player.id}`} x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor={defense ? '#ef5264' : '#f8fbff'}/><stop offset="1" stopColor={defense ? '#8f1027' : '#b9cce6'}/></linearGradient></defs>
          <ellipse cx="24" cy="59" rx="13" ry="3.5" fill="#06140d" opacity=".5"/>
          <g className={moving ? 'gridiron-legs gridiron-limbs-active' : 'gridiron-legs'}><path d="M18 41L22 45L18 55L15 59L10 58L14 48Z" fill="#18202b" stroke="#080e18" strokeWidth="1.2"/><path d="M29 41L26 46L31 55L35 59L40 58L35 47Z" fill="#18202b" stroke="#080e18" strokeWidth="1.2"/><path d="M10 57L19 57L21 61L8 61Z M30 57L39 57L42 61L29 61Z" fill="#090f19" stroke="#dbeafe" strokeWidth=".7"/></g>
          <g className={moving ? 'gridiron-arms gridiron-limbs-active' : 'gridiron-arms'}><path d="M13 24L6 33L9 40L14 38L19 30" fill="none" stroke={defense ? '#9f1d30' : '#d8a77e'} strokeWidth="6" strokeLinecap="round"/><path d="M35 24L42 33L39 40L34 38L29 30" fill="none" stroke={defense ? '#9f1d30' : '#d8a77e'} strokeWidth="6" strokeLinecap="round"/><path d="M5 35L9 38L12 34M43 35L39 38L36 34" stroke="#e8b994" strokeWidth="2" strokeLinecap="round"/></g>
          <path d="M11 23Q24 14 37 23L35 43Q24 49 13 43Z" fill={`url(#jersey-${player.id})`} stroke={selected ? '#facc15' : '#172033'} strokeWidth="2"/>
          <path d="M14 25L34 25M15 30L33 30" stroke={defense ? '#fca5a5' : '#60a5fa'} strokeWidth="1.3" opacity=".9"/>
          <path d="M24 25L24 44" stroke={defense ? '#7f1d1d' : '#1e3a8a'} strokeWidth="1" opacity=".45"/>
          <text x="24" y="39" textAnchor="middle" fontSize="10" fontWeight="1000" fill={defense ? '#fff' : '#14213d'}>{player.number}</text>
          <path d="M13 16Q12 4 24 4Q36 4 35 17L32 25L16 25Z" fill={defense ? '#991b2b' : '#1d4ed8'} stroke="#0b1220" strokeWidth="1.5"/>
          <ellipse cx="24" cy="17" rx="7.5" ry="8" fill="#e8b994" stroke="#172033" strokeWidth="1.2"/>
          <path d="M15 13Q15 4 24 4Q34 4 33 14L30 13L18 13Z" fill={defense ? '#dc3545' : '#3b82f6'} stroke="#111827" strokeWidth="1.5"/>
          <path d="M16 16L32 16L35 19L13 19Z" fill="#cbd5e1" stroke="#111827" strokeWidth="1.2"/><path d="M18 17L30 17M18 20L30 20" stroke="#111827" strokeWidth="1.2"/>
          {selected && <ellipse cx="24" cy="31" rx="22" ry="27" fill="none" stroke="#fde047" strokeWidth="2" strokeDasharray="3 2"/>}
        </svg><span style={{ position: 'absolute', top: -5, left: '50%', transform: 'translateX(-50%)', fontSize: 9, fontWeight: 900, color: '#fff', whiteSpace: 'nowrap', textShadow: '0 1px 3px #000,0 0 3px #000' }}>{player.role} · L{playerLevel(player)}</span>
      </button>
    );
  };

  return (
    <section ref={fieldRef} className="post-card gridiron-fullscreen-root" style={{ padding: fullscreen ? 'clamp(12px,2vw,24px)' : 'clamp(1rem, 3vw, 2rem)', overflow: fullscreen ? 'auto' : 'hidden', background: fullscreen ? '#081b13' : undefined, color: fullscreen ? '#f8fafc' : undefined }}>
      <style>{`.gridiron-fullscreen-root:fullscreen { width:100vw; height:100dvh; max-width:none; margin:0; border-radius:0; box-sizing:border-box; overflow:auto; background:#071a12; color:#f8fafc; } .gridiron-fullscreen-root:fullscreen .gridiron-field { height:min(82vh,900px) !important; min-height:560px !important; } .gridiron-fullscreen-root:fullscreen button,.gridiron-fullscreen-root:fullscreen select { touch-action:manipulation; -webkit-tap-highlight-color:transparent; } @keyframes gridironRun { from { translate:0 0; } to { translate:0 -3px; } } @keyframes gridironArmSwing { from { transform:rotate(-22deg); } to { transform:rotate(22deg); } } @keyframes gridironLegSwing { from { transform:rotate(18deg); } to { transform:rotate(-18deg); } } .gridiron-arms,.gridiron-legs { transform-box:fill-box; transform-origin:center; } .gridiron-limbs-active.gridiron-arms { animation:gridironArmSwing .24s ease-in-out infinite alternate; } .gridiron-limbs-active.gridiron-legs { animation:gridironLegSwing .24s ease-in-out infinite alternate; }`}</style>
      <p role="status" aria-live="polite" style={{ margin: '0 0 8px', color: 'var(--text-secondary)', fontSize: '.82rem' }}>{saveStatus}</p>
      <header style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <div><p style={{ color: 'var(--text-secondary)', margin: 0, letterSpacing: '.12em', fontWeight: 800 }}>SPORTSMACK GRIDIRON · ARCADE SEASON</p><h2 style={{ margin: '.2rem 0' }}>Gridiron Rush</h2><p style={{ margin: 0, color: 'var(--text-secondary)' }}>Pick your playmakers. Player ratings affect separation, catches, pressure, and blocking.</p></div>
        
      </header>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 8, marginTop: 16, padding: 12, borderRadius: 12, background: '#101b2a', color: 'white', textAlign: 'center' }}>
        <div><small style={{ color: '#9fb3c8' }}>SPORTSMACK</small><div style={{ fontSize: 27, fontWeight: 900 }}>{game.score}</div></div>
        <div><small style={{ color: '#9fb3c8' }}>DRIVE / DOWN</small><div style={{ fontSize: 18, fontWeight: 900 }}>{driveNumber} · {downLabel || '—'}</div><small>{game.yardsToGo} TO GO</small></div>
        <div><small style={{ color: '#9fb3c8' }}>CPU</small><div style={{ fontSize: 27, fontWeight: 900 }}>{opponentScore}</div></div>
      </div>

      <div style={{ background: '#0d281b', padding: fullscreen ? 8 : 0, borderRadius: 16, marginTop: 14 }}>
        {fullscreen && <div style={{ color: '#fff', padding: '0 0 10px', fontWeight: 900 }}>GRIDIRON RUSH · FULL FIELD VIEW</div>}
        <div className="gridiron-field" onPointerDown={onFieldPointerDown} onPointerMove={onFieldPointerMove} onPointerUp={onFieldPointerUp} onPointerCancel={onFieldPointerCancel} aria-label="Interactive football field. Click to snap, drag and release to pass, click the running back to hand off, and use arrow keys to run." style={{
          position: 'relative', width: '100%', minHeight: fullscreen ? '88vh' : 'min(90vw, 760px)', height: fullscreen ? '88vh' : 'min(90vw, 760px)', touchAction: 'none', userSelect: 'none',
          borderRadius: 14, overflow: 'hidden', border: '3px solid #d8e6d7', backgroundColor: '#176b3c',
          backgroundImage: 'repeating-linear-gradient(0deg, transparent 0, transparent 9.3%, rgba(255,255,255,.16) 9.3%, rgba(255,255,255,.16) 9.8%), repeating-linear-gradient(90deg, rgba(255,255,255,.06) 0, rgba(255,255,255,.06) 9.5%, transparent 9.5%, transparent 19%)'
        }}>
          <div style={{position:'absolute',inset:'0 0 auto',height:'5%',background:'rgba(10,42,86,.58)',borderBottom:'1px solid #fff8',display:'grid',placeItems:'center',color:'#fff',fontWeight:1000,letterSpacing:'.12em',fontSize:10,zIndex:1}}>OPPONENT SIDE · {100-game.yardLine} YDS TO GOAL</div>
          <div style={{position:'absolute',inset:'auto 0 0',height:'5%',background:'rgba(10,42,86,.58)',borderTop:'1px solid #fff8',display:'grid',placeItems:'center',color:'#fff',fontWeight:1000,letterSpacing:'.12em',fontSize:10,zIndex:1}}>YOUR SIDE · {game.yardLine} YDS FROM GOAL</div>
          {Array.from({length:7},(_,i)=>Math.max(0,Math.floor((game.yardLine-15)/5)*5)+i*5).filter(yard=>yard<=100 && yard>=Math.max(0,game.yardLine-16) && yard<=Math.min(100,game.yardLine+16)).map(yard=>{const y=fieldYForYard(yard);return <div key={yard} style={{position:'absolute',top:`${y}%`,left:0,right:0,borderTop:yard%10===0?'2px solid #ffffffaa':'1px solid #ffffff55',pointerEvents:'none'}}><span style={{position:'absolute',left:7,top:-15,color:'#fff',fontSize:11,fontWeight:900,textShadow:'0 1px 3px #000'}}>{yard}</span><span style={{position:'absolute',right:7,top:-15,color:'#fff',fontSize:11,fontWeight:900,textShadow:'0 1px 3px #000'}}>{yard}</span></div>})}
          <div style={{position:'absolute',top:`${scrimmageY}%`,left:0,right:0,borderTop:'3px solid #fff',boxShadow:'0 0 8px #fff8',zIndex:2,pointerEvents:'none'}}><span style={{position:'absolute',right:8,top:-20,padding:'2px 6px',borderRadius:5,background:'#111827',color:'#fff',fontSize:10,fontWeight:900}}>BALL · {game.yardLine}</span></div>
          <div style={{position:'absolute',top:`${fieldYForYard(Math.min(100,game.yardLine+game.yardsToGo))}%`,left:0,right:0,borderTop:'3px dashed #facc15',zIndex:2,pointerEvents:'none'}}><span style={{position:'absolute',right:8,top:-19,color:'#fde047',fontSize:10,fontWeight:900,textShadow:'0 1px 2px #000'}}>1ST DOWN</span></div>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
            <path d={`M50 ${scrimmageY+8} Q50 ${scrimmageY-4} 50 ${scrimmageY-16}`} stroke="#facc15" strokeWidth="1.2" strokeDasharray="2 2" fill="none"/>
            {aimPoint && <g><path d={`M50 ${scrimmageY+8} Q${(50+aimPoint.x)/2} ${(scrimmageY+aimPoint.y)/2-8} ${aimPoint.x} ${aimPoint.y}`} stroke="#fde047" strokeWidth="1.8" strokeDasharray="2 2" fill="none"/><circle cx={aimPoint.x} cy={aimPoint.y} r="2.8" fill="#fde047" stroke="#fff" strokeWidth=".8"/></g>}
            {receivers.map(receiver => { const end = routeDestination(receiver, animationRoutes); const sx = formation === 'bunch' ? ({ WR1: 27, WR2: 36, TE: 64 }[receiver.id] || receiver.x) : formation === 'trips' ? ({ WR1: 72, WR2: 82, TE: 90 }[receiver.id] || receiver.x) : receiver.x; return <path key={receiver.id} d={`M${sx} ${scrimmageY+1} Q${(sx + end.x) / 2} ${Math.max(8,end.y - 8)} ${end.x} ${end.y}`} stroke={receiver.id === target ? '#fde047' : '#dbeafe'} strokeWidth={receiver.id === target ? '1.5' : '1'} strokeDasharray="2 2" fill="none" opacity=".9"/>; })}
            <path d="M14 48 Q30 43 39 55 M86 48 Q70 43 61 55" stroke="#fecaca" strokeWidth="1.4" strokeDasharray="2 2" fill="none"/>
          </svg>
          {offenseRoster.map(player => fieldPlayer(player))}
          {defenseRoster.map(player => fieldPlayer(player, true))}
          {(() => { const p = playAnimation ? Math.min(1, playFrame / (playPhase === 'running' ? 24 : 12)) : 0; const from = animationType === 'run' ? { x: 50, y: scrimmageY + 17 } : animationType === 'defense' ? { x: 50, y: scrimmageY - 8 } : { x: 50, y: scrimmageY + 9 }; const end = routeDestination(receivers.find(item => item.id === animationTarget) || receivers[0], animationRoutes); const to = animationType === 'run' ? { x: 50 + (runLaneInput === 'left' ? -22 : runLaneInput === 'right' ? 22 : 0), y: Math.max(10,scrimmageY - 20) } : animationType === 'defense' ? { x: 50, y: Math.max(10,scrimmageY - 15) } : end; const x = from.x + (to.x - from.x) * p; const arc = 19; const y = from.y + (to.y - from.y) * p - (animationType === 'pass' ? Math.sin(p * Math.PI) * arc : 0); return <div aria-label="Football in play" style={{ position:'absolute',left:`${x}%`,top:`${y}%`,transform:'translate(-50%,-50%) rotate(-25deg)',width:25,height:15,borderRadius:'50%',background:'#9a4b20',border:'2px solid #f6d4a4',boxShadow:'0 2px 5px #0009',zIndex:12,transition:'left 75ms linear,top 75ms linear' }}><span style={{ position:'absolute',left:8,top:5,width:8,borderTop:'2px dashed #fff' }}/></div>; })()}
          <div style={{ position: 'absolute', left: 8, bottom: 8, color: 'white', fontSize: 11, fontWeight: 900, textShadow: '0 1px 3px #000' }}>{defenseMode ? 'WHITE = YOUR DEFENSE · CLICK A PLAYER' : playPhase === 'running' ? `BALL CARRIER · ${runLaneInput.toUpperCase()} · USE ARROW KEYS` : 'CLICK FIELD TO SNAP · CLICK RB TO HAND OFF · DRAG & RELEASE TO PASS'}</div>
          <div style={{ position: 'absolute', right: 8, bottom: 8, color: '#fee2e2', fontSize: 11, fontWeight: 900, textShadow: '0 1px 3px #000' }}>{defenseMode ? 'RED = CPU OFFENSE' : 'RED = CPU DEFENSE'}</div>
          <div style={{position:'absolute',left:8,top:8,zIndex:20,display:'flex',gap:5}}>
            <button type="button" className="btn-secondary" disabled={playPhase!=='ready'||playAnimation} onClick={()=>setDefenseMode(value=>!value)} style={{padding:'6px 9px',minHeight:34,fontSize:11}}>{defenseMode?'OFFENSE':'DEFENSE'}</button>
            <select aria-label="CPU difficulty" value={difficulty} onChange={event=>setDifficulty(event.target.value)} style={{padding:'5px 7px',minHeight:34,borderRadius:8,fontSize:11}}><option value="rookie">ROOKIE</option><option value="pro">PRO</option><option value="all-pro">ALL-PRO</option></select>
          </div>
          <div style={{position:'absolute',left:8,bottom:8,zIndex:20,maxWidth:'calc(100% - 16px)',display:'flex',flexWrap:'wrap',alignItems:'center',justifyContent:'flex-start',gap:5,padding:6,borderRadius:12,background:'rgba(3,12,20,.88)',backdropFilter:'blur(6px)',color:'#fff'}}>

            {!defenseMode && <button type="button" className="btn-primary" disabled={playPhase!=='ready'||playAnimation} onClick={()=>setPlayType(value=>value==='pass'?'run':'pass')} style={{padding:'7px 10px',minHeight:38,fontWeight:900}}>{playType==='pass'?'PASS':'RUN'}</button>}
            {!defenseMode && game.down===4 && game.status!=='touchdown' && !gameOver && <button type="button" className="btn-secondary" onClick={kick} disabled={playPhase!=='ready'||playAnimation||gameOver} style={{padding:'9px 11px'}}>🦵 KICK</button>}
            {!defenseMode && playType==='run' && <div role="group" aria-label="Running lane" style={{display:'flex',gap:3}}>
              <button type="button" className={runConcept==='outside-left'?'btn-primary':'btn-secondary'} onClick={()=>setRunConcept('outside-left')} style={{padding:'6px 8px',minHeight:34,fontSize:11}}>◀ LEFT</button>
              <button type="button" className={runConcept==='inside'?'btn-primary':'btn-secondary'} onClick={()=>setRunConcept('inside')} style={{padding:'6px 8px',minHeight:34,fontSize:11}}>MID</button>
              <button type="button" className={runConcept==='outside-right'?'btn-primary':'btn-secondary'} onClick={()=>setRunConcept('outside-right')} style={{padding:'6px 8px',minHeight:34,fontSize:11}}>RIGHT ▶</button>
            </div>}
            {!defenseMode && playType==='pass' && <span style={{fontSize:12,fontWeight:900,color:playPhase==='routes'?'#fde047':'#fff'}}>{playPhase==='routes'?'HOLD + DRAG, RELEASE TO THROW':playPhase==='running'?'USE ARROWS TO STEER':`TARGET ${targetInfo.role} · L${playerLevel(targetInfo)}`}</span>}
            {!defenseMode && playType==='pass' && <select aria-label="Set receiver route" disabled={playPhase!=='ready'||playAnimation} value={routes[target]||'go'} onChange={event=>setRoutes(current=>({...current,[target]:event.target.value}))} style={{maxWidth:100,padding:6,borderRadius:8,fontSize:12}}><option value="slant">Slant</option><option value="go">Go</option><option value="out">Out</option><option value="post">Post</option><option value="curl">Curl</option><option value="drag">Drag</option></select>}
            {defenseMode ? <button type="button" className="btn-primary" onClick={()=>runDefensiveRep('middle')} disabled={playAnimation||playPhase!=='ready'||gameOver} style={{padding:'10px 16px'}}>READ & TACKLE</button> : <button type="button" className="btn-primary" disabled={playAnimation||playPhase!=='ready'||game.status==='touchdown'||gameOver} onClick={()=>snap(playType==='run'?(runConcept==='outside-left'?'left':runConcept==='outside-right'?'right':'middle'):'middle')} disabled={playAnimation||playPhase!=='ready'||game.status==='touchdown'||gameOver} style={{padding:'9px 15px',minHeight:42,fontWeight:1000,fontSize:14,boxShadow:'0 3px 12px #0008'}}>{playPhase==='routes'?'DRAG & RELEASE TO THROW':playPhase==='running'?'RUNNING · USE ARROWS':'CLICK FIELD TO SNAP'}</button>}
            <button type="button" onClick={toggleFullscreen} className="btn-secondary" style={{padding:'7px 9px',minHeight:38}}>{fullscreen?'EXIT':'⛶'}</button>
          </div>
        </div>

        </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
        <strong>{downLabel || 'DRIVE COMPLETE'} · {game.yardsToGo} yards to first</strong>
        <span style={{ color: 'var(--text-secondary)', fontSize: 13 }}>Ball at your {game.yardLine}-yard mark · {game.plays} snaps</span>
      </div>
      {!fullscreen && <>
        <div style={{ marginTop: 12, padding: 12, borderRadius: 12, background: 'rgba(127,127,127,.08)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div><strong>{playPhase === 'routes' ? 'LIVE PLAY · DRAG TO AIM' : playPhase === 'running' ? 'BALL CARRIER CONTROL' : defenseMode ? 'DEFENSIVE CONTROL' : 'FIELD CONTROLS'}</strong><p style={{ margin: '3px 0 0', color: 'var(--text-secondary)', fontSize: 13 }}>{playPhase === 'routes' ? 'Hold and drag toward the receiver or open space, then release to throw. Aiming stays live while routes develop.' : playPhase === 'running' ? 'Steer with ← / → or A / D. ↑ bursts forward; ↓ dives to finish.' : 'Click the field to snap. Click the RB for a handoff; click a receiver to select a target.'}</p></div>
          {game.down === 4 && !defenseMode && game.status !== 'touchdown' && !gameOver && <button type="button" className="btn-secondary" onClick={() => setPlayType('kick')}>🦵 Set up a kick</button>}
          {playType === 'kick' && game.down === 4 && !defenseMode && game.status !== 'touchdown' && !gameOver && <button type="button" className="btn-primary" onClick={kick}>Attempt {117 - game.yardLine}-yard field goal · {Math.round(getFieldGoalSuccessChance(game.yardLine, { kickAccuracy: 82 }) * 100)}%</button>}
        </div>
        {defenseMode && <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}><strong style={{ alignSelf: 'center' }}>Stops {defenseStats.defensiveStops} · Yards allowed {defenseStats.defensiveYardsAllowed}</strong>{['left','middle','right'].map(lane => <button type="button" key={lane} className="btn-secondary" onClick={() => runDefensiveRep(lane)}>Read {lane}</button>)}</div>}
      </>}

      <div aria-live="polite" style={{ marginTop: 8, padding: '8px 12px', borderRadius: 10, background: 'rgba(127,127,127,.08)', fontSize: 13 }}><strong>LAST PLAY:</strong> {lastPlay}</div>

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
