'use client';

import { useState } from 'react';
import { createCareer, standingsFor, advanceWeek, playPlayoffRound, startNextSeason } from '../../lib/games/footballCareerEngine';

export default function FootballCareerGame() {
  const [career, setCareer] = useState(() => createCareer());
  const [error, setError] = useState('');
  const standings = standingsFor(career);
  const teamName = id => career.teams.find(team => team.id === id)?.name || 'Unknown team';
  const act = action => {
    try { setCareer(current => action(current)); setError(''); }
    catch (err) { setError(err.message); }
  };
  const played = career.schedule.filter(game => game.played).length;
  const userRank = standings.findIndex(team => team.id === career.userTeamId) + 1;
  return (
    <section className="post-card" style={{ padding: 'clamp(1rem, 3vw, 2rem)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
        <div><p style={{ color: 'var(--text-secondary)', margin: 0 }}>FRANCHISE MODE</p><h2 style={{ margin: '.25rem 0' }}>Season {career.season}</h2><p style={{ color: 'var(--text-secondary)', margin: 0 }}>Your team: {teamName(career.userTeamId)}</p></div>
        <div><strong>{career.phase.replace('-', ' ').toUpperCase()}</strong><p style={{ color: 'var(--text-secondary)', margin: '.3rem 0' }}>{career.phase === 'regular-season' ? `Week ${career.week} · ${played}/56 games played` : career.phase === 'playoffs' ? 'Postseason' : `Champion: ${teamName(career.championId)}`}</p></div>
      </div>
      <div style={{ margin: '1rem 0', padding: '1rem', borderRadius: '12px', background: 'var(--bg-secondary, rgba(127,127,127,.1))' }}>
        <strong>{career.phase === 'regular-season' ? 'Next week is ready' : career.phase === 'playoffs' ? 'Playoff round ready' : 'Offseason complete'}</strong>
        <p style={{ color: 'var(--text-secondary)', margin: '.35rem 0 0' }}>{career.phase === 'regular-season' ? 'Advance the league one week. All games are simulated and standings update immediately.' : career.phase === 'playoffs' ? 'Advance the semifinal or championship round. Finish the title race to unlock the next season.' : 'Your champion is crowned. Start another season without reloading or leaving the game.'}</p>
      </div>
      {career.phase === 'regular-season' && <button className="btn-primary" type="button" onClick={() => act(advanceWeek)}>Advance to week {career.week}</button>}
      {career.phase === 'playoffs' && <button className="btn-primary" type="button" onClick={() => act(playPlayoffRound)}>Play {career.playoffs[career.playoffs.length - 1].round}</button>}
      {career.phase === 'offseason' && <button className="btn-primary" type="button" onClick={() => act(startNextSeason)}>Start season {career.season + 1}</button>}
      {error && <p role="alert" style={{ color: 'var(--danger-color, #dc2626)' }}>{error}</p>}
      <h3 style={{ marginTop: '1.5rem' }}>League standings</h3>
      <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}><thead><tr><th style={{ padding: '.5rem' }}>#</th><th>Team</th><th>W</th><th>L</th><th>PF</th><th>PA</th></tr></thead><tbody>{standings.map((team, index) => <tr key={team.id} style={{ borderTop: '1px solid var(--border-color, rgba(127,127,127,.2))', fontWeight: team.id === career.userTeamId ? 800 : 400 }}><td style={{ padding: '.55rem' }}>{index + 1}</td><td>{team.name}{team.id === career.userTeamId ? ' ★' : ''}</td><td>{team.wins}</td><td>{team.losses}</td><td>{team.pointsFor}</td><td>{team.pointsAgainst}</td></tr>)}</tbody></table></div>
      {career.phase === 'playoffs' && <><h3>Playoff bracket</h3>{career.playoffs.map(round => <div key={round.round} style={{ marginBottom: '.75rem' }}><strong>{round.round.toUpperCase()}</strong>{round.games.map(game => <p key={game.id} style={{ color: 'var(--text-secondary)', margin: '.35rem 0' }}>{teamName(game.home)} {game.played ? game.homeScore : '—'} · {game.played ? game.awayScore : '—'} {teamName(game.away)} {game.winner ? ` · Winner: ${teamName(game.winner)}` : ''}</p>)}</div>)}</>}
      <h3 style={{ marginTop: '1.5rem' }}>Career history</h3>
      {career.careerHistory.length === 0 ? <p style={{ color: 'var(--text-secondary)' }}>Your first championship is waiting.</p> : <ol>{career.careerHistory.map(item => <li key={item.season}>Season {item.season}: {teamName(item.championId)} won · your team finished #{item.userFinish}</li>)}</ol>}
      <p style={{ color: 'var(--text-secondary)', fontSize: '.85rem', marginTop: '1rem' }}>This is an in-memory career prototype: seasons continue without reloading, but progress is not saved after leaving or refreshing the page.</p>
      <button type="button" className="btn-secondary" style={{ marginTop: '.5rem' }} onClick={() => setCareer(createCareer({ seed: Date.now() >>> 0 }))}>Start a new career</button>
    </section>
  );
}
