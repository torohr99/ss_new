export const metadata = {
  title: 'Sports Insights | SportSmack',
  description: 'Practical sports and fantasy guides for informed fans.',
  openGraph: {
    title: 'Sports Insights | SportSmack',
    description: 'Practical sports and fantasy guides for informed fans.'
  }
};

const articles = [
  {
    title: 'A better way to evaluate a fantasy football matchup',
    category: 'Fantasy football',
    intro: 'A weekly matchup is more than a comparison of projected point totals. Projections are useful starting points, but a sound decision also accounts for opportunity, uncertainty, and the range of outcomes.',
    sections: [
      ['Start with opportunity', 'For each player, ask how many chances the offense is likely to create. Running back touches, routes, targets, and red-zone opportunities are often more informative than a single recent box score. A player who received steady work over several weeks may have a more dependable role than someone whose production came from one unusually long play.'],
      ['Separate floor from ceiling', 'A stable role can create a useful weekly floor, while explosive ability or a favorable matchup can create a higher ceiling. Your decision should reflect your situation: a team projected to win may prefer lower-variance options, while an underdog may need a player with a wider range of outcomes.'],
      ['Use matchup data as context', 'Defensive rankings and points allowed can help identify tendencies, but they are not guarantees. Consider opponent scheme, offensive line health, likely game script, and whether the defense has faced comparable opponents. Avoid treating one ranking as a complete answer.'],
      ['Account for uncertainty', 'Injury designations, late-week practice reports, weather, and role changes can materially alter a projection. Recheck reliable updates before kickoff and have a contingency plan for players with uncertain availability. Do not confuse a speculative report with confirmed news.'],
      ['Make a decision you can explain', 'Write down the two or three factors that matter most to your choice. This helps prevent recency bias and makes it easier to learn from the result. A well-reasoned decision can still lose in a game with inherent randomness.']
    ]
  },
  {
    title: 'How to read a box score without overreacting',
    category: 'Sports analysis',
    intro: 'A box score is a useful summary of what happened, but it does not tell the whole story. Reading it carefully means distinguishing repeatable performance from context and chance.',
    sections: [
      ['Begin with the game situation', 'Score, pace, possession, and opponent strength shape the statistics players accumulate. A team trailing by several scores may throw far more often than it normally would. A large lead can produce extra rushing attempts and fewer late-game passing opportunities.'],
      ['Look beyond totals', 'Efficiency measures such as yards per attempt, shooting percentage, turnovers, or conversion rate can add context to raw totals. They also have limitations: small samples swing widely, and one unusual event can distort a single-game rate.'],
      ['Check the distribution', 'Ask whether production was consistent or concentrated in one moment. A receiver with many targets but modest yardage had a different type of game from a receiver who scored on one long catch. Both can matter, but the repeatability may differ.'],
      ['Compare role with result', 'A player’s opportunities can be more stable than the final result. Minutes, snaps, touches, routes, shots, and assignments help explain whether a performance reflects a changed role or ordinary variation.'],
      ['Use multiple games for trends', 'One game is a story; a series of games can suggest a trend. Even then, account for schedule strength, injuries, coaching changes, and sample size before drawing conclusions.']
    ]
  },
  {
    title: 'A practical checklist for building a balanced fantasy roster',
    category: 'Fantasy strategy',
    intro: 'Roster construction is a series of trade-offs. The goal is not to collect the most recognizable names; it is to build a lineup with enough dependable opportunity and enough upside to compete.',
    sections: [
      ['Understand your league settings', 'Scoring rules, roster slots, bench size, waiver rules, and trade deadlines change player value. A reception-heavy format rewards different profiles than a format that emphasizes touchdowns or rushing production. Always evaluate players in the context of your league.'],
      ['Value reliable playing time', 'A player with a secure role often provides a useful foundation. Before chasing a recent breakout, ask whether the underlying opportunity has changed and whether that change is likely to persist.'],
      ['Keep flexibility on the bench', 'Bench spots are resources. Favor players who could gain meaningful roles, provide coverage for uncertain starters, or have a clear path to increased opportunity. Avoid holding players solely because of draft cost or reputation.'],
      ['Plan for bye weeks and injuries', 'A roster should have a realistic path to filling every starting position. Monitor the schedule and avoid leaving yourself with several players unavailable in the same week when practical.'],
      ['Review, but do not churn, your roster', 'Check news and waiver options regularly, but do not make moves simply to feel active. Consider the opportunity cost of dropping a player, the replacement options, and whether the move solves a real weakness.']
    ]
  }
];

export default function InsightsPage() {
  return (
    <main className="page-container" style={{ maxWidth: 960 }}>
      <header style={{ marginBottom: '2.5rem' }}>
        <p style={{ color: 'var(--accent-color)', fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase' }}>SportSmack editorial</p>
        <h1 className="page-title" style={{ margin: '0.5rem 0 1rem' }}>Sports Insights</h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: '1.1rem' }}>
          Practical guides to help fans think more clearly about the games, players, and fantasy decisions they follow.
        </p>
      </header>

      <p style={{ padding: '1rem', border: '1px solid var(--border-color)', borderRadius: 8, marginBottom: '2rem', color: 'var(--text-secondary)' }}>
        These educational guides are general information, not live news, injury updates, betting advice, or guaranteed predictions. Check current official sources for time-sensitive information.
      </p>

      {articles.map((article, index) => (
        <article key={article.title} id={`guide-${index + 1}`} className="placeholder-post" style={{ marginBottom: '2rem' }}>
          <p style={{ color: 'var(--accent-color)', fontWeight: 700, fontSize: '0.85rem' }}>{article.category}</p>
          <h2 style={{ fontSize: '1.6rem', margin: '0.4rem 0 1rem' }}>{article.title}</h2>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '1.25rem' }}>{article.intro}</p>
          {article.sections.map(([heading, body]) => (
            <section key={heading} style={{ marginTop: '1.25rem' }}>
              <h3 style={{ fontSize: '1.1rem', marginBottom: '0.4rem' }}>{heading}</h3>
              <p style={{ lineHeight: 1.75 }}>{body}</p>
            </section>
          ))}
        </article>
      ))}

      <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
        Editorial content is reviewed and updated as SportSmack develops its publishing process. Advertising is not currently enabled on this page.
      </p>
    </main>
  );
}
