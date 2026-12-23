import Link from 'next/link';
import SportsMiniGame from '../../../components/games/SportsMiniGame';

export const metadata = {
  title: 'Diamond Duel | SportSmack',
  description: 'Read the pitch, find the barrel, and drive in runs.'
};

export default function DiamondDuelPage() {
  return (
    <main className="page-container" style={{ maxWidth: '900px' }}>
      <div style={{ marginBottom: '1rem' }}>
        <Link href="/games" style={{ color: 'var(--accent-color)', textDecoration: 'none' }}>← All games</Link>
      </div>
      <header className="feed-header">
        <h1>Diamond Duel</h1>
        <p style={{ color: 'var(--text-secondary)' }}>Read the pitch, find the barrel, and drive in runs.</p>
      </header>
      <SportsMiniGame game="baseball" />
      <p style={{ color: 'var(--text-secondary)', marginTop: '1rem', fontSize: '.9rem' }}>Guest play is available locally. Sign in to sync athlete development and personal bests across devices.</p>
    </main>
  );
}
