-- Recover project ownership left behind by earlier workspace removals.
INSERT INTO "ProjectMember" ("projectId", "userId", "role")
SELECT DISTINCT p.id, successor."userId", 'OWNER'::"ProjectRole"
FROM "Project" p
JOIN "ProjectMember" pm ON pm."projectId" = p.id AND pm.role = 'OWNER'
JOIN LATERAL (
  SELECT wm."userId"
  FROM "WorkspaceMember" wm
  WHERE wm."workspaceId" = p."workspaceId" AND wm.role = 'OWNER'
  ORDER BY wm."createdAt", wm.id
  LIMIT 1
) successor ON true
WHERE NOT EXISTS (
  SELECT 1 FROM "WorkspaceMember" wm
  WHERE wm."workspaceId" = p."workspaceId" AND wm."userId" = pm."userId"
)
ON CONFLICT ("userId", "projectId") DO UPDATE SET role = 'OWNER';

DELETE FROM "ProjectMember" pm
USING "Project" p
WHERE p.id = pm."projectId"
AND NOT EXISTS (
  SELECT 1 FROM "WorkspaceMember" wm
  WHERE wm."workspaceId" = p."workspaceId" AND wm."userId" = pm."userId"
);
