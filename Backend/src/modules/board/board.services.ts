import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { ApiError } from "../../utils/ApiError.js";
import { lockWorkspace } from "../../lib/workspaceLock.js";
import { emitProjectChange } from "../../lib/socket.js";
import type { Stroke } from "./board.schema.js";

async function requireMembership(client: Prisma.TransactionClient, projectId: string, userId: string) {
  const member = await client.projectMember.findUnique({
    where: { userId_projectId: { projectId, userId } },
    select: { userId: true },
  });
  if (!member) throw new ApiError(403, "You are not a member of this project");
}

export async function getBoardService(projectId: string, userId: string) {
  await requireMembership(prisma, projectId, userId);
  const board = await prisma.projectBoard.findUnique({ where: { projectId } });
  return board?.strokes ?? [];
}

export async function updateBoard(projectId: string, userId: string, stroke?: Stroke) {
  await prisma.$transaction(async tx => {
    const project = await tx.project.findUnique({ where: { id: projectId }, select: { workspaceId: true } });
    if (!project) throw new ApiError(404, "Project not found");
    await lockWorkspace(tx, project.workspaceId);
    await requireMembership(tx, projectId, userId);
    if (!stroke) {
      await tx.projectBoard.updateMany({ where: { projectId }, data: { strokes: [] } });
      return;
    }
    const strokes = JSON.stringify([stroke]);
    await tx.$executeRaw`
      INSERT INTO "ProjectBoard" ("id", "projectId", "strokes", "updatedAt")
      VALUES (${randomUUID()}, ${projectId}, ${strokes}::jsonb, now())
      ON CONFLICT ("projectId") DO UPDATE
      SET "strokes" = "ProjectBoard"."strokes" || EXCLUDED."strokes", "updatedAt" = now()
      WHERE NOT "ProjectBoard"."strokes" @> jsonb_build_array(jsonb_build_object('id', ${stroke.id}::text))
    `;
  });
  emitProjectChange("whiteboardChanged", projectId);
}
