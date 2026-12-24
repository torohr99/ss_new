'use client';

import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../app/context/AuthContext';
import { loadCloudGameSave, writeCloudGameSave } from '../../lib/games/cloudGameSaves';
import { readArcadeBest, writeArcadeBest } from '../../lib/games/arcadeRecords';
import { awardAthleteExperience, loadAthleteRoster, mergeAthleteRosters, saveAthleteRoster, trainAthleteAttribute } from '../../lib/games/athleteProgression';
import {
  advanceBaseRunners,
  answerTrivia,
  playBaseballPitch,
  playBasketballShot,
  resolveBaseballFielding,
  resolveBasketballDefense,
  resolveBasketballDrive,
  resolveHockeyCheck,
  resolveHockeyPass,
  resolveSoccerDefense,
  resolveSoccerPass,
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

function PlayerSprite({ x, y, color = '#2563eb', number = '10', dark = false, level, selected = false, onClick }) {
  return (
    <g className="arcade-player-sprite" transform={`translate(${x} ${y})`} onClick={onClick} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') onClick?.(); }} role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined} aria-label={onClick ? `Select player level ${level}` : undefined} style={{ ...(onClick ? { cursor: 'pointer' } : {}), transition: 'transform 650ms cubic-bezier(.2,.8,.2,1)', transformOrigin: '0px 0px' }}>
      <ellipse cx="0" cy="23" rx="15" ry="4" fill="rgba(0,0,0,.22)" />
      <circle cx="0" cy="-13" r="8" fill={dark ? '#f3c7a5' : '#e9b994'} stroke="#243247" strokeWidth="1.5" />
      <path d="M-12 -5Q0 -11 12 -5L10 19Q0 25 -10 19Z" fill={color} stroke={selected ? '#facc15' : '#fff'} strokeWidth={selected ? '3' : '1.5'}/><path d="M-9 -2H9M-8 2H8" stroke="rgba(255,255,255,.45)" strokeWidth="1.5"/>
      <text x="0" y="12" textAnchor="middle" fontSize="10" fontWeight="900" fill="#fff">{number}</text>{level && <text x="0" y="-25" textAnchor="middle" fontSize="11" fontWeight="900" fill="#fff" stroke="#111827" strokeWidth="2" paintOrder="stroke">L{level}</text>}{selected && <circle cx="0" cy="7" r="20" fill="none" stroke="#facc15" strokeWidth="2" /> }
      <g className="arcade-sprite-limbs"><path d="M-8 19L-10 26L-15 30M8 19L10 26L15 30" stroke="#243247" strokeWidth="4.5" strokeLinecap="round"/><path d="M-10 0L-17 7L-19 14M10 0L17 7L19 14" stroke={dark ? '#f3c7a5' : '#e9b994'} strokeWidth="4.5" strokeLinecap="round"/><path d="M-18 14L-21 16M18 14L21 16" stroke="#243247" strokeWidth="3" strokeLinecap="round"/></g>
    </g>
  );
}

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

const ATHLETES = {
  basketball: [{id:'ace',name:'J. Ace',role:'Point Guard',level:86,shooting:89,release:91,speed:88,handling:90,defense:82},{id:'knox',name:'M. Knox',role:'Wing Scorer',level:82,shooting:85,release:78,speed:84,handling:82,defense:80},{id:'tower',name:'D. Tower',role:'Big',level:79,shooting:72,release:70,speed:68,handling:72,defense:91}],
  baseball: [{id:'slugger',name:'B. Slugger',role:'Power Hitter',level:87,contact:82,power:96,speed:70,range:72,arm:80},{id:'sprinter',name:'T. Swift',role:'Contact Hitter',level:83,contact:94,power:74,speed:90,range:84,arm:78},{id:'rookie',name:'C. Rookie',role:'Utility',level:76,contact:78,power:78,speed:82,range:80,arm:82}],
  soccer: [{id:'finisher',name:'A. Finley',role:'Striker',level:89,finishing:94,pace:90,composure:86,passing:82,tackling:66},{id:'winger',name:'R. Cruz',role:'Winger',level:84,finishing:85,pace:96,composure:78,passing:91,tackling:70},{id:'rookie',name:'S. Young',role:'Forward',level:77,finishing:78,pace:82,composure:74,passing:76,tackling:72}],
  hockey: [{id:'sniper',name:'L. Sharp',role:'Sniper',level:90,accuracy:94,power:86,speed:88,checking:76,passing:88,hands:92},{id:'cannon',name:'P. Cannon',role:'Power Forward',level:86,accuracy:82,power:97,speed:78,checking:93,passing:78,hands:80},{id:'rookie',name:'N. Frost',role:'Rookie',level:77,accuracy:78,power:79,speed:83,checking:79,passing:80,hands:78}],
  trivia: [{id:'analyst',name:'K. Analyst',role:'Sports Analyst',level:88,iq:94,focus:86},{id:'historian',name:'R. History',role:'Sports Historian',level:84,iq:89,focus:82},{id:'rookie',name:'P. Rookie',role:'Rookie',level:75,iq:76,focus:72}]
};
const athleteAttributes = athlete => Object.entries(athlete || {}).filter(([key,value]) => !['id','name','role','level'].includes(key) && typeof value === 'number').map(([key,value]) => key.toUpperCase() + ' ' + value).join(' · ');

export default function SportsMiniGame({ game }) {
  const { user, loading: authLoading } = useAuth();
  const [saveStatus, setSaveStatus] = useState('Progress saved on this device');
  const cloudReady = useRef(false);
  const cloudRevision = useRef(0);
  const cloudQueue = useRef(Promise.resolve());
  const [state, setState] = useState(() => ({ ...INITIAL[game], ...(['baseball', 'soccer', 'hockey'].includes(game) ? { [game === 'baseball' ? 'pitchZone' : 'keeperDirection']: randomLane() } : {}) }));
  const [lastTrivia, setLastTrivia] = useState(null);
  const [questionSet, setQuestionSet] = useState(() => TRIVIA.slice(0, 10));
  const [meter, setMeter] = useState(0);
  const resultValue = game === 'basketball' || game === 'trivia' ? state.score : game === 'baseball' ? state.runs : state.goals;
  const [bestResult, setBestResult] = useState(0);
  const [roster, setRoster] = useState(() => loadAthleteRoster(game, ATHLETES[game] || []));
  const [trainingAttribute, setTrainingAttribute] = useState('');
  const [opponentScore, setOpponentScore] = useState(0);
  const [cpuMessage, setCpuMessage] = useState('The computer is ready. Make your move.');
  const [difficulty, setDifficulty] = useState('pro');
  const [athleteId, setAthleteId] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  const [playAnimating, setPlayAnimating] = useState(false);
  const gameRef = useRef(null);
  const athlete = roster.find(player => player.id === athleteId) || roster[0];
  const rewardAthlete = points => setRoster(current => awardAthleteExperience(current, athlete?.id, points));
  const skillRoll = () => Math.max(0, Math.min(0.999999, Math.random() + (difficulty === 'rookie' ? -0.15 : difficulty === 'all-star' ? 0.12 : 0)));
  useEffect(() => { setBestResult(readArcadeBest(game)); const nextRoster = loadAthleteRoster(game, ATHLETES[game] || []); setRoster(nextRoster); setAthleteId(nextRoster[0]?.id || ''); setTrainingAttribute(''); }, [game]);
  useEffect(() => { if (roster.length) saveAthleteRoster(game, roster); }, [game, roster]);
  useEffect(() => {
    cloudReady.current = false;
    if (authLoading) return undefined;
    if (!user) {
      setSaveStatus('Progress saved on this device · sign in to sync');
      return undefined;
    }
    let active = true;
    (async () => {
      const localRoster = loadAthleteRoster(game, ATHLETES[game] || []);
      const localBest = readArcadeBest(game);
      try {
        const saved = await loadCloudGameSave(game);
        if (!active) return;
        if (saved) {
          if (saved.schemaVersion !== 1 || saved.state?.schemaVersion !== 1 || !Array.isArray(saved.state.roster)) {
            setSaveStatus('Cloud progress version is newer · local progress preserved');
            return;
          }
          cloudRevision.current = saved.revision;
          setRoster(mergeAthleteRosters(localRoster, saved.state.roster));
          setBestResult(Math.max(localBest, Number(saved.state.bestResult) || 0));
          setSaveStatus('Account progress loaded');
        } else {
          const created = await writeCloudGameSave(game, { schemaVersion: 1, roster: localRoster, bestResult: localBest }, 0);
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
  }, [game, user?.id, authLoading]);
  useEffect(() => {
    if (!user || !cloudReady.current) return undefined;
    const timer = window.setTimeout(() => {
      cloudQueue.current = cloudQueue.current.then(async () => {
        const saved = await writeCloudGameSave(game, { schemaVersion: 1, roster, bestResult }, cloudRevision.current);
        cloudRevision.current = saved.revision;
        setSaveStatus('Athlete development saved to your account');
      }).catch(error => setSaveStatus(error.conflict
        ? 'Progress changed on another device · reload before continuing'
        : 'Cloud sync paused · local progress remains saved'));
    }, 900);
    return () => window.clearTimeout(timer);
  }, [game, roster, bestResult, user?.id]);
  useEffect(() => { setPlayAnimating(true); const timer = window.setTimeout(() => setPlayAnimating(false), 900); return () => window.clearTimeout(timer); }, [state]);
  useEffect(() => { const onFullscreenChange = () => setFullscreen(Boolean(document.fullscreenElement)); document.addEventListener('fullscreenchange', onFullscreenChange); return () => document.removeEventListener('fullscreenchange', onFullscreenChange); }, []);
  const toggleFullscreen = async () => { if (!gameRef.current) return; try { if (document.fullscreenElement) await document.exitFullscreen(); else await gameRef.current.requestFullscreen(); } catch { setCpuMessage('Fullscreen is unavailable in this browser.'); } };
  useEffect(() => { if (game === 'trivia') setQuestionSet(shuffleTrivia()); }, [game]);
  const progress = game === 'basketball' ? state.shots / 10 : game === 'baseball' ? state.pitches / 12 : game === 'trivia' ? state.index / questionSet.length : state.shots / 5;
  useEffect(() => {
    if (state.finished) setBestResult(best => { const next = Math.max(best, resultValue); writeArcadeBest(game, next); return next; });
  }, [game, state.finished, resultValue]);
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
  const cycleAthlete = () => { const index = roster.findIndex(player => player.id === athlete?.id); setAthleteId(roster[(index + 1) % roster.length]?.id || ''); };
  const trainSelectedAthlete = () => { if (!trainingAttribute || !athlete) return; setRoster(current => trainAthleteAttribute(current, athlete.id, trainingAttribute)); };
  const driveBasketball = lane => { setState(current => resolveBasketballDrive(current, lane, skillRoll(), athlete, { defense: 82 })); rewardAthlete(12); };
  const defendBasketball = lane => { setState(current => resolveBasketballDefense(current, lane, skillRoll(), athlete, { shooting: 82 })); rewardAthlete(12); };
  const soccerPass = lane => { setState(current => resolveSoccerPass(current, lane, skillRoll(), athlete, { pace: 84 }, { tackling: 82 })); rewardAthlete(12); };
  const soccerDefend = lane => { setState(current => resolveSoccerDefense(current, lane, skillRoll(), athlete, { pace: 84 })); rewardAthlete(12); };
  const hockeyPass = lane => { setState(current => resolveHockeyPass(current, lane, skillRoll(), athlete, { hands: 86 }, { stickChecking: 82 })); rewardAthlete(12); };
  const hockeyCheck = lane => { setState(current => resolveHockeyCheck(current, lane, skillRoll(), athlete, { balance: 78 })); rewardAthlete(12); };
  const baseballField = lane => { setState(current => resolveBaseballFielding(current, lane, skillRoll(), athlete, { speed: 82 })); rewardAthlete(12); };
  const baseballAdvance = style => { setState(current => advanceBaseRunners(current, style, skillRoll(), athlete)); rewardAthlete(8); };

  const shootBasketball = (distance, lane) => {
    action(current => playBasketballShot(current, distance, lane, skillRoll(), meter, athlete));
    rewardAthlete(24);
    const cpuChance = difficulty === 'rookie' ? 0.32 : difficulty === 'all-star' ? 0.58 : 0.45;
    const made = Math.random() < Math.max(.08, cpuChance - (state.defenseBoost || 0));
    if (made) setOpponentScore(score => score + (distance === 'three' ? 3 : 2));
    setCpuMessage(made ? 'CPU answered with a bucket. You need to keep pace!' : 'CPU missed its response. Take advantage.');
  };
  const swing = zone => {
    rewardAthlete(20);
    setState(current => {
      const next = playBaseballPitch(current, zone, current.pitchZone, skillRoll(), athlete);
      return next.finished ? next : { ...next, pitchZone: randomLane() };
    });
    setCpuMessage('CPU pitcher changed speeds and location. Watch the next pitch and adjust your swing.');
  };
  const penalty = direction => {
    rewardAthlete(22);
    action(current => ({ ...takePenalty(current, direction, current.keeperDirection, skillRoll(), athlete), keeperDirection: randomLane() }));
    setCpuMessage('The computer goalkeeper read your shot. Change your target next time.');
  };
  const hockey = (direction, power) => {
    rewardAthlete(22);
    action(current => ({ ...takeHockeyShot(current, direction, current.keeperDirection, power, skillRoll(), athlete), keeperDirection: randomLane() }));
    setCpuMessage(power === 'slap' ? 'The goalie tracked the heavy shot. Mix in a quick release.' : 'The goalie is adjusting. Change your release point.');
  };
  const trivia = index => {
    const question = questionSet[state.index];
    const result = answerTrivia(state, index, questionSet);
    setLastTrivia({ question: question.question, correct: index === question.correct, correctAnswer: question.answers[question.correct], explanation: question.explanation });
    const bonus = index === question.correct ? Math.max(0, Math.round(((athlete.iq || 65) - 65) / 4)) : 0;
    if (index === question.correct) rewardAthlete(24);
    setState({ ...result, score: result.score + bonus, message: bonus ? result.message + ' Athlete IQ bonus: +' + bonus + '.' : result.message });
    const cpuCorrect = Math.random() < (difficulty === 'rookie' ? 0.48 : difficulty === 'all-star' ? 0.86 : 0.68);
    if (cpuCorrect) setOpponentScore(score => score + 100);
    setCpuMessage(cpuCorrect ? 'CPU got that one right too. Can you build a streak?' : 'CPU missed that question. You have the edge.');
  };

  return (
    <section ref={gameRef} className="post-card arcade-game-fullscreen" style={{ padding: fullscreen ? 'clamp(12px,2vw,24px)' : 'clamp(1rem, 3vw, 2rem)', overflowY: fullscreen ? 'auto' : 'visible', background: fullscreen ? '#0b1424' : undefined, color: fullscreen ? '#f8fafc' : undefined }}>
      <style>{`.arcade-game-fullscreen:fullscreen { width:100vw; height:100dvh; max-width:none; margin:0; border-radius:0; box-sizing:border-box; overflow:auto; background:#0b1424; color:#f8fafc; } .arcade-game-fullscreen:fullscreen .arcade-live-scene { height:min(58vh,620px) !important; min-height:320px; } .arcade-player-sprite { transform-box:fill-box; transform-origin:center; } .arcade-sprite-limbs { transform-origin:24px 20px; animation:arcadeRunCycle .42s ease-in-out infinite alternate; } .arcade-player-sprite:not(:hover) .arcade-sprite-limbs { animation-play-state:paused; } .arcade-live-scene.is-playing .arcade-player-sprite .arcade-sprite-limbs { animation-play-state:running; } @keyframes arcadeRunCycle { from { transform:rotate(-7deg) translateY(-1px); } to { transform:rotate(7deg) translateY(1px); } }`}</style>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <div>
          <p style={{ color: 'var(--text-secondary)', margin: 0 }}>SPORTSMACK ARCADE</p>
          <h2 style={{ margin: '.2rem 0' }}>{({ basketball: 'Court Kings', baseball: 'Diamond Duel', soccer: 'Matchday Mayhem', hockey: 'Breakaway Blitz', trivia: 'Sports IQ' })[game]}</h2>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '.75rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn-secondary" onClick={toggleFullscreen}>{fullscreen ? 'Exit fullscreen' : '⛶ Fullscreen'}</button>
          <label style={{ display: 'grid', gap: '.2rem', fontSize: '.7rem', color: 'var(--text-secondary)', fontWeight: 800 }}>CPU LEVEL<select value={difficulty} onChange={event => setDifficulty(event.target.value)} style={{ padding: '.45rem', borderRadius: 8 }}><option value="rookie">Rookie</option><option value="pro">Pro</option><option value="all-star">All-Star</option></select></label>
          <div style={{ textAlign: 'right' }}>
          <strong>{game === 'basketball' ? `${state.score} PTS · ${state.shots}/10 SHOTS · 🔥 ${state.streak} STREAK` : game === 'baseball' ? `${state.runs} RUNS · ${state.outs}/3 OUTS` : game === 'trivia' ? `${state.score} PTS · ${state.index}/${questionSet.length}` : `${state.goals} GOALS · ${state.shots}/5 SHOTS`}</strong>
          <div style={{ color: 'var(--text-secondary)', fontSize: '.8rem', marginTop: '.2rem' }}>LOCAL BEST: {bestResult}{game === 'basketball' || game === 'trivia' ? ' PTS' : game === 'baseball' ? ' RUNS' : ' GOALS'}</div>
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
      <details style={{ marginTop: '1rem', padding: '.75rem .85rem', borderRadius: 12, border: '1px solid var(--border-color,rgba(127,127,127,.25))' }}>
        <summary style={{ cursor: 'pointer', fontWeight: 900 }}>ROSTER & TRAINING · {athlete?.name || 'Select player'}</summary>
        <div style={{ paddingTop: 8 }}>
        <strong>PLAYER DEVELOPMENT & ROSTER</strong><small style={{ color: 'var(--text-secondary)', marginLeft: 8 }}>Click your on-field player to cycle through the roster</small><div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 8, marginTop: 8 }}>
          {(ATHLETES[game] || []).map(player => <button key={player.id} type="button" onClick={() => setAthleteId(player.id)} aria-pressed={athlete?.id === player.id} className={athlete?.id === player.id ? 'btn-primary' : 'btn-secondary'} style={{ textAlign: 'left', padding: 10, minHeight: 76 }}><strong>{player.name}</strong><small style={{ display: 'block' }}>{player.role}</small><b style={{ display: 'block', fontSize: 18 }}>LEVEL {player.level}</b><small style={{display:'block'}}>XP {player.xp || 0}/100 · Skill points {player.skillPoints || 0}</small></button>)}
        </div>{athlete && <><small style={{ display: 'block', marginTop: 8, color: 'var(--text-secondary)' }}>Active: {athlete.name} · {athleteAttributes(athlete)}</small><div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:8}}><select aria-label='Attribute to train' value={trainingAttribute} onChange={event=>setTrainingAttribute(event.target.value)} style={{padding:8,borderRadius:8,flex:'1 1 160px'}}><option value=''>Choose attribute to train</option>{Object.keys(athlete).filter(key=>!['id','name','role','level','xp','skillPoints'].includes(key)&&typeof athlete[key]==='number').map(key=><option key={key} value={key}>{key.toUpperCase()}</option>)}</select><button type='button' className='btn-secondary' onClick={trainSelectedAthlete} disabled={!trainingAttribute || !(athlete.skillPoints>0)}>Train +2 · 1 skill point</button></div></>}
        </div>
      </details>
      <div style={{ position: 'relative', marginTop: '1rem' }}>
      <svg className={`arcade-live-scene${playAnimating ? ' is-playing' : ''}`} role="img" aria-label={`${game} arena with your player and computer opponent`} viewBox="0 0 600 180" style={{ display: 'block', width: '100%', height: fullscreen ? 'min(58vh,620px)' : 340, marginTop: '1rem', borderRadius: 14, overflow: 'hidden', border: '2px solid rgba(255,255,255,.3)', background: '#15233a' }}>
        {game === 'basketball' ? <>
          <rect width="600" height="180" fill="#b86d3d"/><rect x="12" y="10" width="576" height="160" rx="5" fill="none" stroke="#fff" strokeWidth="3"/><path d="M300 10V170 M300 90m-55 0a55 55 0 1 0 110 0a55 55 0 1 0-110 0 M12 45H105V135H12 M588 45H495V135H588" fill="none" stroke="#fff" strokeWidth="2" opacity=".8"/><path d="M90 90H110 M490 90H510" stroke="#f97316" strokeWidth="6"/><PlayerSprite x={210 + (Number(state.driveAdvantage)||0)*150} y={105} color="#1d4ed8" number="23" level={athlete?.level} selected onClick={cycleAthlete}/><PlayerSprite x={390} y={105} color="#b91c1c" number="8" dark level={84}/><PlayerSprite x={345} y={52} color="#b91c1c" number="5" dark level={81}/><PlayerSprite x={455} y={65} color="#b91c1c" number="12" dark level={78}/><circle cx={260 + (Number(state.driveAdvantage)||0)*180} cy="82" r="10" fill="#f97316" stroke="#fff" strokeWidth="2" style={{ transition: "cx 700ms ease, cy 700ms ease" }}/>
        </> : game === 'baseball' ? <>
          <rect width="600" height="180" fill="#347b45"/><path d="M300 24 L470 90 L300 156 L130 90 Z" fill="#bd8850" stroke="#f8e7c7" strokeWidth="3"/><path d="M300 24L300 156 M130 90H470" stroke="#fff" strokeWidth="2" opacity=".65"/><circle cx="300" cy="90" r="22" fill="#c49a6c" stroke="#fff" strokeWidth="2"/><path d="M290 146L300 136L310 146L300 156Z" fill="#fff"/><PlayerSprite x={300} y={62} color="#b91c1c" number="P" dark level={86}/><PlayerSprite x={300} y={142} color="#1d4ed8" number="B" level={athlete?.level} selected onClick={cycleAthlete}/>{state.bases?.first && <PlayerSprite x={470} y={90} color="#2563eb" number="1B" level={78}/>}{state.bases?.second && <PlayerSprite x={300} y={25} color="#2563eb" number="2B" level={81}/>}{state.bases?.third && <PlayerSprite x={130} y={90} color="#2563eb" number="3B" level={79}/>}<PlayerSprite x={420 - (state.lastHit ? 24 : 0)} y={90 - (state.lastHit ? 16 : 0)} color="#b91c1c" number="2" dark level={81}/><PlayerSprite x={205 + (state.lastHit ? 18 : 0)} y={65 - (state.lastHit ? 12 : 0)} color="#b91c1c" number="7" dark level={79}/><PlayerSprite x={390 - (state.lastHit ? 12 : 0)} y={135 - (state.lastHit ? 18 : 0)} color="#b91c1c" number="6" dark level={83}/><circle cx={state.lastHit === "SINGLE" ? 445 : state.lastHit === "DOUBLE" ? 385 : state.lastHit === "TRIPLE" ? 215 : state.lastHit === "HOME RUN" ? 300 : 300} cy={state.lastHit === "SINGLE" ? 58 : state.lastHit === "DOUBLE" ? 34 : state.lastHit === "TRIPLE" ? 18 : state.lastHit === "HOME RUN" ? 12 : 112} r="5" fill="#fff" style={{ transition: "cx 700ms ease, cy 700ms ease" }}/>
        </> : game === 'soccer' ? <>
          <rect width="600" height="180" fill="#176b3b"/><path d="M30 12H570V168H30Z M300 12V168 M300 90m-50 0a50 50 0 1 0 100 0a50 50 0 1 0-100 0 M30 45H120V135H30 M570 45H480V135H570" fill="none" stroke="#fff" strokeWidth="2" opacity=".75"/><rect x="220" y="8" width="160" height="35" fill="none" stroke="#fff" strokeWidth="3"/><path d="M230 10V40 M250 10V40 M270 10V40 M290 10V40 M310 10V40 M330 10V40 M350 10V40 M370 10V40" stroke="#fff" opacity=".4"/><PlayerSprite x={300} y={35} color="#dc2626" number="1" dark level={85}/><PlayerSprite x={300 + (Number(state.passAdvantage)||0)*95} y={135 - Math.abs(Number(state.passAdvantage)||0)*22} color="#2563eb" number="9" level={athlete?.level} selected onClick={cycleAthlete}/><PlayerSprite x={210 + (Number(state.passAdvantage)||0)*58} y={112 - Math.abs(Number(state.passAdvantage)||0)*12} color="#2563eb" number="11" level={84}/><PlayerSprite x={385 - (Number(state.passAdvantage)||0)*45} y={105} color="#b91c1c" number="4" dark level={82}/><circle cx={300 + (Number(state.passAdvantage)||0)*260} cy="93" r="8" fill="#fff" stroke="#111827" strokeWidth="2" style={{ transition: "cx 700ms ease, cy 700ms ease" }}/>
        </> : game === 'hockey' ? <>
          <rect width="600" height="180" fill="#d9edf8"/><rect x="10" y="8" width="580" height="164" rx="68" fill="none" stroke="#26709a" strokeWidth="3"/><path d="M300 8V172 M10 90H590 M235 8V172 M365 8V172" stroke="#26709a" strokeWidth="2" opacity=".5"/><rect x="248" y="8" width="104" height="30" fill="none" stroke="#dc2626" strokeWidth="4"/><PlayerSprite x={300} y={45} color="#dc2626" number="G" dark level={87}/><PlayerSprite x={300 + (Number(state.checkAdvantage)||0)*70 + (Number(state.passAdvantage)||0)*32} y={137} color="#1d4ed8" number="17" level={athlete?.level} selected onClick={cycleAthlete}/><PlayerSprite x={220 + (Number(state.passAdvantage)||0)*48} y={110} color="#1d4ed8" number="8" level={85}/><PlayerSprite x={390 - (Number(state.checkAdvantage)||0)*50} y={105} color="#b91c1c" number="4" dark level={84}/><PlayerSprite x={245} y={80} color="#b91c1c" number="6" dark level={81}/><circle cx={300 + (Number(state.checkAdvantage)||0)*170 + (Number(state.passAdvantage)||0)*90} cy="100" r="7" fill="#111827" style={{ transition: "cx 700ms ease, cy 700ms ease" }}/>
        </> : <>
          <rect width="600" height="180" fill="#182b55"/><path d="M0 130 Q150 90 300 130T600 130V180H0Z" fill="#31527c"/>{Array.from({length:14},(_,i)=><circle key={i} cx={25+i*42} cy={32+(i%3)*9} r="3" fill="#f8fafc" opacity=".7"/>)}<PlayerSprite x={210} y={115} color="#2563eb" number="1"/><PlayerSprite x={390} y={115} color="#b91c1c" number="2" dark/><path d="M265 55L300 28L335 55L300 82Z" fill="#facc15" stroke="#fff" strokeWidth="2"/>
        </>}
        <rect x="10" y="10" width="120" height="20" rx="5" fill="rgba(0,0,0,.5)"/><text x="18" y="24" fontSize="10" fontWeight="900" fill="#fff">HOME TEAM</text><rect x="470" y="10" width="120" height="20" rx="5" fill="rgba(0,0,0,.5)"/><text x="482" y="24" fontSize="10" fontWeight="900" fill="#fff">CPU OPPONENT</text>
      </svg>
      {!state.finished && game !== 'trivia' && <div aria-label="Quick game controls" style={{ position: 'absolute', left: 8, right: 8, bottom: 8, zIndex: 5, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 5, padding: 7, borderRadius: 12, background: 'rgba(3,12,20,.88)', backdropFilter: 'blur(6px)' }}>
        {game === 'basketball' && <>
          {DIRECTIONS.map(d => <button key={'drive-'+d.id} type="button" className="btn-secondary" onClick={() => driveBasketball(d.id)} style={{ padding: '7px 10px' }}>DRIVE {d.label}</button>)}
          {DIRECTIONS.map(d => <button key={'contest-'+d.id} type="button" className="btn-secondary" onClick={() => defendBasketball(d.id)} style={{ padding: '6px 8px' }}>CONTEST {d.label}</button>)}
          {DIRECTIONS.map(d => <button key={'shot-'+d.id} type="button" className="btn-primary" onClick={() => shootBasketball('two', d.id)} style={{ padding: '7px 10px' }}>2PT {d.label}</button>)}
          <button type="button" className="btn-primary" onClick={() => shootBasketball('three', 'middle')} style={{ padding: '7px 10px' }}>3PT CENTER</button>
        </>}
        {game === 'baseball' && <>
          {DIRECTIONS.map(d => <button key={'swing-'+d.id} type="button" className="btn-primary" onClick={() => swing(d.id)} style={{ padding: '7px 9px' }}>SWING {d.label}</button>)}
          {DIRECTIONS.map(d => <button key={'field-'+d.id} type="button" className="btn-secondary" onClick={() => baseballField(d.id)} style={{ padding: '6px 8px' }}>FIELD {d.label}</button>)}
          <button type="button" className="btn-secondary" onClick={() => baseballAdvance('aggressive')} style={{ padding: '6px 8px' }}>RUN</button>
        </>}
        {game === 'soccer' && <>
          {DIRECTIONS.map(d => <button key={'pass-'+d.id} type="button" className="btn-secondary" onClick={() => soccerPass(d.id)} style={{ padding: '7px 9px' }}>PASS {d.label}</button>)}
          <button type="button" className="btn-secondary" onClick={() => soccerDefend('middle')} style={{ padding: '7px 9px' }}>TACKLE</button>
          {DIRECTIONS.map(d => <button key={'shoot-'+d.id} type="button" className="btn-primary" onClick={() => penalty(d.id)} style={{ padding: '7px 9px' }}>SHOOT {d.label}</button>)}
        </>}
        {game === 'hockey' && <>
          {DIRECTIONS.map(d => <button key={'pass-'+d.id} type="button" className="btn-secondary" onClick={() => hockeyPass(d.id)} style={{ padding: '7px 9px' }}>PASS {d.label}</button>)}
          <button type="button" className="btn-secondary" onClick={() => hockeyCheck('middle')} style={{ padding: '7px 9px' }}>CHECK</button>
          {DIRECTIONS.map(d => <button key={'wrist-'+d.id} type="button" className="btn-primary" onClick={() => hockey(d.id, 'wrist')} style={{ padding: '7px 9px' }}>WRIST {d.label}</button>)}
          <button type="button" className="btn-primary" onClick={() => hockey('middle', 'slap')} style={{ padding: '7px 9px' }}>SLAP SHOT</button>
        </>}
      </div>}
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

      {false && game === 'basketball' && !state.finished && (
        <div style={{ marginTop: '1.5rem' }}>
          <div role="img" aria-label="Basketball court and hoop" style={{ position: 'relative', height: '132px', maxWidth: '440px', margin: '0 auto 1rem', overflow: 'hidden', borderRadius: '14px', border: '2px solid rgba(255,255,255,.7)', background: 'linear-gradient(135deg, #a95e2e, #d18a4d 48%, #a95e2e)' }}>
            <div style={{ position: 'absolute', inset: '12px', border: '2px solid rgba(255,255,255,.8)', borderRadius: '8px' }} />
            <div style={{ position: 'absolute', left: '50%', top: '50%', width: '92px', height: '92px', border: '2px solid rgba(255,255,255,.8)', borderRadius: '50%', transform: 'translate(-50%, -50%)' }} />
            <div style={{ position: 'absolute', right: '18%', top: '50%', width: '54px', height: '54px', border: '3px solid rgba(255,255,255,.9)', borderRadius: '50%', transform: 'translate(50%, -50%)' }} />
            <div style={{ position: 'absolute', right: '18%', top: '50%', width: '34px', height: '5px', borderRadius: '5px', background: '#f97316', transform: 'translate(50%, -50%)' }} />
            <span aria-hidden="true" style={{ position: 'absolute', left: '50%', top: '50%', fontSize: '2.5rem', transform: 'translate(-50%, -50%)', filter: 'drop-shadow(0 3px 2px rgba(0,0,0,.3))' }}>🏀</span>
          </div>
          <h3 style={{ textAlign: 'center' }}>Beat the defender, then shoot</h3><p style={{textAlign:'center',color:'var(--text-secondary)'}}>Create separation with a dribble move before releasing. Your speed and ball handling are tested against the defender.</p><div style={{display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:8,marginBottom:8}}>{DIRECTIONS.map(d=><button key={d.id} type='button' className='btn-secondary' onClick={()=>driveBasketball(d.id)}>DRIVE {d.label}</button>)}</div><div style={{display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:8,marginBottom:12}}>{DIRECTIONS.map(d=><button key={d.id} type='button' className='btn-secondary' onClick={()=>defendBasketball(d.id)}>CONTEST {d.label}</button>)}</div>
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

      {false && game === 'baseball' && !state.finished && (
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

      {false && game === 'soccer' && !state.finished && (
        <div style={{ marginTop: '1.5rem' }}>
          <div style={{ textAlign: 'center', fontSize: '4rem' }} aria-hidden="true">🥅</div>
          <h3 style={{ textAlign: 'center' }}>Build the attack · then finish</h3><p style={{textAlign:'center',color:'var(--text-secondary)'}}>Move the ball with a pass into space before choosing your penalty finish.</p><div style={{display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:8,marginBottom:8}}>{DIRECTIONS.map(d=><button key={d.id} type='button' className='btn-secondary' onClick={()=>soccerPass(d.id)}>PASS {d.label}</button>)}</div><div style={{display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:8,marginBottom:12}}>{DIRECTIONS.map(d=><button key={d.id} type='button' className='btn-secondary' onClick={()=>soccerDefend(d.id)}>TACKLE {d.label}</button>)}</div>
          <p style={{ color: 'var(--text-secondary)', textAlign: 'center', margin: '.4rem 0 1rem' }}>Five kicks. Read the keeper's early commitment and shoot for the opposite side.</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '.6rem' }}>
            {DIRECTIONS.map(d => <button key={d.id} type="button" className="btn-primary" onClick={() => penalty(d.id)} aria-label={`Shoot ${d.label.toLowerCase()}`} style={{ minHeight: '72px' }}>{d.label}<br />SHOOT</button>)}
          </div>
        </div>
      )}

      {false && game === 'hockey' && !state.finished && (
        <div style={{ marginTop: '1.5rem' }}>
          <div style={{ textAlign: 'center', fontSize: '4rem' }} aria-hidden="true">🏒</div>
          <h3 style={{ textAlign: 'center' }}>Cycle possession · check · shoot</h3><p style={{textAlign:'center',color:'var(--text-secondary)'}}>Move the puck with a pass or win it back with a body check before shooting.</p><div style={{display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:8,marginBottom:12}}>{DIRECTIONS.map(d=><button key={d.id} type='button' className='btn-secondary' onClick={()=>hockeyPass(d.id)}>PASS {d.label}</button>)}</div><div style={{display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:8,marginBottom:12}}>{DIRECTIONS.map(d=><button key={d.id} type='button' className='btn-secondary' onClick={()=>hockeyCheck(d.id)}>CHECK {d.label}</button>)}</div>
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

      <p role="status" aria-live="polite" style={{ margin: '.75rem 0', color: 'var(--text-secondary)', fontSize: '.82rem' }}>{saveStatus}</p>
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
