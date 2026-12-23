import Link from 'next/link';
import { GAME_CATALOG } from '../../lib/games/registry';

export const metadata = {
  title: 'Games | SportSmack',
  description: 'Play original sports arcade games on SportSmack.'
};

export default function GamesPage() {
  return (
    <main className="page-container" style={{ maxWidth: '1200px' }}>
      <header className="feed-header">
        <p style={{ color: 'var(--accent-color)', fontWeight: 700, letterSpacing: '.08em' }}>SPORTSMACK ARCADE</p>
        <h1>Games</h1>
        <p style={{ color: 'var(--text-secondary)' }}>
          Compete against computer-controlled opponents, call plays, read defenses, build streaks, and manage a multi-season football franchise.
        </p>
      </header>

      <section aria-label="Available games" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: '1.25rem', marginTop: '1.5rem' }}>
        {GAME_CATALOG.map(game => (
          <article key={game.id} className="post-card" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', minHeight: '270px' }}>
            <div aria-hidden="true" style={{ fontSize: '2.5rem', marginBottom: '.75rem' }}>
              {game.icon}
            </div>
            <p style={{ color: 'var(--text-secondary)', fontSize: '.8rem', margin: 0 }}>{game.category}</p>
            <h2 style={{ margin: '.25rem 0 .5rem' }}>{game.title}</h2>
            <p style={{ color: 'var(--text-secondary)', flex: 1 }}>{game.description}</p>
            {game.status === 'playable' ? (
              <Link href={game.href} className="btn-primary" style={{ display: 'block', textAlign: 'center', textDecoration: 'none', marginTop: '1rem' }}>
                Play now
              </Link>
            ) : (
              <span aria-label="Coming soon" style={{ display: 'block', textAlign: 'center', padding: '.7rem', borderRadius: '8px', background: 'rgba(127,127,127,.12)', color: 'var(--text-secondary)', marginTop: '1rem' }}>
                Coming soon
              </span>
            )}
          </article>
        ))}
      </section>
      <p style={{ color: 'var(--text-secondary)', marginTop: '1.5rem', fontSize: '.9rem' }}>
        Arcade records stay on this device. Football Franchise career progress is currently session-only and resets if you leave or refresh. No online multiplayer or cloud saves are enabled in these arcade modes yet.
      </p>
    </main>
  );
}
