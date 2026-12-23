import Link from 'next/link';
import SportsMiniGame from '../../../components/games/SportsMiniGame';

export const metadata = {
  title: 'Breakaway Blitz | SportSmack',
  description: 'Take on the goalie in a five-shot hockey shootout.'
};

export default function BreakawayBlitzPage() {
  return (
    <main className="page-container" style={{ maxWidth: '900px' }}>
      <div style={{ marginBottom: '1rem' }}>
        <Link href="/games" style={{ color: 'var(--accent-color)', textDecoration: 'none' }}>← All games</Link>
      </div>
      <header className="feed-header">
        <h1>Breakaway Blitz</h1>
        <p style={{ color: 'var(--text-secondary)' }}>Take on the goalie in a five-shot hockey shootout.</p>
      </header>
      <SportsMiniGame game="hockey" />
      <p style={{ color: 'var(--text-secondary)', marginTop: '1rem', fontSize: '.9rem' }}>Guest play is available locally. Sign in to sync athlete development and personal bests across devices.</p>
    </main>
  );
}
