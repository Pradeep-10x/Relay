ALTER TABLE "Issue" ADD COLUMN "position" INTEGER NOT NULL DEFAULT 0;

WITH ranked AS (
  SELECT id, row_number() OVER (PARTITION BY "projectId", "stateId" ORDER BY "createdAt", id) AS position
  FROM "Issue"
)
UPDATE "Issue" AS issue SET position = ranked.position FROM ranked WHERE issue.id = ranked.id;

CREATE INDEX "Issue_projectId_stateId_position_idx" ON "Issue" ("projectId", "stateId", "position");
