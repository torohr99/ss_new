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
          Quick sports challenges and original games, built right into SportSmack.
        </p>
      </header>

      <section aria-label="Available games" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: '1.25rem', marginTop: '1.5rem' }}>
        {GAME_CATALOG.map(game => (
          <article key={game.id} className="post-card" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', minHeight: '270px' }}>
            <div aria-hidden="true" style={{ fontSize: '2.5rem', marginBottom: '.75rem' }}>
              {game.id === 'gridiron-rush' ? '🏈' : game.id === 'court-kings' ? '🏀' : game.id === 'diamond-duel' ? '⚾' : '⚽'}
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
        More games will be added to the library over time. Short arcade sessions currently run locally in your browser and do not require an account.
      </p>
    </main>
  );
}
