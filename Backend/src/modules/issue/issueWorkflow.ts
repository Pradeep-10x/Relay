import type { ProjectRole, Prisma } from "@prisma/client";
import { ApiError } from "../../utils/ApiError.js";

type Transition = { fromStateId: string; toStateId: string; allowedRoles: ProjectRole };

export function canApproveReview(role: ProjectRole, designated: boolean, reviewerCanApprove: boolean) {
  return role === "OWNER" || role === "ADMIN" || (designated && reviewerCanApprove);
}

export function canMoveIssue(transitions: Transition[], role: ProjectRole, from: string, to: string) {
  return from === to || role === "OWNER" || role === "ADMIN" ||
    transitions.some(transition => transition.fromStateId === from && transition.toStateId === to && transition.allowedRoles === role);
}

export async function nextIssuePosition(tx: Prisma.TransactionClient, projectId: string, stateId: string) {
  const { _max } = await tx.issue.aggregate({
    where: { projectId, stateId, isDeleted: false },
    _max: { position: true },
  });
  return (_max.position ?? 0) + 1;
}

export async function positionBefore(
  tx: Prisma.TransactionClient,
  projectId: string,
  stateId: string,
  issueId: string,
  beforeIssueId?: string | null,
) {
  if (!beforeIssueId) return nextIssuePosition(tx, projectId, stateId);
  const anchor = await tx.issue.findFirst({
    where: { id: beforeIssueId, projectId, stateId, isDeleted: false },
    select: { position: true },
  });
  if (!anchor || beforeIssueId === issueId) throw new ApiError(409, "The board changed. Reload before reordering.");
  await tx.issue.updateMany({
    where: { id: { not: issueId }, projectId, stateId, position: { gte: anchor.position } },
    data: { position: { increment: 1 } },
  });
  return anchor.position;
}
