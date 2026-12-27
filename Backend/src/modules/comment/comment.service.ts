import { emitProjectChange } from "../../lib/socket.js";
import { prisma } from "../../lib/prisma.js";
import { ApiError } from "../../utils/ApiError.js";
import { createNotificationService } from "../notification/notification.services.js";
import { extractMentions } from "../../utils/mentionParser.js";

async function requireIssueMember(issueId: string, userId: string) {
  const issue = await prisma.issue.findUnique({
    where: { id: issueId, isDeleted: false },
    select: { projectId: true },
  });
  if (!issue) throw new ApiError(404, "Issue not found");

  const membership = await prisma.projectMember.findUnique({
    where: { userId_projectId: { userId, projectId: issue.projectId } },
  });
  if (!membership) throw new ApiError(403, "Not a project member");
  return issue;
}

export const createCommentService = async (
  issueId: string,
  userId: string,
  content: string
) => {
     const issue = await requireIssueMember(issueId, userId);

     const comment = await prisma.issueComment.create({
      data: {
        issueId,
        userId,
        content,
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            avatar: true,
          },
        },
      },
     });

     //Notification — only notify mentioned users who are members of this
     //project, and never self-notify. Sent concurrently.
     const mentioned = extractMentions(content);
     if(mentioned.length > 0){
      const users = await prisma.user.findMany({
        where: {
          username: { in: mentioned },
          id: { not: userId },
          projectsMemberships: {
            some: { projectId: issue.projectId },
          },
        },
        select: { id: true },
      });

      await Promise.all(
        users.map((user) =>
          createNotificationService(user.id, "MENTION", issueId, comment.id)
        )
      );
     }

     emitProjectChange("issueChanged", issue.projectId, issueId);
     return comment;
    };
    
export const getIssueCommentsService = async (
  issueId: string,
  userId: string,
  limit: number = 100 ) => {
  await requireIssueMember(issueId, userId);

  // Bound the result set so a very active issue can't return unbounded rows.
  const take = Math.min(Math.max(limit, 1), 200);

  return await prisma.issueComment.findMany({
    where: { issueId ,deleted : false},
    orderBy: { createdAt: "asc" },
    take,
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          avatar: true,
        },
      },
    },
  });
};

export const editCommentService = async (
  commentId: string,
  userId: string,
  content: string ) => {
    const comment = await prisma.issueComment.findUnique({
      where: { id: commentId, deleted: false },
    });

    if (!comment) {
      throw new ApiError(404, "Comment not found");
    }

    const issue = await requireIssueMember(comment.issueId, userId);
    if (comment.userId !== userId) {
      throw new ApiError(403, "You can edit only your comments");
    }

    const updated = await prisma.issueComment.update({
      where: { id: commentId },
      data: { content , edited: true},
    });
    emitProjectChange("issueChanged", issue.projectId, comment.issueId);
    return updated;
  };

export const deleteCommentService = async (
  commentId: string,
  userId: string ) => {
    const comment = await prisma.issueComment.findUnique({
      where: { id: commentId, deleted: false },
    });

    if (!comment) {
      throw new ApiError(404, "Comment not found");
    }

    const issue = await requireIssueMember(comment.issueId, userId);
    if (comment.userId !== userId) {
      throw new ApiError(403, "You can delete only your comments");
    }

    const updated = await prisma.issueComment.update({
      where: { id: commentId },
      data: { deleted: true },
    });
    emitProjectChange("issueChanged", issue.projectId, comment.issueId);
    return updated;
  };