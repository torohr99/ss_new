import Link from 'next/link';
import SportsMiniGame from '../../../components/games/SportsMiniGame';

export const metadata = {
  title: 'Sports IQ | SportSmack',
  description: 'Test your knowledge across the world of sports.'
};

export default function SportsIQPage() {
  return (
    <main className="page-container" style={{ maxWidth: '900px' }}>
      <div style={{ marginBottom: '1rem' }}>
        <Link href="/games" style={{ color: 'var(--accent-color)', textDecoration: 'none' }}>← All games</Link>
      </div>
      <header className="feed-header">
        <h1>Sports IQ</h1>
        <p style={{ color: 'var(--text-secondary)' }}>Test your knowledge across the world of sports.</p>
      </header>
      <SportsMiniGame game="trivia" />
      <p style={{ color: 'var(--text-secondary)', marginTop: '1rem', fontSize: '.9rem' }}>Guest play is available locally. Sign in to sync athlete development and personal bests across devices.</p>
    </main>
  );
}
