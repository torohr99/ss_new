CREATE TABLE "Invitation" (
    "id" SERIAL NOT NULL,
    "email" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" INTEGER,
    CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Invitation_tokenHash_key"
ON "Invitation"("tokenHash");

CREATE INDEX "Invitation_email_expiresAt_idx"
ON "Invitation"("email", "expiresAt");

CREATE INDEX "Invitation_usedAt_revokedAt_expiresAt_idx"
ON "Invitation"("usedAt", "revokedAt", "expiresAt");

CREATE INDEX "Invitation_createdById_createdAt_idx"
ON "Invitation"("createdById", "createdAt");

ALTER TABLE "Invitation"
ADD CONSTRAINT "Invitation_createdById_fkey"
FOREIGN KEY ("createdById") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
