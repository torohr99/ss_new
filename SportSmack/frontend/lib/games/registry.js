export const GAME_CATALOG = [
  {
    id: 'gridiron-rush',
    title: 'Gridiron Rush',
    category: 'American football',
    description: 'Choose a running lane, manage your downs, and drive for a touchdown in a quick retro-inspired football challenge.',
    instructions: 'Choose a running lane on each snap. Gain 10 yards to earn a new set of downs and reach the end zone to score. Four unsuccessful downs turn the ball over.',
    thumbnail: null,
    href: '/games/gridiron-rush',
    status: 'playable',
    loginRequired: false,
    persistence: 'none',
    persistenceVersion: 1
  },
  {
    id: 'court-kings',
    title: 'Court Kings',
    category: 'Basketball',
    description: 'A future arcade basketball challenge focused on timing, shot selection, and hot streaks.',
    instructions: 'Coming soon.',
    thumbnail: null,
    href: null,
    status: 'coming-soon',
    loginRequired: false,
    persistence: 'none',
    persistenceVersion: 1
  },
  {
    id: 'diamond-duel',
    title: 'Diamond Duel',
    category: 'Baseball',
    description: 'A future batting and pitching skill challenge.',
    instructions: 'Coming soon.',
    thumbnail: null,
    href: null,
    status: 'coming-soon',
    loginRequired: false,
    persistence: 'none',
    persistenceVersion: 1
  },
  {
    id: 'matchday-mayhem',
    title: 'Matchday Mayhem',
    category: 'Soccer',
    description: 'A future quick-play soccer skill challenge.',
    instructions: 'Coming soon.',
    thumbnail: null,
    href: null,
    status: 'coming-soon',
    loginRequired: false,
    persistence: 'none',
    persistenceVersion: 1
  }
];

export function getGameById(gameId) {
  return GAME_CATALOG.find(game => game.id === gameId) || null;
}
