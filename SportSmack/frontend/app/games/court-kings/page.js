import Link from 'next/link';
import SportsMiniGame from '../../../components/games/SportsMiniGame';

export const metadata = {
  title: 'Court Kings | SportSmack',
  description: 'Sink jumpers and threes in a ten-shot arcade shooting contest.'
};

export default function CourtKingsPage() {
  return (
    <main className="page-container" style={{ maxWidth: '900px' }}>
      <div style={{ marginBottom: '1rem' }}>
        <Link href="/games" style={{ color: 'var(--accent-color)', textDecoration: 'none' }}>← All games</Link>
      </div>
      <header className="feed-header">
        <h1>Court Kings</h1>
        <p style={{ color: 'var(--text-secondary)' }}>Sink jumpers and threes in a ten-shot arcade shooting contest.</p>
      </header>
      <SportsMiniGame game="basketball" />
      <p style={{ color: 'var(--text-secondary)', marginTop: '1rem', fontSize: '.9rem' }}>Guest play is available locally. Sign in to sync athlete development and personal bests across devices.</p>
    </main>
  );
}
