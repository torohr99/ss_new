CREATE TABLE "GameSave" (
  "id" TEXT NOT NULL,
  "userId" INTEGER NOT NULL,
  "gameKey" TEXT NOT NULL,
  "slotKey" TEXT NOT NULL DEFAULT 'main',
  "schemaVersion" INTEGER NOT NULL DEFAULT 1,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "state" JSONB NOT NULL,
  "stateBytes" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "archivedAt" TIMESTAMP(3),
  CONSTRAINT "GameSave_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GameSave_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "GameSave_userId_gameKey_slotKey_key"
  ON "GameSave"("userId", "gameKey", "slotKey");
CREATE INDEX "GameSave_userId_gameKey_updatedAt_idx"
  ON "GameSave"("userId", "gameKey", "updatedAt");
CREATE INDEX "GameSave_archivedAt_updatedAt_idx"
  ON "GameSave"("archivedAt", "updatedAt");
