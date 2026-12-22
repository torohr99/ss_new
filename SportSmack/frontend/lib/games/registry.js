export const GAME_CATALOG = [
  {
    id: 'gridiron-rush',
    icon: '🏈',
    title: 'Gridiron Rush',
    category: 'American football',
    description: 'Call run and pass plays, manage your downs, and choose when to kick or drive for a touchdown in an arcade football challenge.',
    instructions: 'Choose a run or pass lane on each snap. Gain 10 yards to earn a new set of downs, attempt a field goal on fourth down for three points, or reach the end zone for a touchdown.',
    thumbnail: null,
    href: '/games/gridiron-rush',
    status: 'playable',
    loginRequired: false,
    persistence: 'local-device',
    persistenceVersion: 2
  },
  {
    id: 'court-kings',
    icon: '🏀',
    title: 'Court Kings',
    category: 'Basketball',
    description: 'Sink jumpers and threes in a ten-shot arcade shooting contest.',
    instructions: 'Watch the moving timing marker. Shoot inside the green window to improve your odds, and build a hot streak.',
    thumbnail: null,
    href: '/games/court-kings',
    status: 'playable',
    loginRequired: false,
    persistence: 'local-device',
    persistenceVersion: 2
  },
  {
    id: 'diamond-duel',
    icon: '⚾',
    title: 'Diamond Duel',
    category: 'Baseball',
    description: 'Read the pitch, string together hits, move runners around the bases, and bring them home.',
    instructions: 'Read the incoming pitch location and choose a batting zone. Singles, doubles, triples, and home runs advance runners and score in different ways. Avoid three outs.',
    thumbnail: null,
    href: '/games/diamond-duel',
    status: 'playable',
    loginRequired: false,
    persistence: 'local-device',
    persistenceVersion: 2
  },
  {
    id: 'matchday-mayhem',
    icon: '⚽',
    title: 'Matchday Mayhem',
    category: 'Soccer',
    description: 'Take five penalties and try to outsmart the goalkeeper.',
    instructions: 'Pick a corner and beat the keeper in a five-shot shootout.',
    thumbnail: null,
    href: '/games/matchday-mayhem',
    status: 'playable',
    loginRequired: false,
    persistence: 'local-device',
    persistenceVersion: 2
  },
  {
    id: 'breakaway-blitz',
    icon: '🏒',
    title: 'Breakaway Blitz',
    category: 'Hockey',
    description: 'Take on the goalie in a five-shot hockey shootout.',
    instructions: 'Read the goalie and choose a target. Wrist shots are more accurate into open lanes; slap shots are powerful enough to beat a goalie covering your lane, but are less precise.',
    thumbnail: null,
    href: '/games/breakaway-blitz',
    status: 'playable',
    loginRequired: false,
    persistence: 'local-device',
    persistenceVersion: 2
  },
  {
    id: 'sports-iq',
    icon: '🧠',
    title: 'Sports IQ',
    category: 'Sports trivia',
    description: 'Test your knowledge across basketball, baseball, soccer, hockey, and football.',
    instructions: 'Answer ten shuffled questions across multiple sports. Each correct answer earns 100 points.',
    thumbnail: null,
    href: '/games/sports-iq',
    status: 'playable',
    loginRequired: false,
    persistence: 'local-device',
    persistenceVersion: 2
  },
  {
    id: 'football-franchise',
    icon: '🏆',
    title: 'Football Franchise',
    category: 'Multi-season football career',
    description: 'Build a dynasty through a 14-week season, playoffs, championship, and continuous offseasons.',
    instructions: 'Advance the regular season, reach the top four, win the playoff bracket, and start another season without reloading.',
    thumbnail: null,
    href: '/games/football-career',
    status: 'playable',
    loginRequired: false,
    persistence: 'session-only',
    persistenceVersion: 1
  }
];

export function getGameById(gameId) {
  return GAME_CATALOG.find(game => game.id === gameId) || null;
}
