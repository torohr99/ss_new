CREATE TABLE "MediaDeletionJob" (
    "id" SERIAL NOT NULL,
    "objectKey" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "purpose" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseUntil" TIMESTAMP(3),
    "lastErrorCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "MediaDeletionJob_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MediaDeletionJob_objectKey_key"
ON "MediaDeletionJob"("objectKey");

CREATE INDEX "MediaDeletionJob_status_nextAttemptAt_createdAt_idx"
ON "MediaDeletionJob"("status", "nextAttemptAt", "createdAt");

CREATE INDEX "MediaDeletionJob_status_leaseUntil_idx"
ON "MediaDeletionJob"("status", "leaseUntil");
