import type { Prisma } from "@prisma/client";

// Serialize project membership changes with workspace member removal.
export async function lockWorkspace(tx: Prisma.TransactionClient, workspaceId: string) {
  await tx.$queryRaw`SELECT id FROM "Workspace" WHERE id = ${workspaceId} FOR UPDATE`;
}
