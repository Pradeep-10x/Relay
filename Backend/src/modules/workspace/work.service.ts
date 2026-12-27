import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { ApiError } from "../../utils/ApiError.js";

const completed = ["DONE", "RESOLVED", "COMPLETED"];
const isDone = { name: { in: completed } };
const active = { name: { notIn: completed } };
const unresolved: Prisma.IssueDependencyWhereInput = { blocker: { isDeleted: false, state: active } };

export const workQuery = z.object({
  scope: z.enum(["assigned", "review", "reported"]).default("assigned"),
  filter: z.enum(["all", "overdue", "today", "blocked", "review"]).default("all"),
  sort: z.enum(["updated", "date", "priority"]).default("updated"),
  projectId: z.string().max(128).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  day: z.iso.datetime().optional(),
  nextDay: z.iso.datetime().optional(),
});

function visibleProjects(userId: string, workspaceId: string): Prisma.ProjectWhereInput {
  return { workspaceId, members: { some: { userId } }, workspace: { members: { some: { userId } } } };
}

async function requireWorkspace(userId: string, workspaceId: string) {
  const workspace = await prisma.workspace.findFirst({
    where: { id: workspaceId, members: { some: { userId } } },
    select: { id: true, name: true },
  });
  if (!workspace) throw new ApiError(403, "You are not a member of this workspace");
  return workspace;
}

export async function getWork(userId: string, workspaceId: string, query: z.infer<typeof workQuery>) {
  await requireWorkspace(userId, workspaceId);
  const { scope, filter, projectId, page, sort } = query;
  const now = new Date();
  const from = query.day ? new Date(query.day) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const to = query.nextDay ? new Date(query.nextDay) : new Date(from.getTime() + 86_400_000);
  if (to <= from || to.getTime() - from.getTime() > 90_000_000) throw new ApiError(400, "Invalid day range");

  const personal: Prisma.IssueWhereInput = scope === "review" ? { reviewerId: userId, state: { name: "REVIEW" } }
    : scope === "reported" ? { reporterId: userId } : { assigneeId: userId };
  const filters: Record<typeof filter, Prisma.IssueWhereInput> = {
    all: {},
    overdue: { dueDate: { lt: from }, state: active },
    today: { dueDate: { gte: from, lt: to }, state: active },
    blocked: { blockedBy: { some: unresolved }, state: active },
    review: { state: { name: "REVIEW" } },
  };
  const base: Prisma.IssueWhereInput = {
    isDeleted: false,
    project: visibleProjects(userId, workspaceId),
    ...(projectId ? { projectId } : {}),
    ...personal,
  };
  const where = { AND: [base, filters[filter]] };
  const orderBy: Prisma.IssueOrderByWithRelationInput[] = sort === "date"
    ? [{ dueDate: { sort: "asc", nulls: "last" } }] : sort === "priority" ? [{ priority: "desc" }] : [];
  orderBy.push({ updatedAt: "desc" }, { id: "asc" });
  const pageSize = 25;
  const [issues, total, done, overdue, today, blocked, review] = await prisma.$transaction([
    prisma.issue.findMany({
      where, orderBy, skip: (page - 1) * pageSize, take: pageSize,
      select: {
        id: true, key: true, title: true, dueDate: true, priority: true,
        project: { select: { name: true } },
        state: { select: { name: true } },
        reviewer: { select: { name: true } },
        blockedBy: { where: unresolved, take: 1, select: { blocker: { select: { id: true, key: true } } } },
      },
    }),
    prisma.issue.count({ where }),
    prisma.issue.count({ where: { AND: [where, { state: isDone }] } }),
    prisma.issue.count({ where: { AND: [base, filters.overdue] } }),
    prisma.issue.count({ where: { AND: [base, filters.today] } }),
    prisma.issue.count({ where: { AND: [base, filters.blocked] } }),
    prisma.issue.count({ where: { AND: [base, filters.review] } }),
  ], { isolationLevel: "RepeatableRead" });
  return { issues, total, done, page, pageSize, counts: { overdue, today, blocked, review } };
}

export async function searchWork(userId: string, workspaceId: string, term: string) {
  await requireWorkspace(userId, workspaceId);
  const scope = visibleProjects(userId, workspaceId);
  const matches = { contains: term, mode: "insensitive" as const };
  const [projects, issues] = await Promise.all([
    prisma.project.findMany({
      where: { ...scope, OR: [{ name: matches }, { key: matches }] },
      select: { id: true, name: true, key: true },
      orderBy: { name: "asc" }, take: 6,
    }),
    prisma.issue.findMany({
      where: { isDeleted: false, project: scope, OR: [{ key: matches }, { title: matches }] },
      select: { id: true, title: true, key: true },
      orderBy: [{ key: "asc" }, { id: "asc" }], take: 10,
    }),
  ]);
  return { projects, issues };
}

export async function getWorkspaceOverview(userId: string, workspaceId: string) {
  const workspace = await requireWorkspace(userId, workspaceId);
  const scope = visibleProjects(userId, workspaceId);
  const issueGroups = prisma.issue.groupBy({
      where: { isDeleted: false, project: scope },
      by: ["projectId", "assigneeId", "stateId"], orderBy: [{ projectId: "asc" }, { stateId: "asc" }], _count: { _all: true },
  });
  const [projects, members, groups, states] = await prisma.$transaction([
    prisma.project.findMany({
      where: scope,
      select: { id: true, name: true, key: true, _count: { select: { members: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.workspaceMember.findMany({
      where: { workspaceId },
      select: { userId: true, role: true, user: { select: { name: true, email: true, avatar: true } } },
    }),
    issueGroups,
    prisma.workflowState.findMany({ where: { project: scope, ...isDone }, select: { id: true } }),
  ], { isolationLevel: "RepeatableRead" });

  const completedStateIds = new Set(states.map(state => state.id));
  const metrics = new Map<string, { total: number; resolved: number }>();
  const workload = new Map<string, { assigned: number; resolved: number }>();
  let totalIssues = 0;
  let resolvedIssues = 0;
  for (const group of groups) {
    const amount = group._count._all;
    const resolved = completedStateIds.has(group.stateId) ? amount : 0;
    const project = metrics.get(group.projectId) ?? { total: 0, resolved: 0 };
    metrics.set(group.projectId, { total: project.total + amount, resolved: project.resolved + resolved });
    if (group.assigneeId) {
      const person = workload.get(group.assigneeId) ?? { assigned: 0, resolved: 0 };
      workload.set(group.assigneeId, { assigned: person.assigned + amount, resolved: person.resolved + resolved });
    }
    totalIssues += amount;
    resolvedIssues += resolved;
  }

  const percent = (part: number, total: number) => total ? Math.round(100 * part / total) : 0;
  const projectSummaries = projects.map(project => {
    const counts = metrics.get(project.id) ?? { total: 0, resolved: 0 };
    const progress = percent(counts.resolved, counts.total);
    return {
      id: project.id, name: project.name, key: project.key, progress,
      memberCount: project._count.members,
      totalIssues: counts.total, resolvedIssues: counts.resolved,
      status: progress === 100 ? "COMPLETED" : progress > 0 ? "ACTIVE" : "PLANNING",
    };
  });
  const memberWorkloads = members.map(({ userId, role, user }) => {
    const { assigned, resolved } = workload.get(userId) ?? { assigned: 0, resolved: 0 };
    return { userId, role, ...user, assigned, resolved, remaining: assigned - resolved, pct: percent(resolved, assigned) };
  }).sort((a, b) => b.assigned - a.assigned || a.name.localeCompare(b.name));

  return {
    workspaceId, workspaceName: workspace.name, totalProjects: projects.length,
    activeMembers: members.length, totalIssues, resolvedIssues, resolvedPct: percent(resolvedIssues, totalIssues),
    completionRate: Math.round(projectSummaries.reduce((sum, item) => sum + item.progress, 0) / (projects.length || 1)),
    projects: projectSummaries, members: memberWorkloads,
    memberAvatars: memberWorkloads.slice(0, 5).map(({ name, avatar }) => ({ name, avatar: avatar || "/4092564-about-mobile-ui-profile-ui-user-website_114033.svg" })),
  };
}
