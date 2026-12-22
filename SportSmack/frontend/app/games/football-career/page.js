import Link from 'next/link';
import FootballCareerGame from '../../../components/games/FootballCareerGame';

export const metadata = { title: 'Football Franchise | SportSmack', description: 'Build a football franchise across multiple seasons.' };

export default function FootballCareerPage() {
  return <main className="page-container" style={{ maxWidth: '1000px' }}><div style={{ marginBottom: '1rem' }}><Link href="/games" style={{ color: 'var(--accent-color)', textDecoration: 'none' }}>← All games</Link></div><header className="feed-header"><h1>🏈 Football Franchise</h1><p style={{ color: 'var(--text-secondary)' }}>Build a dynasty through regular seasons, playoffs, championships, and back-to-back seasons.</p></header><FootballCareerGame /><section className="post-card" style={{ padding: '1.25rem', marginTop: '1rem' }}><h2 style={{ marginTop: 0 }}>How to play</h2><ul style={{ color: 'var(--text-secondary)', lineHeight: 1.7 }}><li>Advance each of the 14 regular-season weeks.</li><li>Finish in the top four to enter the playoff bracket.</li><li>Complete the semifinals and championship.</li><li>Start the next season immediately from the offseason screen.</li></ul></section></main>;
}
