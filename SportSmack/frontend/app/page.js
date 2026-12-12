import Link from 'next/link';
import { SITE_CONTACT_EMAIL } from '../lib/siteConfig';

const features = [
  {
    title: 'Follow the games',
    description: 'Keep up with scores, teams, and the sports you care about.'
  },
  {
    title: 'Join the conversation',
    description: 'Connect with other fans, share your perspective, and build your sports community.'
  },
  {
    title: 'Play fantasy',
    description: 'Create leagues, manage your team, and follow the competition throughout the season.'
  }
];

export default function Home() {
  return (
    <div className="page-container" style={{ maxWidth: 1040 }}>
      <section style={{ padding: 'clamp(2rem, 7vw, 5rem) 0', textAlign: 'center' }}>
        <p style={{ color: 'var(--accent-color)', fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase' }}>
          The fan community
        </p>
        <h1 style={{ fontSize: 'clamp(2.5rem, 7vw, 4.5rem)', lineHeight: 1.05, margin: '1rem 0' }}>
          Sports are better <span style={{ color: 'var(--accent-color)' }}>together.</span>
        </h1>
        <p style={{ maxWidth: 680, margin: '0 auto 2rem', color: 'var(--text-secondary)', fontSize: '1.15rem' }}>
          SportSmack brings fans together to follow the action, talk sports, and compete in fantasy leagues.
        </p>
        <div style={{ display: 'flex', gap: '1rem', justifyContent: 'center', flexWrap: 'wrap' }}>
          <Link href="/signup" className="btn btn-primary">Create an account</Link>
          <Link href="/login" className="btn btn-secondary">Log in</Link>
        </div>
      </section>

      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', marginBottom: '3rem' }}>
        {features.map(feature => (
          <article key={feature.title} className="placeholder-post">
            <h2 className="post-title">{feature.title}</h2>
            <p className="post-body">{feature.description}</p>
          </article>
        ))}
      </section>

      <section className="placeholder-post" style={{ marginBottom: '2rem' }}>
        <h2 className="section-title">Explore SportSmack</h2>
        <p className="post-body" style={{ marginBottom: '1rem' }}>
          Read our sports and fantasy guides, then sign in to take part in the community.
        </p>
        <Link href="/insights" style={{ color: 'var(--accent-color)', fontWeight: 700 }}>Visit SportSmack Insights →</Link>
      </section>

      <footer style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap', justifyContent: 'center', padding: '1.5rem 0', borderTop: '1px solid var(--border-color)' }}>
        <Link href="/privacy">Privacy Policy</Link>
        <Link href="/terms">Terms of Service</Link>
        <Link href="/insights">Sports Insights</Link>
        <a href={'mailto:' + SITE_CONTACT_EMAIL}>Contact</a>
      </footer>
    </div>
  );
}
