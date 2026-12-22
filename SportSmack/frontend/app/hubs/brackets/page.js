'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { useRouter } from 'next/navigation';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
const currentSeason = () => {
  const now = new Date();
  return now.getMonth() >= 9 ? now.getFullYear() + 1 : now.getFullYear();
};
const ROUND_NAMES = ['First Four', 'Round of 64', 'Round of 32', 'Sweet 16', 'Elite Eight', 'Final Four', 'Championship'];
const ROUND_POINTS = [10, 20, 40, 80, 160, 320];

function formatTip(value) {
  if (!value) return 'Date TBD';
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value));
}

export default function BracketChallenge() {
  const router = useRouter();
  const season = useMemo(currentSeason, []);
  const [tournament, setTournament] = useState(null);
  const [leagues, setLeagues] = useState([]);
  const [selectedLeague, setSelectedLeague] = useState(null);
  const [picks, setPicks] = useState({});
  const [championshipScore, setChampionshipScore] = useState('');
  const [leagueName, setLeagueName] = useState('');
  const [joinLeagueId, setJoinLeagueId] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [activeTab, setActiveTab] = useState('bracket');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadLeagues = useCallback(async () => {
    const response = await axios.get(`${API}/api/brackets/leagues?season=${season}`, { withCredentials: true });
    setLeagues(response.data || []);
  }, [season]);

  const loadTournament = useCallback(async () => {
    const response = await axios.get(`${API}/api/brackets/tournament/${season}`, { withCredentials: true });
    setTournament(response.data);
  }, [season]);

  useEffect(() => {
    let alive = true;
    Promise.all([loadTournament(), loadLeagues()])
      .catch(err => {
        if (err.response?.status === 401) router.push('/login');
        else if (alive) setError(err.response?.data?.error || 'Unable to load the bracket challenge right now.');
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [loadLeagues, loadTournament, router]);

  const openLeague = async league => {
    setError('');
    setNotice('');
    try {
      const response = await axios.get(`${API}/api/brackets/leagues/${league.id}`, { withCredentials: true });
      const entry = JSON.parse(response.data.myEntry || '{}');
      setSelectedLeague({ ...response.data, season });
      setPicks(entry.picks || {});
      setChampionshipScore(entry.championshipScore == null ? '' : String(entry.championshipScore));
      setActiveTab('bracket');
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to open this league.');
    }
  };

  const createLeague = async (name, personal = false) => {
    setError('');
    setNotice('');
    try {
      const response = await axios.post(`${API}/api/brackets/leagues`, { name, season }, { withCredentials: true });
      await loadLeagues();
      await openLeague({ id: response.data.id });
      setNotice(personal ? 'Your personal bracket is ready. You can create a separate league to compete with friends.' : `League created. Invite code: ${response.data.inviteCode}`);
      if (personal) setSelectedLeague(current => ({ ...current, inviteCode: response.data.inviteCode }));
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to create league.');
    }
  };

  const joinLeague = async event => {
    event.preventDefault();
    setError('');
    setNotice('');
    try {
      await axios.post(`${API}/api/brackets/leagues/join`, { leagueId: joinLeagueId.trim(), inviteCode: joinCode.trim(), season }, { withCredentials: true });
      setJoinLeagueId('');
      setJoinCode('');
      await loadLeagues();
      setNotice('You joined the bracket league.');
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to join league.');
    }
  };

  const saveBracket = async submit => {
    if (!selectedLeague) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await axios.put(`${API}/api/brackets/leagues/${selectedLeague.id}/entry`, {
        season, picks, submitted: submit,
        championshipScore: championshipScore === '' ? null : Number(championshipScore)
      }, { withCredentials: true });
      await openLeague({ id: selectedLeague.id });
      setNotice(submit ? 'Bracket submitted and locked.' : 'Bracket saved.');
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to save bracket.');
    } finally {
      setSaving(false);
    }
  };

  const gamesByRound = useMemo(() => {
    const groups = new Map();
    for (const game of tournament?.games || []) {
      const key = game.roundName || ROUND_NAMES[game.round] || 'Tournament';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(game);
    }
    return [...groups.entries()];
  }, [tournament]);

  const pickCount = Object.keys(picks).length;
  const firstTip = (tournament?.games || []).map(game => Date.parse(game.date)).filter(Number.isFinite).sort((a, b) => a - b)[0];
  const deadlinePassed = Boolean(firstTip && Date.now() >= firstTip);
  const isLocked = Boolean(selectedLeague?.myEntry && (() => {
    try { return JSON.parse(selectedLeague.myEntry).submitted; } catch { return false; }
  })());

  if (loading) return <main className="page-container"><p>Loading March Madness Bracket Challenge…</p></main>;

  return (
    <main className="page-container" style={{ maxWidth: 1240, paddingBottom: '3rem' }}>
      <header className="feed-header" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 16, alignItems: 'center' }}>
        <div>
          <p style={{ color: 'var(--text-secondary)', margin: 0 }}>SportSmack · College Basketball</p>
          <h1 style={{ margin: '4px 0' }}>🏀 March Madness Bracket Challenge</h1>
          <p style={{ color: 'var(--text-secondary)', margin: 0 }}>{season} NCAA Division I Men’s Basketball Tournament</p>
        </div>
        <button className="btn-secondary" onClick={() => router.push('/fantasy')}>← Fantasy Football</button>
      </header>

      {error && <div role="alert" className="post-card" style={{ border: '1px solid #c44', color: 'var(--text-primary)', padding: 12, marginBottom: 12 }}>{error}</div>}
      {notice && <div role="status" className="post-card" style={{ border: '1px solid #39865a', padding: 12, marginBottom: 12 }}>{notice}</div>}

      <section className="post-card" style={{ padding: 18, marginBottom: 18 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
          <div>
            <h2 style={{ margin: '0 0 6px' }}>{tournament?.officialBracketReleased ? 'Official tournament feed connected' : 'Waiting for the official tournament field'}</h2>
            <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
              {tournament?.games?.length
                ? `${tournament.games.length} tournament games currently available · Feed updated ${formatTip(tournament.lastUpdated)}`
                : 'The bracket becomes available after the NCAA Selection Sunday field is announced and the tournament schedule is published.'}
            </p>
          </div>
          <span className="fantasy-status">{tournament?.games?.length ? 'Feed connected' : 'Pre-tournament'}</span>
        </div>
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 0 }}>
          Tournament matchups and live results are supplied by the ESPN scoreboard feed. Official NCAA selection data is not fabricated or preloaded.
        </p>
      </section>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: 16, marginBottom: 20 }}>
        <section className="post-card" style={{ padding: 18 }}>
          <h2>My Bracket</h2>
          <p style={{ color: 'var(--text-secondary)' }}>Create a private entry, make picks, save progress, and submit before the first tournament tip.</p>
          <button className="btn-primary" onClick={() => createLeague(`My ${season} Bracket`, true)}>Create My Bracket</button>
        </section>
        <section className="post-card" style={{ padding: 18 }}>
          <h2>Create a Friends League</h2>
          <form onSubmit={e => { e.preventDefault(); if (leagueName.trim()) createLeague(leagueName.trim()); }}>
            <input className="search-input" value={leagueName} onChange={e => setLeagueName(e.target.value)} maxLength={48} minLength={3} placeholder="League name" style={{ width: '100%', marginBottom: 10 }} />
            <button className="btn-primary" type="submit" disabled={leagueName.trim().length < 3}>Create League</button>
          </form>
        </section>
        <section className="post-card" style={{ padding: 18 }}>
          <h2>Join a Friends League</h2>
          <form onSubmit={joinLeague}>
            <input className="search-input" value={joinLeagueId} onChange={e => setJoinLeagueId(e.target.value)} placeholder="League ID" style={{ width: '100%', marginBottom: 8 }} />
            <input className="search-input" value={joinCode} onChange={e => setJoinCode(e.target.value)} placeholder="Invite code" style={{ width: '100%', marginBottom: 10 }} />
            <button className="btn-primary" type="submit" disabled={!joinLeagueId.trim() || !joinCode.trim()}>Join League</button>
          </form>
        </section>
      </div>

      <section className="post-card" style={{ padding: 18, marginBottom: 20 }}>
        <h2>My Bracket Leagues</h2>
        {leagues.length === 0 ? <p style={{ color: 'var(--text-secondary)' }}>You have not created or joined a bracket yet.</p> : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 10 }}>
            {leagues.map(league => (
              <button key={league.id} className="btn-secondary" onClick={() => openLeague(league)} style={{ textAlign: 'left', padding: 14 }}>
                <strong>{league.name}</strong><br />
                <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{league.members} entries · {league.owner?.username ? `Owner: ${league.owner.username}` : 'Private league'}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {selectedLeague && (
        <section className="post-card" style={{ padding: 18, marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <div><h2 style={{ margin: 0 }}>{selectedLeague.name}</h2><p style={{ color: 'var(--text-secondary)', margin: '4px 0' }}>Your picks: {pickCount} · Points: {selectedLeague.standings?.find(row => row.isMine)?.score ?? 0}</p></div>
            {selectedLeague.inviteCode && <button className="btn-secondary" onClick={() => navigator.clipboard?.writeText(`SportSmack Bracket League ID: ${selectedLeague.id}\nInvite code: ${selectedLeague.inviteCode}`)}>Copy invite details</button>}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '14px 0' }}>
            <button className={activeTab === 'bracket' ? 'btn-primary' : 'btn-secondary'} onClick={() => setActiveTab('bracket')}>My Picks</button>
            <button className={activeTab === 'standings' ? 'btn-primary' : 'btn-secondary'} onClick={() => setActiveTab('standings')}>League Standings</button>
          </div>
          {activeTab === 'standings' ? (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr><th style={{ textAlign: 'left', padding: 8 }}>Rank</th><th style={{ textAlign: 'left', padding: 8 }}>Player</th><th style={{ textAlign: 'right', padding: 8 }}>Points</th><th style={{ textAlign: 'right', padding: 8 }}>Picks</th><th style={{ textAlign: 'right', padding: 8 }}>Status</th></tr></thead>
                <tbody>{(selectedLeague.standings || []).map((row, index) => <tr key={row.userId}><td style={{ padding: 8 }}>{index + 1}</td><td style={{ padding: 8 }}>{row.username}{row.isMine ? ' (you)' : ''}</td><td style={{ padding: 8, textAlign: 'right' }}>{row.score}</td><td style={{ padding: 8, textAlign: 'right' }}>{row.pickCount}</td><td style={{ padding: 8, textAlign: 'right' }}>{row.submitted ? 'Submitted' : 'In progress'}</td></tr>)}</tbody>
              </table>
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
                <p style={{ color: 'var(--text-secondary)', margin: 0 }}>Pick the winner of each listed matchup. Points double by round: 10 · 20 · 40 · 80 · 160 · 320.</p>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>Championship total tiebreaker <input type="number" min="0" max="300" value={championshipScore} onChange={e => setChampionshipScore(e.target.value)} disabled={isLocked} style={{ width: 88 }} /></label>
              </div>
              {!tournament?.games?.length ? (
                <p style={{ color: 'var(--text-secondary)' }}>Your bracket editor will populate as soon as the official tournament schedule is released by the feed provider.</p>
              ) : gamesByRound.map(([roundName, games]) => (
                <div key={roundName} style={{ marginBottom: 22 }}>
                  <h3 style={{ borderBottom: '1px solid var(--border)', paddingBottom: 8 }}>{roundName} <span style={{ color: 'var(--text-secondary)', fontSize: 13 }}>· {ROUND_POINTS[Math.max(0, games[0]?.round - 1)] || 10} pts per correct pick</span></h3>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: 12 }}>
                    {games.map(game => (
                      <article key={game.id} style={{ border: '1px solid var(--border)', borderRadius: 10, padding: 12 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, color: 'var(--text-secondary)' }}><span>{formatTip(game.date)}</span><span>{game.status}</span></div>
                        {game.competitors.map(team => (
                          <button key={team.id} disabled={isLocked || deadlinePassed || game.completed} onClick={() => setPicks(prev => ({ ...prev, [game.id]: team.id }))} style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 8, textAlign: 'left', marginTop: 8, padding: 9, borderRadius: 8, border: picks[game.id] === team.id ? '2px solid var(--brand-red)' : '1px solid var(--border)', background: picks[game.id] === team.id ? 'rgba(220,0,0,.10)' : 'transparent', color: 'var(--text-primary)', opacity: game.completed ? .75 : 1 }}>
                            {team.logo && <img src={team.logo} alt="" width="24" height="24" style={{ objectFit: 'contain' }} />}
                            <span style={{ flex: 1 }}><strong>{team.seed ? `(${team.seed}) ` : ''}{team.name}</strong>{team.record && <small style={{ display: 'block', color: 'var(--text-secondary)' }}>{team.record}</small>}</span>
                            <strong>{team.score ?? (picks[game.id] === team.id ? '✓' : '')}</strong>
                          </button>
                        ))}
                        <div style={{ marginTop: 10, fontSize: 12, color: 'var(--text-secondary)' }}>
                          {game.venue || 'Venue TBD'}{game.city ? ` · ${game.city}, ${game.stateCode || ''}` : ''}{game.broadcast ? ` · ${game.broadcast}` : ''}
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              ))}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
                <button className="btn-secondary" disabled={saving || isLocked} onClick={() => saveBracket(false)}>{saving ? 'Saving…' : 'Save Progress'}</button>
                <button className="btn-primary" disabled={saving || isLocked || pickCount === 0} onClick={() => { if (window.confirm('Submit and lock this bracket? You cannot change picks after submission.')) saveBracket(true); }}>Submit & Lock Bracket</button>
              </div>
            </>
          )}
        </section>
      )}

      <section className="post-card" style={{ padding: 18 }}>
        <h2>Scoring rules</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 10 }}>
          {ROUND_NAMES.slice(1).map((name, index) => <div key={name} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 10 }}><strong>{name}</strong><div style={{ fontSize: 22, marginTop: 4 }}>{ROUND_POINTS[index]}</div><small style={{ color: 'var(--text-secondary)' }}>per correct pick</small></div>)}
        </div>
        <p style={{ color: 'var(--text-secondary)', fontSize: 13 }}>Ties are broken by closest prediction of the combined score in the national championship game. The championship tiebreaker is saved with each entry.</p>
      </section>
    </main>
  );
}
