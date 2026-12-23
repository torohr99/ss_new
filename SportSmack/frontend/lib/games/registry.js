export const GAME_CATALOG = [
  {
    id: 'gridiron-rush',
    icon: '🏈',
    title: 'Gridiron Rush',
    category: 'American football',
    description: 'Control a full offensive unit against computer defenders, read coverage, target receivers, run lanes, and manage drives.',
    instructions: 'You control the offense; the computer controls the defense. Read its coverage, select a receiver or running lane, earn first downs, and score before the drive ends.',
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
    description: 'Play a timed shooting contest against a computer rival, read the shot clock rhythm, and chase hot streaks on Rookie, Pro, or All-Star.',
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
    description: 'Face a computer pitcher, read changing pitch locations, work the count, advance runners, and drive in runs.',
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
    description: 'Take a pressure-packed penalty shootout against an adaptive computer goalkeeper and pick your spot.',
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
    description: 'Attack a computer goalie with quick wrist shots or heavy slap shots in a five-round shootout.',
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
    description: 'Battle a computer sports fan across a rotating bank of 30 questions, with three difficulty levels and ten-question rounds.',
    instructions: 'Answer ten shuffled questions selected from a 30-question multi-sport bank. Each correct answer earns 100 points while the CPU rival scores too.',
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
