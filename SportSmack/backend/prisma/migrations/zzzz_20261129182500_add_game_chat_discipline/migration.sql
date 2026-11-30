CREATE TABLE "GameChatDiscipline" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "league" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "yellowCards" INTEGER NOT NULL DEFAULT 0,
    "redCards" INTEGER NOT NULL DEFAULT 0,
    "banned" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GameChatDiscipline_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GameChatDiscipline_userId_league_gameId_key"
ON "GameChatDiscipline"("userId", "league", "gameId");

CREATE INDEX "GameChatDiscipline_league_gameId_banned_idx"
ON "GameChatDiscipline"("league", "gameId", "banned");

CREATE INDEX "GameChatDiscipline_userId_createdAt_idx"
ON "GameChatDiscipline"("userId", "createdAt");

ALTER TABLE "GameChatDiscipline"
ADD CONSTRAINT "GameChatDiscipline_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
