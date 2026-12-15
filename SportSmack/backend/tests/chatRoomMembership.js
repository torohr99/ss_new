const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');

function loadChatHandler(prismaOverrides = {}, sportsApiOverrides = {}) {
  const handlerPath = path.resolve(
    __dirname,
    '../sockets/chatHandler.js'
  );

  const prisma = {
    ...prismaOverrides,
    gameMessage: {
      findMany: async () => [],
      ...(prismaOverrides.gameMessage || {})
    },
    userTeam: {
      findMany: async () => [],
      ...(prismaOverrides.userTeam || {})
    },
    gameChatDiscipline: {
      findUnique: async () => null,
      ...(prismaOverrides.gameChatDiscipline || {})
    }
  };

  const sportsApi = {
    LEAGUE_MAP: {
      testleague: {
        sport: 'test-sport',
        league: 'test-league'
      }
    },
    getGameSummary: async () => ({
      header: {
        season: {
          year: new Date().getFullYear()
        },
        competitions: [
          {
            date: new Date().toISOString(),
            status: {
              type: {
                state: 'pre'
              }
            },
            competitors: [
              {
                id: 'home-1',
                homeAway: 'home',
                winner: false,
                team: {
                  id: 'home-1',
                  displayName: 'Home Team',
                  name: 'Home'
                }
              },
              {
                id: 'away-1',
                homeAway: 'away',
                winner: false,
                team: {
                  id: 'away-1',
                  displayName: 'Away Team',
                  name: 'Away'
                }
              }
            ]
          }
        ]
      }
    }),
    ...sportsApiOverrides
  };

  const mocks = {
    '../services/sportsApi': sportsApi,
    '../services/gameAI': {
      getPregameAnalysis: async () => null
    },
    '../services/liveGameEngine': {},
    '../lib/prisma': prisma,
    '../services/cache': {
      getOrSetJson: async (key, ttl, loader) => loader()
    }
  };

  delete require.cache[handlerPath];
  const originalLoad = Module._load;

  Module._load = function(request, parent, isMain) {
    if (
      parent &&
      parent.filename === handlerPath &&
      Object.prototype.hasOwnProperty.call(mocks, request)
    ) {
      return mocks[request];
    }

    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    return {
      setupChatSockets: require(handlerPath),
      prisma
    };
  } finally {
    Module._load = originalLoad;
  }
}

function createConnectedSocket() {
  const handlers = new Map();
  const joinedRooms = [];

  return {
    user: {
      id: 7,
      username: 'socket-test'
    },
    handlers,
    joinedRooms,
    on(event, handler) {
      handlers.set(event, handler);
    },
    join(room) {
      joinedRooms.push(room);
    }
  };
}

function createIo() {
  const connectionHandlers = [];
  const emitted = [];

  return {
    emitted,
    use() {},
    on(event, handler) {
      if (event === 'connection') {
        connectionHandlers.push(handler);
      }
    },
    to(room) {
      return {
        emit(event, payload) {
          emitted.push({ room, event, payload });
        }
      };
    },
    connect(socket) {
      for (const handler of connectionHandlers) {
        handler(socket);
      }
    }
  };
}

test('unsupported league does not add the socket to a game room', async () => {
  const { setupChatSockets } = loadChatHandler();
  const io = createIo();
  const socket = createConnectedSocket();
  setupChatSockets(io);
  io.connect(socket);

  const response = await new Promise(resolve => {
    socket.handlers.get('join_game')(
      {
        league: 'not-a-supported-league',
        gameId: 'game-123'
      },
      resolve
    );
  });

  assert.equal(response.success, false);
  assert.deepEqual(socket.joinedRooms, []);
});

test('unavailable game summary rejects the join without adding room membership', async () => {
  const { setupChatSockets } = loadChatHandler(
    {},
    { getGameSummary: async () => null }
  );
  const io = createIo();
  const socket = createConnectedSocket();
  setupChatSockets(io);
  io.connect(socket);

  const response = await new Promise(resolve => {
    socket.handlers.get('join_game')(
      {
        league: 'testleague',
        gameId: 'game-unavailable'
      },
      resolve
    );
  });

  assert.equal(response.success, false);
  assert.match(response.message, /temporarily unavailable/i);
  assert.deepEqual(socket.joinedRooms, []);
  assert.equal(socket.gameContext, undefined);
});

test('game room membership is added only after game history loads successfully', async () => {
  const { setupChatSockets } = loadChatHandler();
  const io = createIo();
  const socket = createConnectedSocket();
  setupChatSockets(io);
  io.connect(socket);

  const response = await new Promise(resolve => {
    socket.handlers.get('join_game')(
      {
        league: 'testleague',
        gameId: 'game-123'
      },
      resolve
    );
  });

  assert.equal(response.success, true);
  assert.deepEqual(
    socket.joinedRooms,
    ['game_testleague_game-123']
  );
});

test('join_game waits for asynchronous Socket.IO adapter room membership before acknowledging', async () => {
  const { setupChatSockets } = loadChatHandler();
  const io = createIo();
  const socket = createConnectedSocket();
  let membershipReady = false;
  socket.join = async room => {
    await new Promise(resolve => setImmediate(resolve));
    socket.joinedRooms.push(room);
    membershipReady = true;
  };
  setupChatSockets(io);
  io.connect(socket);

  const response = await new Promise(resolve => {
    socket.handlers.get('join_game')(
      { league: 'testleague', gameId: 'game-async-join' },
      result => resolve({ ...result, membershipReadyAtAck: membershipReady })
    );
  });

  assert.equal(response.success, true);
  assert.equal(response.membershipReadyAtAck, true);
  assert.deepEqual(socket.joinedRooms, ['game_testleague_game-async-join']);
});

test('authenticated non-followers can read messages from every author in a shared game room', async () => {
  const history = [
    {
      id: 102,
      gameId: 'game-123',
      league: 'testleague',
      userId: 22,
      content: 'Message from another room participant',
      createdAt: new Date('2026-01-02T00:00:00.000Z'),
      user: { id: 22, username: 'unrelated-user-two' }
    },
    {
      id: 101,
      gameId: 'game-123',
      league: 'testleague',
      userId: 11,
      content: 'Message from an unrelated participant',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      user: { id: 11, username: 'unrelated-user-one' }
    }
  ];
  let historyQuery;
  const { setupChatSockets } = loadChatHandler({
    gameMessage: {
      findMany: async query => {
        historyQuery = query;
        return history;
      }
    }
  });
  const io = createIo();
  const socket = createConnectedSocket();
  setupChatSockets(io);
  io.connect(socket);

  const response = await new Promise(resolve => {
    socket.handlers.get('join_game')(
      { league: 'testleague', gameId: 'game-123' },
      resolve
    );
  });

  assert.equal(response.success, true);
  assert.equal(response.readOnly, false);
  assert.equal(socket.gameContext.followsGameTeam, false);
  assert.deepEqual(historyQuery.where, {
    gameId: 'game-123',
    league: { equals: 'testleague', mode: 'insensitive' }
  });
  assert.deepEqual(
    response.messages.map(message => message.id),
    [101, 102]
  );
  assert.deepEqual(
    response.messages.map(message => message.user.username),
    ['unrelated-user-one', 'unrelated-user-two']
  );
  assert.deepEqual(socket.joinedRooms, ['game_testleague_game-123']);
});

test('mixed-case league input joins the canonical shared room and reads mixed-case history', async () => {
  let historyQuery;
  const { setupChatSockets } = loadChatHandler({
    gameMessage: {
      findMany: async query => {
        historyQuery = query;
        return [{
          id: 201,
          gameId: 'game-123',
          league: 'NFL',
          userId: 22,
          content: 'Visible regardless of league casing',
          createdAt: new Date('2026-01-03T00:00:00.000Z'),
          user: { id: 22, username: 'another-participant' }
        }];
      }
    }
  }, {
    LEAGUE_MAP: {
      nfl: { sport: 'test-sport', league: 'test-league' }
    }
  });
  const io = createIo();
  const socket = createConnectedSocket();
  setupChatSockets(io);
  io.connect(socket);

  const response = await new Promise(resolve => {
    socket.handlers.get('join_game')(
      { league: 'NFL', gameId: 'game-123' },
      resolve
    );
  });

  assert.equal(response.success, true);
  assert.equal(socket.gameContext.league, 'nfl');
  assert.deepEqual(socket.joinedRooms, ['game_nfl_game-123']);
  assert.deepEqual(historyQuery.where, {
    gameId: 'game-123',
    league: { equals: 'nfl', mode: 'insensitive' }
  });
  assert.equal(response.messages[0].content, 'Visible regardless of league casing');
});

test('failed game history retrieval does not leave a socket in the room', async () => {
  const { setupChatSockets } = loadChatHandler({
    gameMessage: {
      findMany: async () => {
        throw new Error('simulated history failure');
      }
    }
  });
  const io = createIo();
  const socket = createConnectedSocket();
  setupChatSockets(io);
  io.connect(socket);

  const originalConsoleError = console.error;
  console.error = () => {};

  try {
    const response = await new Promise(resolve => {
      socket.handlers.get('join_game')(
        {
          league: 'testleague',
          gameId: 'game-123'
        },
        resolve
      );
    });

    assert.equal(response.success, false);
    assert.deepEqual(socket.joinedRooms, []);
  } finally {
    console.error = originalConsoleError;
  }
});


test('send_message broadcasts to the canonical room when league casing differs', async () => {
  const persisted = [];
  const { setupChatSockets } = loadChatHandler({
    userTeam: {
      findMany: async () => [{
        team: { id: 1, name: 'Home', city: '', abbreviation: 'HOM' }
      }]
    },
    gameChatDiscipline: {
      findFirst: async () => null
    },
    gameMessage: {
      findMany: async () => [],
      create: async ({ data }) => {
        const message = {
          id: 301,
          ...data,
          user: { id: 7, username: 'socket-test' }
        };
        persisted.push(message);
        return message;
      }
    }
  });
  const io = createIo();
  const socket = createConnectedSocket();
  setupChatSockets(io);
  io.connect(socket);

  const joined = await new Promise(resolve => {
    socket.handlers.get('join_game')(
      { league: 'TESTLEAGUE', gameId: 'game-123' },
      resolve
    );
  });
  assert.equal(joined.success, true);
  assert.deepEqual(socket.joinedRooms, ['game_testleague_game-123']);

  const sent = await new Promise(resolve => {
    socket.handlers.get('send_message')(
      { league: 'TESTLEAGUE', gameId: 'game-123', content: 'Visible to the whole room' },
      resolve
    );
  });

  assert.equal(sent.success, true);
  assert.equal(persisted[0].league, 'testleague');
  assert.deepEqual(
    io.emitted.map(event => ({ room: event.room, event: event.event })),
    [{ room: 'game_testleague_game-123', event: 'new_message' }]
  );
});


test('red-card users can read the room but cannot post after reconnecting', async () => {
  const { setupChatSockets } = loadChatHandler({
    gameChatDiscipline: {
      findUnique: async () => ({
        yellowCards: 1,
        redCards: 1,
        banned: true
      })
    }
  });
  const io = createIo();
  const socket = createConnectedSocket();
  setupChatSockets(io);
  io.connect(socket);

  const response = await new Promise(resolve => {
    socket.handlers.get('join_game')(
      { league: 'testleague', gameId: 'game-banned' },
      resolve
    );
  });

  assert.equal(response.success, true);
  assert.equal(response.readOnly, true);
  assert.match(response.readOnlyReason, /red card/i);
  assert.equal(response.chatDiscipline.banned, true);
  assert.deepEqual(socket.joinedRooms, ['game_testleague_game-banned']);
});


test('red-card users cannot create polls from an already connected game socket', async () => {
  const { setupChatSockets } = loadChatHandler({
    userTeam: {
      findMany: async () => [{
        team: { id: 1, name: 'Home', city: '', abbreviation: 'HOM' }
      }]
    },
    gameChatDiscipline: {
      findUnique: async () => null,
      findFirst: async () => ({ banned: true })
    }
  });
  const io = createIo();
  const socket = createConnectedSocket();
  setupChatSockets(io);
  io.connect(socket);

  const joined = await new Promise(resolve => {
    socket.handlers.get('join_game')(
      { league: 'testleague', gameId: 'game-poll-ban' },
      resolve
    );
  });
  assert.equal(joined.success, true);

  const pollResult = await new Promise(resolve => {
    socket.handlers.get('create_poll')(
      {
        league: 'testleague',
        gameId: 'game-poll-ban',
        question: 'Test?',
        options: ['Yes', 'No']
      },
      resolve
    );
  });

  assert.equal(pollResult.success, false);
  assert.match(pollResult.message, /red card/i);
  assert.equal(io.emitted.length, 0);
});
