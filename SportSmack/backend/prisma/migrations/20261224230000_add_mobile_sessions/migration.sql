CREATE TABLE "MobileSession" (
  "id" TEXT NOT NULL,
  "userId" INTEGER NOT NULL,
  "deviceName" VARCHAR(80) NOT NULL,
  "refreshTokenHash" CHAR(64) NOT NULL,
  "usedRefreshTokenHashes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MobileSession_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "MobileSession_refreshTokenHash_key" ON "MobileSession"("refreshTokenHash");
CREATE INDEX "MobileSession_userId_revokedAt_expiresAt_idx" ON "MobileSession"("userId", "revokedAt", "expiresAt");
CREATE INDEX "MobileSession_usedRefreshTokenHashes_idx" ON "MobileSession" USING GIN ("usedRefreshTokenHashes");
ALTER TABLE "MobileSession" ADD CONSTRAINT "MobileSession_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
