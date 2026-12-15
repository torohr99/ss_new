-- Preserve existing report records while resolving duplicate pending rows
-- left by the former check-then-insert race.
WITH ranked_pending_reports AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "reporterId", "targetType", "targetId"
      ORDER BY "createdAt" ASC, "id" ASC
    ) AS duplicate_rank
  FROM "Report"
  WHERE "status" = 'PENDING'
)
UPDATE "Report" AS report
SET
  "status" = 'DISMISSED',
  "resolvedAt" = COALESCE(report."resolvedAt", CURRENT_TIMESTAMP)
FROM ranked_pending_reports AS ranked
WHERE report."id" = ranked."id"
  AND ranked.duplicate_rank > 1;

-- At most one pending report per reporter and target, even under concurrency.
-- Resolved reports remain in the audit history and do not block a later report.
CREATE UNIQUE INDEX "Report_one_pending_per_reporter_target_key"
ON "Report" ("reporterId", "targetType", "targetId")
WHERE "status" = 'PENDING';
