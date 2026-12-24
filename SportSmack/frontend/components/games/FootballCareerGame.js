'use client';

import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../app/context/AuthContext';
import { loadCloudGameSave, writeCloudGameSave } from '../../lib/games/cloudGameSaves';
import { createCareer, standingsFor, advanceWeek, playPlayoffRound, setPlayerStarter, startNextSeason, trainPlayerAttribute } from '../../lib/games/footballCareerEngine';

export default function FootballCareerGame() {
  const [fullscreen, setFullscreen] = useState(false);
  const careerRootRef = useRef(null);
  const toggleFullscreen = async () => { if (!careerRootRef.current) return; try { if (document.fullscreenElement) await document.exitFullscreen(); else await careerRootRef.current.requestFullscreen(); } catch { /* Keep regular layout available. */ } };
  useEffect(() => { const update = () => setFullscreen(Boolean(document.fullscreenElement)); document.addEventListener('fullscreenchange', update); return () => document.removeEventListener('fullscreenchange', update); }, []);
  const { user, loading: authLoading } = useAuth();
  const [cloudReady, setCloudReady] = useState(false);
  const [cloudWritable, setCloudWritable] = useState(false);
  const [saveStatus, setSaveStatus] = useState('Local save');
  const [localRecoveryAvailable, setLocalRecoveryAvailable] = useState(false);
  const cloudRevision = useRef(0);
  const cloudWriteQueue = useRef(Promise.resolve());
  const [career, setCareer] = useState(() => { try { const saved = typeof window !== 'undefined' ? window.localStorage.getItem('sportsmack-football-career-v2') : null; const parsed = saved ? JSON.parse(saved) : null; if (parsed?.schemaVersion === 2 && parsed.rosters?.[parsed.userTeamId]?.some(player => player.attributes)) return parsed; } catch { /* recover with a fresh career */ } return createCareer(); });
  const [trainingAttribute, setTrainingAttribute] = useState('');
  const [error, setError] = useState('');
  const [focus, setFocus] = useState('balanced');
  const [gamePlan, setGamePlan] = useState('balanced');
  useEffect(() => { try { window.localStorage.setItem('sportsmack-football-career-v2', JSON.stringify(career)); } catch { setError('Career save unavailable in this browser.'); } }, [career]);
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setCloudWritable(false);
      setCloudReady(true);
      setSaveStatus('Saved on this device · sign in to sync across devices');
      return;
    }
    let active = true;
    (async () => {
      try {
        const cloudSave = await loadCloudGameSave('football-franchise');
        if (!active) return;
        if (cloudSave) {
          if (cloudSave.schemaVersion !== 2 || cloudSave.state?.schemaVersion !== 2) {
            setSaveStatus('Cloud save needs an update · local copy preserved');
            setCloudWritable(false);
            setCloudReady(true);
            return;
          }
          // Preserve a local recovery copy before the cloud snapshot replaces
          // the browser copy. This protects progress created offline on this
          // device if the cloud revision is older than expected.
          let localRecoveryPreserved = false;
          try {
            const localSnapshot = window.localStorage.getItem('sportsmack-football-career-v2');
            if (localSnapshot) {
              const localState = JSON.parse(localSnapshot);
              if (JSON.stringify(localState) !== JSON.stringify(cloudSave.state)) {
                window.localStorage.setItem('sportsmack-football-career-recovery-v2', localSnapshot);
                localRecoveryPreserved = true;
                setLocalRecoveryAvailable(true);
              }
            }
          } catch {
            // A malformed local snapshot must not prevent a valid cloud resume.
          }
          cloudRevision.current = cloudSave.revision;
          setCareer(cloudSave.state);
          setSaveStatus(localRecoveryPreserved
            ? 'Cloud save loaded · previous local copy retained for recovery'
            : 'Cloud save loaded');
          setCloudWritable(true);
        } else {
          const initialSave = await writeCloudGameSave('football-franchise', career, 0);
          if (!active) return;
          cloudRevision.current = initialSave.revision;
          setSaveStatus('Progress synced to your SportSmack account');
          setCloudWritable(true);
        }
        if (active) setCloudReady(true);
      } catch (loadError) {
        if (active) {
          setSaveStatus('Cloud sync unavailable · local progress preserved');
          setCloudWritable(false);
          setCloudReady(true);
        }
      }
    })();
    return () => { active = false; };
  }, [authLoading, user?.id]);

  useEffect(() => {
    if (!user || !cloudReady || !cloudWritable) return undefined;
    const timer = window.setTimeout(() => {
      cloudWriteQueue.current = cloudWriteQueue.current.then(async () => {
        const saved = await writeCloudGameSave('football-franchise', career, cloudRevision.current);
        cloudRevision.current = saved.revision;
        setSaveStatus('All progress saved to your SportSmack account');
      }).catch(error => {
        setSaveStatus(error.conflict
          ? 'Save conflict · another tab/device has newer progress. Reload before continuing.'
          : 'Cloud sync paused · your local progress is still saved');
      });
    }, 900);
    return () => window.clearTimeout(timer);
  }, [career, cloudReady, user?.id]);
  const standings = standingsFor(career);
  const teamName = id => career.teams.find(team => team.id === id)?.name || 'Unknown team';
  const act = action => {
    try { setCareer(current => action(current)); setError(''); }
    catch (err) { setError(err.message); }
  };
  const played = career.schedule.filter(game => game.played).length;
  const canChooseTeam = career.phase === 'regular-season' && played === 0 && career.week === 1;
  const latestCompletedWeek = Math.max(0, ...career.schedule.filter(game => game.played).map(game => game.week));
  const latestResults = career.schedule.filter(game => game.played && game.week === latestCompletedWeek);
  const nextMatch = career.schedule.find(game => game.week === career.week && (game.home === career.userTeamId || game.away === career.userTeamId));
  const opponentId = nextMatch ? (nextMatch.home === career.userTeamId ? nextMatch.away : nextMatch.home) : null;
  const opponentRoster = opponentId ? career.rosters?.[opponentId] || [] : [];
  const userRoster = career.rosters?.[career.userTeamId] || [];
  const startFresh = () => setCareer(createCareer({ seed: Date.now() >>> 0, teamId: career.userTeamId }));
  const restoreLocalRecovery = () => {
    try {
      const raw = window.localStorage.getItem('sportsmack-football-career-recovery-v2');
      const recovered = raw ? JSON.parse(raw) : null;
      if (recovered?.schemaVersion !== 2 || !recovered.rosters?.[recovered.userTeamId]) {
        throw new Error('The saved recovery copy is not a supported franchise save.');
      }
      setCareer(recovered);
      setError('');
      setSaveStatus('Previous local franchise restored · syncing to your account');
    } catch (recoveryError) {
      setError(recoveryError instanceof Error ? recoveryError.message : 'Unable to restore the local recovery copy.');
    }
  };
  const keepCloudSave = () => {
    try {
      window.localStorage.removeItem('sportsmack-football-career-recovery-v2');
      setLocalRecoveryAvailable(false);
      setSaveStatus('Cloud save kept · local recovery copy dismissed');
    } catch {
      setError('Unable to dismiss the local recovery copy.');
    }
  };

  return (
    <section ref={careerRootRef} className="post-card" style={{ padding: 'clamp(1rem, 3vw, 2rem)', ...(fullscreen ? { width:'100vw',height:'100dvh',overflow:'auto',boxSizing:'border-box',borderRadius:0 } : {}) }}>
      <div style={{display:'flex',justifyContent:'flex-end',marginBottom:8}}><button type="button" className="btn-secondary" onClick={toggleFullscreen}>{fullscreen?'Exit fullscreen':'⛶ Franchise fullscreen'}</button></div>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
        <div><p style={{ color: 'var(--text-secondary)', margin: 0 }}>FRANCHISE MODE</p><h2 style={{ margin: '.25rem 0' }}>Season {career.season}</h2><p style={{ color: 'var(--text-secondary)', margin: 0 }}>Your team: {teamName(career.userTeamId)}</p></div>
        <div><strong>{career.phase.replace('-', ' ').toUpperCase()}</strong><p style={{ color: 'var(--text-secondary)', margin: '.3rem 0' }}>{career.phase === 'regular-season' ? `Week ${career.week} · ${played}/56 games played` : career.phase === 'playoffs' ? 'Postseason' : `Champion: ${teamName(career.championId)}`}</p></div>
      </div>
      <p role="status" aria-live="polite" style={{ margin: '0 0 .75rem', color: 'var(--text-secondary)', fontSize: '.85rem' }}>{saveStatus}</p>
      {localRecoveryAvailable && <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.5rem', marginBottom: '.75rem' }}>
        <button type="button" onClick={restoreLocalRecovery} style={{ ...buttonStyle, padding: '.55rem .8rem', minHeight: 40, background: 'var(--accent-color, #2563eb)', color: '#fff' }}>Restore previous local save</button>
        <button type="button" onClick={keepCloudSave} style={{ ...buttonStyle, padding: '.55rem .8rem', minHeight: 40, background: 'transparent', color: 'var(--text-primary)', border: '1px solid var(--border-color, #64748b)' }}>Keep cloud save</button>
      </div>}

      {canChooseTeam && <div style={{ marginTop: '1rem' }}>
        <label htmlFor="franchise-team" style={{ display: 'block', fontWeight: 700, marginBottom: '.4rem' }}>Choose your franchise</label>
        <select id="franchise-team" value={career.userTeamId} onChange={event => {
          try { setCareer(createCareer({ teamId: event.target.value, seed: career.seed })); setError(''); }
          catch (err) { setError(err.message); }
        }} style={{ width: '100%', maxWidth: '420px', padding: '.7rem', borderRadius: '8px' }}>
          {career.teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
        </select>
      </div>}

      <div style={{ margin: '1rem 0', padding: '1rem', borderRadius: '12px', background: 'var(--bg-secondary, rgba(127,127,127,.1))' }}>
        <strong>{career.phase === 'regular-season' ? 'Next week is ready' : career.phase === 'playoffs' ? 'Playoff round ready' : 'Offseason complete'}</strong>
        <p style={{ color: 'var(--text-secondary)', margin: '.35rem 0 0' }}>{career.phase === 'regular-season' ? 'Advance the league one week. All four matchups are simulated and standings update immediately.' : career.phase === 'playoffs' ? 'Advance the semifinal or championship round. Finish the title race to unlock the next season.' : 'Your champion is crowned. Start another season without reloading or leaving the game.'}</p>
      </div>
      {career.phase === 'regular-season' && <div style={{ marginTop: '1rem', padding: '1rem', borderRadius: 14, background: 'linear-gradient(135deg,rgba(20,90,55,.16),rgba(30,80,150,.12))', border: '1px solid var(--border-color,rgba(127,127,127,.2))' }}>
        <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '.75rem', fontWeight: 900, letterSpacing: '.12em' }}>GAME DAY · WEEK {career.week}</p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: '.5rem', alignItems: 'center', textAlign: 'center', margin: '.6rem 0 1rem' }}>
          <div><div style={{ fontSize: '2rem' }}>🛡️</div><strong>{teamName(career.userTeamId)}</strong><small style={{ display: 'block', color: 'var(--text-secondary)' }}>{nextMatch?.home === career.userTeamId ? 'HOME' : 'AWAY'}</small></div>
          <strong style={{ fontSize: '1.1rem' }}>VS</strong>
          <div><div style={{ fontSize: '2rem' }}>🏈</div><strong>{opponentId ? teamName(opponentId) : 'BYE WEEK'}</strong><small style={{ display: 'block', color: 'var(--text-secondary)' }}>COMPUTER OPPONENT</small></div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(135px,1fr))', gap: '.5rem', marginBottom: '1rem' }}>
          {[['YOUR OFFENSE', userRoster.filter(p => ['QB','RB','WR','TE','OL'].includes(p.position))], ['CPU DEFENSE', opponentRoster.filter(p => ['DL','DB'].includes(p.position))]].map(([label, players]) => <div key={label} style={{ padding: '.65rem', borderRadius: 9, background: 'rgba(127,127,127,.1)' }}><strong style={{ fontSize: '.7rem', letterSpacing: '.08em' }}>{label}</strong>{players.map(player => <div key={player.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: '.82rem', marginTop: '.35rem' }}><span>{player.position} · {player.name}</span><b>{player.rating}</b></div>)}</div>)}
        </div>
        <div style={{ display: 'flex', gap: '.75rem', alignItems: 'end', flexWrap: 'wrap' }}>
          <div><label htmlFor="weekly-focus" style={{ display: 'block', fontWeight: 700, marginBottom: '.35rem' }}>Training focus</label><select id="weekly-focus" value={focus} onChange={event => setFocus(event.target.value)} style={{ padding: '.65rem', borderRadius: '8px' }}><option value="balanced">Balanced preparation</option><option value="offense">Offensive development</option><option value="defense">Defensive development</option><option value="development">Develop the whole roster</option></select></div>
          <div><label htmlFor="game-plan" style={{ display: 'block', fontWeight: 700, marginBottom: '.35rem' }}>Offensive / defensive game plan</label><select id="game-plan" value={gamePlan} onChange={event => setGamePlan(event.target.value)} style={{ padding: '.65rem', borderRadius: '8px' }}><option value="balanced">Balanced · adapt to the game</option><option value="aerial">Air raid · boost passing offense</option><option value="ground">Ground game · control possession</option><option value="defensive">Defensive wall · limit CPU scoring</option></select></div>
          <button className="btn-primary" type="button" onClick={() => act(current => advanceWeek(current, focus, gamePlan))}>Kick off week {career.week}</button>
        </div>
      </div>}
      {career.phase === 'playoffs' && <button className="btn-primary" type="button" onClick={() => act(playPlayoffRound)}>Simulate {career.playoffs[career.playoffs.length - 1].round}</button>}
      {career.phase === 'offseason' && <button className="btn-primary" type="button" onClick={() => act(startNextSeason)}>Start season {career.season + 1}</button>}
      {error && <p role="alert" style={{ color: 'var(--danger-color, #dc2626)' }}>{error}</p>}

      {latestResults.length > 0 && <><h3 style={{ marginTop: '1.5rem' }}>Week {latestCompletedWeek} results</h3><div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '.5rem' }}>{latestResults.map(game => <div key={game.id} style={{ padding: '.75rem', border: '1px solid var(--border-color, rgba(127,127,127,.2))', borderRadius: '8px' }}><strong>{teamName(game.home)} {game.homeScore} – {game.awayScore} {teamName(game.away)}</strong>{(game.home === career.userTeamId || game.away === career.userTeamId) && <p style={{ color: 'var(--text-secondary)', margin: '.25rem 0 0', fontSize: '.85rem' }}>Your franchise</p>}</div>)}</div></>}

      <h3 style={{ marginTop: '1.5rem' }}>Your roster</h3>
      <p style={{ color: 'var(--text-secondary)' }}>Weekly focus improves the selected unit by one rating point (up to 99). Your game plan changes your team's scoring approach: air raid adds offensive upside, ground game adds a smaller boost, and defensive wall suppresses the CPU score. Development also boosts offseason progression.</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '.5rem' }}>{userRoster.map(player => <div key={player.id} style={{ padding: '.75rem', border: '1px solid var(--border-color, rgba(127,127,127,.2))', borderRadius: '8px', background: player.starter ? 'rgba(34,197,94,.07)' : 'rgba(127,127,127,.05)' }}><div style={{display:'flex',justifyContent:'space-between',gap:8,alignItems:'center'}}><strong>{player.position} · {player.name}</strong><span style={{fontSize:'.7rem',fontWeight:900,color:player.starter?'#16a34a':'var(--text-secondary)'}}>{player.starter?'STARTER':'BENCH'}</span></div><div style={{ fontSize: '1.35rem', fontWeight: 800 }}>{player.rating} OVR · LVL {player.level}</div><small style={{ color: 'var(--text-secondary)' }}>{player.xp || 0}/100 XP · {player.skillPoints || 0} skill points · {player.development} training sessions</small><div style={{display:'flex',gap:6,flexWrap:'wrap',marginTop:8}}><select aria-label={'Train attribute for '+player.name} value={trainingAttribute} onChange={event=>setTrainingAttribute(event.target.value)} style={{padding:6,borderRadius:7,flex:'1 1 120px'}}><option value=''>Attribute</option>{Object.keys(player.attributes || {}).map(attribute=><option key={attribute} value={attribute}>{attribute}</option>)}</select><button type='button' className='btn-secondary' disabled={!trainingAttribute || !(player.skillPoints>0)} onClick={()=>act(current=>trainPlayerAttribute(current,player.id,trainingAttribute))}>Train +2</button><button type='button' className='btn-secondary' onClick={()=>act(current=>setPlayerStarter(current,player.id,!player.starter))}>{player.starter?'Bench':'Start'}</button></div><small style={{display:'block',marginTop:6,color:'var(--text-secondary)'}}>{Object.entries(player.attributes || {}).map(([attribute,value])=>attribute.toUpperCase()+' '+value).join(' · ')}</small></div>)}</div>
      <h3 style={{ marginTop: '1.5rem' }}>League standings</h3>
      <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}><thead><tr><th style={{ padding: '.5rem' }}>#</th><th>Team</th><th>W</th><th>L</th><th>PF</th><th>PA</th></tr></thead><tbody>{standings.map((team, index) => <tr key={team.id} style={{ borderTop: '1px solid var(--border-color, rgba(127,127,127,.2))', fontWeight: team.id === career.userTeamId ? 800 : 400 }}><td style={{ padding: '.55rem' }}>{index + 1}</td><td>{team.name}{team.id === career.userTeamId ? ' ★' : ''}</td><td>{team.wins}</td><td>{team.losses}</td><td>{team.pointsFor}</td><td>{team.pointsAgainst}</td></tr>)}</tbody></table></div>
      {career.phase === 'playoffs' && <><h3>Playoff bracket</h3>{career.playoffs.map(round => <div key={round.round} style={{ marginBottom: '.75rem' }}><strong>{round.round.toUpperCase()}</strong>{round.games.map(game => <p key={game.id} style={{ color: 'var(--text-secondary)', margin: '.35rem 0' }}>{teamName(game.home)} {game.played ? game.homeScore : '—'} · {game.played ? game.awayScore : '—'} {teamName(game.away)} {game.winner ? ` · Winner: ${teamName(game.winner)}` : ''}</p>)}</div>)}</>}
      <h3 style={{ marginTop: '1.5rem' }}>Career history</h3>
      {career.careerHistory.length === 0 ? <p style={{ color: 'var(--text-secondary)' }}>Your first championship is waiting.</p> : <ol>{career.careerHistory.map(item => <li key={item.season}>Season {item.season}: {teamName(item.championId)} won · your team finished #{item.userFinish}</li>)}</ol>}
      <p style={{ color: 'var(--text-secondary)', fontSize: '.85rem', marginTop: '1rem' }}>Career progress, player development, and depth-chart decisions are saved locally in this browser. Clearing browser storage or switching devices will reset this local career.</p>
      <button type="button" className="btn-secondary" style={{ marginTop: '.5rem' }} onClick={startFresh}>Start a new career</button>
    </section>
  );
}
