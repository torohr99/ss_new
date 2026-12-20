ALTER TABLE "FantasyMatchup"
  ADD COLUMN "isPlayoff" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "playoffRound" INTEGER,
  ADD COLUMN "homeSeed" INTEGER,
  ADD COLUMN "awaySeed" INTEGER;

CREATE TABLE "FantasyPlayoffSeed" (
  "id" SERIAL NOT NULL,
  "leagueId" INTEGER NOT NULL,
  "teamId" INTEGER NOT NULL,
  "seed" INTEGER NOT NULL,
  CONSTRAINT "FantasyPlayoffSeed_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FantasyPlayoffSeed_leagueId_fkey"
    FOREIGN KEY ("leagueId") REFERENCES "FantasyLeague"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "FantasyPlayoffSeed_teamId_fkey"
    FOREIGN KEY ("teamId") REFERENCES "FantasyTeam"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "FantasyPlayoffSeed_leagueId_seed_key"
  ON "FantasyPlayoffSeed"("leagueId", "seed");
CREATE UNIQUE INDEX "FantasyPlayoffSeed_leagueId_teamId_key"
  ON "FantasyPlayoffSeed"("leagueId", "teamId");
CREATE INDEX "FantasyPlayoffSeed_teamId_idx"
  ON "FantasyPlayoffSeed"("teamId");
CREATE INDEX "FantasyMatchup_leagueId_isPlayoff_playoffRound_idx"
  ON "FantasyMatchup"("leagueId", "isPlayoff", "playoffRound");
