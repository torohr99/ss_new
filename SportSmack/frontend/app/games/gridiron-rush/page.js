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
          Build your team week by week. Snap, sling passes, juke defenders, and dive for the goal line.
        </p>
      </header>
      <GridironRushGame />
      <section className="post-card" style={{ padding: '1.25rem', marginTop: '1rem' }}>
        <h2 style={{ marginTop: 0 }}>How to play</h2>
        <ul style={{ paddingLeft: '1.25rem', color: 'var(--text-secondary)', lineHeight: 1.7 }}>
          <li>Tap the field or press Space to snap the ball. Choose PASS or RUN before the snap.</li>
          <li>After the snap, drag anywhere on the field and release to sling the ball toward a receiver. A longer drag adds power.</li>
          <li>While running, swipe up or down to juke and swipe forward to dive. Left/right arrows juke; Up dives.</li>
          <li>Spend coaching credits to train quarterback arm, receivers, speed, offensive line, and defense. Your season record and upgrades are saved.</li>
        </ul>
      </section>
    </main>
  );
}
