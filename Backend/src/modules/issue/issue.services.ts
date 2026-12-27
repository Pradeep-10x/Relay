import { prisma } from "../../lib/prisma.js";
import { ApiError } from "../../utils/ApiError.js";
import { IssuePriority, type Notification } from "@prisma/client";
import { emitNotification, storeNotification } from "../notification/notification.services.js";
import { emitProjectChange } from "../../lib/socket.js";
import { lockWorkspace } from "../../lib/workspaceLock.js";
import { canApproveReview, canMoveIssue, nextIssuePosition, positionBefore } from "./issueWorkflow.js";
import { getCache, setCache , deleteCache } from "../../utils/cache.js";
export async function publishIssueChange(projectId: string, issueId: string) {
  await deleteCache(`analytics:${projectId}`);
  emitProjectChange("issueChanged", projectId, issueId);
}

export const createIssueService = async (
  projectId: string,
  userId: string,
  title: string,
  priority: IssuePriority,
  description?: string,
  assigneeId?: string,
  dueDate?: Date
) => {
  const { issue, notification } = await prisma.$transaction(async (tx) => {
    const project = await tx.project.findUnique({ where: { id: projectId }, select: { workspaceId: true } });
    if (!project) throw new ApiError(404, "Project not found");
    await lockWorkspace(tx, project.workspaceId);

    const membership = await tx.projectMember.findUnique({
      where: {
        userId_projectId: {
          userId,
          projectId,
        },
      },
    });

    if (!membership) {
      throw new ApiError(403, "Not a member of this project");
    }

    const openState = await tx.workflowState.findFirst({
      where: {
        projectId,
        name: "OPEN",
      },
    });

    if (!openState) {
      throw new ApiError(500, "Default OPEN state not found");
    }

    
    if (assigneeId) {
      const assigneeMembership = await tx.projectMember.findUnique({
        where: {
          userId_projectId: {
            userId: assigneeId,
            projectId,
          },
        },
      });

      if (!assigneeMembership) {
        throw new ApiError(400, "Assignee must be a project member");
      }
    }
    const updatedProject = await tx.project.update({
      where: { id: projectId },
      data: {
        issueCounter: { increment: 1 },
      },
    });

    const issueKey = `${updatedProject.key}-${updatedProject.issueCounter}`;

    const issue = await tx.issue.create({
      data: {
        key : issueKey,
        title,
        description : description ?? null,
        priority,
        projectId,
        reporterId: userId,
        assigneeId: assigneeId ?? null,
        dueDate: dueDate ?? null,
        stateId: openState.id,
        version: 1,
        position: await nextIssuePosition(tx, projectId, openState.id),
      },
    });
    const notification = assigneeId && assigneeId !== userId
      ? await storeNotification(tx, assigneeId, "ISSUE_ASSIGNED", issue.id)
      : null;
    return { issue, notification };
  });
  if (notification) emitNotification(notification);
  await publishIssueChange(projectId, issue.id);
  return issue;
};

export const selfAssignIssueService = async (
  issueId: string,
  userId: string
) => {
  const projectId = await prisma.$transaction(async (tx) => {
    const scope = await tx.issue.findFirst({
      where: { id: issueId, isDeleted: false },
      select: { project: { select: { workspaceId: true } } },
    });
    if (!scope) throw new ApiError(404, "Issue not found");
    await lockWorkspace(tx, scope.project.workspaceId);
    const issue = await tx.issue.findUnique({
      where: { id: issueId },
      select: { id: true, projectId: true, assigneeId: true, version: true },
    });

    if (!issue) {
      throw new ApiError(404, "Issue not found");
    }

    if (issue.assigneeId) {
      throw new ApiError(409, "Issue already assigned");
    }

    const membership = await tx.projectMember.findUnique({
      where: {
        userId_projectId: {
          userId,
          projectId: issue.projectId,
        },
      },
    });

    if (!membership) {
      throw new ApiError(403, "Not a project member");
    }

    await tx.issue.update({
      where: {
        id: issue.id,
        version: issue.version,
      },
      data: {
        assigneeId: userId,
        version: { increment: 1 },
      },
    });

    await tx.issueActivity.create({
        data: {
          issueId: issue.id,
          userId,
          field: "assignee",
          fromValue: null,
          toValue: userId,
        },
    });


    return issue.projectId;
  });
  await publishIssueChange(projectId, issueId);
  return { success: true };
};

export const updateIssueStateService = async (
  issueId: string,
  userId: string,
  targetStateId: string | null,
  beforeIssueId?: string | null,
  expectedVersion?: number,
  review?: { decision: "approve" } | { decision: "request_changes"; reason: string },
) => {
  const result = await prisma.$transaction(async tx => {
    const workspace = await tx.issue.findFirst({
      where: { id: issueId, isDeleted: false },
      select: { project: { select: { workspaceId: true } } },
    });
    if (!workspace) throw new ApiError(404, "Issue not found");
    await lockWorkspace(tx, workspace.project.workspaceId);
    const issue = await tx.issue.findUniqueOrThrow({
      where: { id: issueId },
      include: { state: { select: { name: true } }, project: { select: { reviewerCanApprove: true } } },
    });
    const membership = await tx.projectMember.findUnique({
      where: { userId_projectId: { userId, projectId: issue.projectId } },
    });
    if (!membership) throw new ApiError(403, "Not a project member");
    if (expectedVersion !== undefined && expectedVersion !== issue.version) {
      throw new ApiError(409, "This issue changed. Reload and try again.");
    }
    const designated = issue.reviewerId === userId;
    const inReview = issue.state.name === "REVIEW";
    const privileged = membership.role === "OWNER" || membership.role === "ADMIN";
    const canApprove = canApproveReview(membership.role, designated, issue.project.reviewerCanApprove);
    if (review) {
      if (!inReview) throw new ApiError(409, "This issue is no longer in Review.");
      if (review.decision === "approve" ? !canApprove : !privileged && !designated) {
        throw new ApiError(403, "You are not allowed to make this review decision.");
      }
    }
    const state = await tx.workflowState.findFirst({
      where: {
        projectId: issue.projectId,
        ...(review ? { name: review.decision === "approve" ? "DONE" : "IN_PROGRESS" } : { id: targetStateId! }),
      },
    });
    if (!state) throw new ApiError(404, "Target state not found");

    const stateChanged = issue.stateId !== state.id;
    if (!stateChanged && beforeIssueId === undefined) return { updated: issue, notification: null };
    if (stateChanged) {
      const transitions = await tx.workflowTransition.findMany({
        where: { projectId: issue.projectId, fromStateId: issue.stateId },
      });
      if (!review && !(inReview && state.name === "DONE" && canApprove) &&
        !canMoveIssue(transitions, membership.role, issue.stateId, state.id)) {
        throw new ApiError(403, state.name === "DONE" ? "An authorized reviewer must approve this issue." : "Your project role cannot move this issue there.");
      }
      if (state.name === "DONE") {
        const dependency = await tx.issueDependency.findFirst({
          where: { blockedId: issue.id, blocker: { stateId: { not: state.id }, isDeleted: false } },
          select: { blocker: { select: { key: true } } },
        });
        if (dependency) throw new ApiError(409, `Resolve ${dependency.blocker.key} before moving this issue to Done.`);
      }
    }
    const position = await positionBefore(tx, issue.projectId, state.id, issueId, beforeIssueId);
    const result = await tx.issue.updateMany({
      where: { id: issueId, version: issue.version },
      data: { stateId: state.id, position, version: { increment: 1 } },
    });
    if (!result.count) throw new ApiError(409, "This issue changed. Reload and try again.");

    let notification: Notification | null = null;
    if (stateChanged) {
      const field = review?.decision === "request_changes" ? "review_changes_requested"
        : inReview && state.name === "DONE" ? "review_approved" : "state";
      await tx.issueActivity.create({
        data: { issueId, userId, field, fromValue: issue.stateId, toValue: state.id },
      });
      if (state.name === "REVIEW" && issue.reviewerId && issue.reviewerId !== userId) {
        notification = await storeNotification(tx, issue.reviewerId, "REVIEW_REQUESTED", issueId);
      }
      if (review?.decision === "request_changes") {
        const comment = await tx.issueComment.create({ data: { issueId, userId, content: review.reason } });
        if (issue.assigneeId && issue.assigneeId !== userId) {
          notification = await storeNotification(tx, issue.assigneeId, "REVIEW_CHANGES_REQUESTED", issueId, comment.id);
        }
      }
    }
    const updated = await tx.issue.findUniqueOrThrow({ where: { id: issueId } });
    return { updated, notification };
  });
  if (result.notification) emitNotification(result.notification);
  await publishIssueChange(result.updated.projectId, issueId);
  return result.updated;
};

export const addIssueDependencyService = async (
  issueId: string,
  userId: string,
  blockerId: string
) => {
  const result = await prisma.$transaction(async (tx) => {
    const scope = await tx.issue.findFirst({
      where: { id: issueId, isDeleted: false },
      select: { project: { select: { workspaceId: true } } },
    });
    if (!scope) throw new ApiError(404, "Issue not found");
    await lockWorkspace(tx, scope.project.workspaceId);
    const issue = await tx.issue.findUnique({
      where: { id: issueId },
      select: { id: true, projectId: true },
    });

    if (!issue) {
      throw new ApiError(404, "Issue not found");
    }

    const membership = await tx.projectMember.findUnique({
      where: {
        userId_projectId: {
          userId,
          projectId: issue.projectId,
        },
      },
    });

    if (!membership) {
      throw new ApiError(403, "Not a project member");
    }

    const blockerIssue = await tx.issue.findUnique({
      where: { id: blockerId, projectId: issue.projectId, isDeleted: false },
      select: { id: true },
    });

    if (!blockerIssue) {
      throw new ApiError(404, "Blocker issue not found");
    }

    if (issueId === blockerId) {
      throw new ApiError(400, "An issue cannot block itself");
    }

    const existing = await tx.issueDependency.findUnique({
      where: {
        blockerId_blockedId: {
          blockerId,
          blockedId: issueId,
        },
      },
    });

    if (existing) {
      throw new ApiError(409, "Dependency already exists");
    }

    const links = await tx.issueDependency.findMany({
      where: { blocked: { projectId: issue.projectId }, blocker: { projectId: issue.projectId } },
      select: { blockedId: true, blockerId: true },
    });
    const blockers = new Map<string, string[]>();
    for (const link of links) {
      const parents = blockers.get(link.blockedId) ?? [];
      parents.push(link.blockerId);
      blockers.set(link.blockedId, parents);
    }
    const seen = new Set<string>();
    const pending = [blockerId];
    for (const candidate of pending) {
      if (candidate === issueId) throw new ApiError(409, "This dependency would create a cycle.");
      if (seen.has(candidate)) continue;
      seen.add(candidate);
      for (const parent of blockers.get(candidate) ?? []) pending.push(parent);
    }

    const dependency = await tx.issueDependency.create({
      data: {
        blockerId,
        blockedId: issueId,
      },
    });

    await tx.issueActivity.create({
      data: {
        issueId,
        userId,
        field: "dependency_added",
        fromValue: null,
        toValue: blockerId,
      },
    });
    return { projectId: issue.projectId, dependency };
  });
  await publishIssueChange(result.projectId, issueId);
  return result.dependency;
};

export const removeIssueDependencyService = async (
  issueId: string,
  userId: string,
  blockerId: string
) => {
  const result = await prisma.$transaction(async (tx) => {
    const scope = await tx.issue.findFirst({
      where: { id: issueId, isDeleted: false },
      select: { project: { select: { workspaceId: true } } },
    });
    if (!scope) throw new ApiError(404, "Issue not found");
    await lockWorkspace(tx, scope.project.workspaceId);
    const issue = await tx.issue.findUnique({
      where: { id: issueId },
      select: { id: true, projectId: true },
    });

    if (!issue) {
      throw new ApiError(404, "Issue not found");
    }

    const membership = await tx.projectMember.findUnique({
      where: {
        userId_projectId: {
          userId,
          projectId: issue.projectId,
        },
      },
    });

    if (!membership) {
      throw new ApiError(403, "Not a project member");
    }

    const dependency = await tx.issueDependency.findUnique({
      where: {
        blockerId_blockedId: {
          blockerId,
          blockedId: issueId,
        },
      },
    });

    if (!dependency) {
      throw new ApiError(404, "Dependency not found");
    }

    await tx.issueDependency.delete({
      where: { id: dependency.id },
    });

    await tx.issueActivity.create({
      data: {
        issueId,
        userId,
        field: "dependency_removed",
        fromValue: blockerId,
        toValue: null,
      },
    });
    return { projectId: issue.projectId };
  });
  await publishIssueChange(result.projectId, issueId);
  return { success: true };
};

export const getIssueActivityService = async (
  issueId : string,
  userId : string) => {
    const issue = await prisma.issue.findUnique({
      where: { id: issueId },
       select: {
        projectId: true
       }
    })
    if(!issue) {
      throw new ApiError(404, "Issue not found");
    }
    const membership = await prisma.projectMember.findUnique({
      where: { userId_projectId: { userId, projectId: issue.projectId } },
    })
    if(!membership) {
      throw new ApiError(403, "User is not a member of this project");
    }
    return prisma.issueActivity.findMany({
      where: { issueId },
      orderBy: { createdAt: "desc" },
      include: {
        user: {
          select: {
            id: true,
            username: true,
            name: true,
            email: true,
            avatar: true,
          }
        }
      }
    })
  } 

export const updateIssueService = async (
  issueId: string,
  userId: string,
  data: {
    title?: string;
    description?: string;
    priority?: IssuePriority;
    assigneeId?: string | null;
    reviewerId?: string | null;
    dueDate?: Date | null;
  },
  expectedVersion?: number,
) => {
  const result = await prisma.$transaction(async (tx) => {

    const workspace = await tx.issue.findFirst({
      where: { id: issueId, isDeleted: false },
      select: { project: { select: { workspaceId: true } } },
    });
    if (workspace) await lockWorkspace(tx, workspace.project.workspaceId);
    const issue = await tx.issue.findFirst({ where: { id: issueId, isDeleted: false }, include: { state: true } });

    if (!issue) {
      throw new ApiError(404, "Issue not found");
    }

    const membership = await tx.projectMember.findUnique({
      where: {
        userId_projectId: {
          userId,
          projectId: issue.projectId,
        },
      },
    });

    if (!membership) {
      throw new ApiError(403, "Not a project member");
    }

    const isPrivileged =
      membership.role === "ADMIN" || membership.role === "OWNER";

    const isAssignee = issue.assigneeId === userId;
    const isReporterWhileOpen = issue.reporterId === userId && issue.state.name === "OPEN";

    if (!isPrivileged && !isAssignee && !isReporterWhileOpen) {
      throw new ApiError(403, "Only the assignee, a project admin, or the reporter of an open issue can edit it");
    }

    if (data.assigneeId && !(await tx.projectMember.findUnique({
      where: { userId_projectId: { userId: data.assigneeId, projectId: issue.projectId } },
    }))) {
      throw new ApiError(400, "Assignee must be a project member");
    }

    if (expectedVersion !== undefined && expectedVersion !== issue.version) {
      throw new ApiError(409, "This issue changed while you were editing. Reload its details and try again.");
    }

    const notifications: Notification[] = [];
    const activities = [];

    if (data.title && data.title !== issue.title) {
      activities.push({
        field: "title",
        fromValue: issue.title,
        toValue: data.title,
      });
    }

    if (data.description && data.description !== issue.description) {
      activities.push({
        field: "description",
        fromValue: issue.description,
        toValue: data.description,
      });
    }

    if (data.priority && data.priority !== issue.priority) {
      activities.push({
        field: "priority",
        fromValue: issue.priority,
        toValue: data.priority,
      });
    }

    if (data.assigneeId !== undefined && data.assigneeId !== issue.assigneeId) {
      activities.push({
        field: "assignee",
        fromValue: issue.assigneeId ?? null,
        toValue: data.assigneeId ?? null,
      });

      if (data.assigneeId && data.assigneeId !== userId) {
        notifications.push(await storeNotification(tx, data.assigneeId, "ISSUE_ASSIGNED", issueId));
      }
    }

    if (data.reviewerId !== undefined && data.reviewerId !== issue.reviewerId) {
      if (data.reviewerId && !(await tx.projectMember.findUnique({
        where: { userId_projectId: { userId: data.reviewerId, projectId: issue.projectId } },
      }))) throw new ApiError(400, "Reviewer must be a project member");
      activities.push({ field: "reviewer", fromValue: issue.reviewerId, toValue: data.reviewerId });
      if (issue.state.name === "REVIEW" && data.reviewerId && data.reviewerId !== userId) {
        notifications.push(await storeNotification(tx, data.reviewerId, "REVIEW_REQUESTED", issueId));
      }
    }

    if (data.dueDate !== undefined) {
      activities.push({
        field: "dueDate",
        fromValue: issue.dueDate?.toISOString() ?? null,
        toValue: data.dueDate?.toISOString() ?? null,
      });

      // Reset the overdue flag so the cron can safely trigger again if a new date was assigned
      (data as any).isOverdueNotified = false;
    }

    const write = await tx.issue.updateMany({
      where: {
        id: issue.id,
        version: issue.version,
      },
      data: {
        ...data,
        version: { increment: 1 },
      },
    });

    if (!write.count) throw new ApiError(409, "This issue changed while you were editing. Reload its details and try again.");
    const updated = await tx.issue.findUniqueOrThrow({ where: { id: issueId } });

    if (activities.length > 0) {
      await tx.issueActivity.createMany({
        data: activities.map((a) => ({
          issueId: issue.id,
          userId,
          field: a.field,
          fromValue: a.fromValue?.toString() ?? null,
          toValue: a.toValue?.toString() ?? null,
        })),
      });
    }
    return { projectId: issue.projectId, updated, notifications };
  });
  await publishIssueChange(result.projectId, issueId);
  result.notifications.forEach(emitNotification);
  return result.updated;
};

export const getProjectBoardService = async (projectId: string, userId: string) => {
   const membership = await prisma.projectMember.findUnique({
    where: {
      userId_projectId: {
        userId,
        projectId,
      },
    },
  });

  if (!membership) {
    throw new ApiError(403, "Not a project member");
  }

  const [states, issues] = await Promise.all([
    prisma.workflowState.findMany({
      where: {
        projectId,
      },
      orderBy: {
        order: "asc",
      },
    }),
    prisma.issue.findMany({
      orderBy: [{ position: "asc" }, { id: "asc" }],
      where: {
        projectId,
        isDeleted: false,
      },
      include: {
        assignee: {
          select: {
            id: true,
            name: true,
            avatar: true,
          },
        },
        reporter: {
          select: {
            id: true,
            name: true,
            avatar: true,
          },
        },
      },
    }),
  ]);

  const board : Record<string, any[]> = {};
  const stateById = new Map(states.map((s) => [s.id, s]));

  states.forEach((state) => {
    board[state.name] = [];
  });

  issues.forEach((issue) => {
    const state = stateById.get(issue.stateId);
    if (state) {
      const list = board[state.name];
      if (list) {
        list.push(issue);
      }
    }
  });

  return {
    board
  };
};

export const getProjectAnalyticsService = async (
  projectId: string,
  userId: string
) => {
  // Authorization must run before serving cached data.
  const membership = await prisma.projectMember.findUnique({
    where: {
      userId_projectId: {
        userId,
        projectId,
      },
    },
  });

  if (!membership) {
    throw new ApiError(403, "Not a project member");
  }

   const cacheKey = `analytics:${projectId}`;
   const cached = await getCache(cacheKey);
   if (cached) {
    return cached;
   }

  // doneState is needed to scope the completed-issue count.
  const doneState = await prisma.workflowState.findFirst({
    where: {
      projectId,
      name: "DONE",
    },
  });

  // The remaining aggregates are independent — run them concurrently.
  const [totalIssues, completedIssues, issuesPerState, tasksPerUser] =
    await Promise.all([
      prisma.issue.count({
        where: {
          projectId,
          isDeleted: false,
        },
      }),
      doneState ? prisma.issue.count({
        where: { projectId, stateId: doneState.id, isDeleted: false },
      }) : Promise.resolve(0),
      prisma.issue.groupBy({
        by: ["stateId"],
        where: {
          projectId,
          isDeleted: false,
        },
        _count: true,
      }),
      prisma.issue.groupBy({
        by: ["assigneeId"],
        where: {
          projectId,
          isDeleted: false,
          assigneeId: { not: null },
        },
        _count: true,
      }),
    ]);

  const analytics = {
    totalIssues,
    completedIssues,
    completionRate:
      totalIssues === 0 ? 0 : completedIssues / totalIssues,
    issuesPerState,
    tasksPerUser,
  };

  await setCache(cacheKey, analytics, 30);

  return analytics;
};

export const getUserIssuesService = async (
  userId: string
) => {
  const issues = await prisma.issue.findMany({
    where: {
      assigneeId: userId,
      isDeleted: false,
    },
    include: {
      project: {
        select: {
          id: true,
          name: true,
          workspaceId: true,
        },
      },
    },
  });
  return issues;
}

export const getIssueByIdService = async (issueId: string, userId: string) => {
  const issue = await prisma.issue.findUnique({
    where: { id: issueId, isDeleted: false },
    include: {
      assignee: { select: { id: true, name: true, avatar: true } },
      reviewer: { select: { id: true, name: true } },
      reporter: { select: { id: true, name: true, avatar: true } },
      state: true,
      project: { select: {
        id: true, key: true, name: true, workspaceId: true, reviewerCanApprove: true,
        WorkflowStates: { orderBy: { order: "asc" }, select: { id: true, name: true } },
      } },
      blocking: { include: { blocked: { select: { id: true, key: true, title: true, state: true } } } },
      blockedBy: { include: { blocker: { select: { id: true, key: true, title: true, state: true } } } },
      issueComments: {
        where: { deleted: false },
        include: { user: { select: { id: true, name: true, avatar: true } } },
        orderBy: { createdAt: "desc" },
      },
      activities: {
        include: { user: { select: { id: true, name: true, avatar: true } } },
        orderBy: { createdAt: "desc" },
      }
    }
  });

  if (!issue) {
    throw new ApiError(404, "Issue not found");
  }
  
  const membership = await prisma.projectMember.findUnique({
    where: { userId_projectId: { userId, projectId: issue.projectId } },
  });
  
  if (!membership) {
    throw new ApiError(403, "Not a project member");
  }
  
  return { ...issue, viewerRole: membership.role };
};