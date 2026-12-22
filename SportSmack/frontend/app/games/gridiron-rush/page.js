import Link from 'next/link';
import GridironRushGame from '../../../components/games/GridironRushGame';

export const metadata = {
  title: 'Gridiron Rush | SportSmack',
  description: 'Play Gridiron Rush, an original SportSmack football arcade game.'
};

export default function GridironRushPage() {
  return (
    <main className="page-container" style={{ maxWidth: '900px' }}>
      <div style={{ marginBottom: '1rem' }}>
        <Link href="/games" style={{ color: 'var(--accent-color)', textDecoration: 'none' }}>← All games</Link>
      </div>
      <header className="feed-header">
        <h1>🏈 Gridiron Rush</h1>
        <p style={{ color: 'var(--text-secondary)' }}>
          Find the running lane, move the chains, and punch it into the end zone.
        </p>
      </header>
      <GridironRushGame />
      <section className="post-card" style={{ padding: '1.25rem', marginTop: '1rem' }}>
        <h2 style={{ marginTop: 0 }}>How to play</h2>
        <ul style={{ paddingLeft: '1.25rem', color: 'var(--text-secondary)', lineHeight: 1.7 }}>
          <li>Choose left, middle, or right to run the ball.</li>
          <li>Gain the yards needed for a first down before you use all four downs.</li>
          <li>Reach the goal line for a touchdown worth seven points, or attempt a field goal on fourth down for three.</li>
          <li>This is a quick-play session; progress is not currently saved.</li>
        </ul>
      </section>
    </main>
  );
}
