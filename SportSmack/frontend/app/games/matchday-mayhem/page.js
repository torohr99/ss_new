import Link from 'next/link';
import SportsMiniGame from '../../../components/games/SportsMiniGame';

export const metadata = {
  title: 'Matchday Mayhem | SportSmack',
  description: 'Take five penalties and try to outsmart the goalkeeper.'
};

export default function MatchdayMayhemPage() {
  return (
    <main className="page-container" style={{ maxWidth: '900px' }}>
      <div style={{ marginBottom: '1rem' }}>
        <Link href="/games" style={{ color: 'var(--accent-color)', textDecoration: 'none' }}>← All games</Link>
      </div>
      <header className="feed-header">
        <h1>Matchday Mayhem</h1>
        <p style={{ color: 'var(--text-secondary)' }}>Take five penalties and try to outsmart the goalkeeper.</p>
      </header>
      <SportsMiniGame game="soccer" />
      <p style={{ color: 'var(--text-secondary)', marginTop: '1rem', fontSize: '.9rem' }}>Guest play is available locally. Sign in to sync athlete development and personal bests across devices.</p>
    </main>
  );
}
