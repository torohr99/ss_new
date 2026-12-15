CREATE TABLE "GameChatStrike" (
    "id" SERIAL NOT NULL,
    "messageId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "league" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "card" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GameChatStrike_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GameChatStrike_messageId_key"
ON "GameChatStrike"("messageId");

CREATE INDEX "GameChatStrike_userId_league_gameId_createdAt_idx"
ON "GameChatStrike"("userId", "league", "gameId", "createdAt");

ALTER TABLE "GameChatStrike"
ADD CONSTRAINT "GameChatStrike_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
