import Link from 'next/link';
import GridironRushGame from '../../../components/games/GridironRushLiveGame';

export const metadata = {
  title: 'Gridiron Rush | SportSmack',
  description: 'Play Gridiron Rush, an original SportSmack football arcade game.'
};

export default function GridironRushPage() {
  return (
    <main className="page-container" style={{ maxWidth: '1200px' }}>
      <div style={{ marginBottom: '1rem' }}>
        <Link href="/games" style={{ color: 'var(--accent-color)', textDecoration: 'none' }}>← All games</Link>
      </div>
      <header className="feed-header">
        <h1>🏈 Gridiron Rush</h1>
        <p style={{ color: 'var(--text-secondary)' }}>
          Run, pass, and move the ball down a complete, camera-tracked football field.
        </p>
      </header>
      <GridironRushGame />
      <section className="post-card" style={{ padding: '1.25rem', marginTop: '1rem' }}>
        <h2 style={{ marginTop: 0 }}>How to play</h2>
        <ul style={{ paddingLeft: '1.25rem', color: 'var(--text-secondary)', lineHeight: 1.7 }}>
          <li>Choose PASS or RUN, then snap the ball.</li>
          <li>On pass plays, click a receiver or drag toward a target; drag distance controls throw power.</li>
          <li>On runs and after catches, steer the ball carrier with WASD, arrow keys, or the on-screen direction controls.</li>
          <li>The camera follows the live ball carrier; the full field and both end zones remain part of the same world.</li>
        </ul>
      </section>
    </main>
  );
}
