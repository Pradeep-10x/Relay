import { prisma } from "../../lib/prisma.js";
import { ApiError } from "../../utils/ApiError.js";
import { canApproveReview, canMoveIssue } from "../issue/issueWorkflow.js";

export const getKanbanBoardService = async (projectId : string , userId : string) => {

  // Authorization must run before serving cached data, otherwise a non-member
  // could read a cached board for any project.
  const membership = await prisma.projectMember.findUnique({
    where: {
      userId_projectId: {
        userId,
        projectId,
      },
    },
  });
  if(!membership) {
    throw new ApiError(403, "User is not a member of this project");
  }

  const states = await prisma.workflowState.findMany({
    where: { projectId },
    orderBy: { order: "asc" }
  });

  const policy = await prisma.project.findUnique({ where: { id: projectId }, select: { reviewerCanApprove: true } });
  const transitions = await prisma.workflowTransition.findMany({ where: { projectId } });
  const issues = await prisma.issue.findMany({
    orderBy: [{ position: "asc" }, { id: "asc" }],
    where: {
      projectId,
      isDeleted: false
    },
    include: {
      state: true,
      reviewer: { select: { name: true } },
      blockedBy: {
        where: { blocker: { isDeleted: false, state: { name: { not: "DONE" } } } },
        select: { blocker: { select: { id: true, key: true } } },
      },
      assignee: {
        select: {
          id: true,
          name: true,
          username: true,
          avatar: true,
        },
      },
      reporter: {
        select: {
          id: true,
          name: true,
          username: true,
          avatar: true,
        },
      },
      _count: {
        select: { issueComments: { where: { deleted: false } } },
      },
    },
  });

  const board: Record<string, any[]> = {};
  const stateById = new Map(states.map((s) => [s.id, s]));

  states.forEach((state) => {
    board[state.name] = [];
  });

  issues.forEach((issue) => {
    const state = stateById.get(issue.stateId);
    if (state) {
      const columnList = board[state.name];
      if (columnList) {
        columnList.push({
        ...issue,
        allowedStateIds: states.filter(target =>
          (canMoveIssue(transitions, membership.role, state.id, target.id) ||
            (state.name === "REVIEW" && target.name === "DONE" &&
              canApproveReview(membership.role, issue.reviewerId === userId, !!policy?.reviewerCanApprove))) &&
          (target.name !== "DONE" || issue.blockedBy.length === 0 || target.id === state.id)
        ).map(target => target.id),
      });
      }
    }
  });
  const result = { board, states: states.map(s => ({ id: s.id, name: s.name })) };
  return result;
};