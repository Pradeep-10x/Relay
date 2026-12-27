
import { prisma } from "../../lib/prisma.js";
import type { Notification, Prisma, NotificationType } from "@prisma/client";
import { getIo } from "../../lib/socket.js";

export function storeNotification(
  db: Prisma.TransactionClient,
  userId: string,
  type: NotificationType,
  issueId?: string,
  commentId?: string,
) {
  return db.notification.create({ data: { userId, type, issueId: issueId ?? null, commentId: commentId ?? null } });
}

export function emitNotification(notification: Notification) {
  getIo().to(notification.userId).emit("notification", { id: notification.id });
}

export async function createNotificationService(
  userId: string,
  type: NotificationType,
  issueId?: string,
  commentId?: string,
) {
  const notification = await storeNotification(prisma, userId, type, issueId, commentId);
  emitNotification(notification);
  return notification;
}

export const getUserNotificationsService = async (
  userId : string,
  limit : number = 50) => {
    const take = Math.min(Math.max(limit, 1), 100);
    return prisma.notification.findMany({
      where: {
        userId,
        OR: [
          { issueId: null, commentId: null },
          { issue: { project: { members: { some: { userId } } } } },
          { issueId: null, comment: { issue: { project: { members: { some: { userId } } } } } },
        ],
      },
      orderBy: { createdAt: "desc" },
      take,
      include: {
        issue: {
          select: {
            id: true,
            title: true,
          }
        },
        comment: true
      }
    })
  }
            
export const markNotificationAsReadService = async (
  notificationId : string,
  userId : string) => {
    return prisma.notification.update({
      where: { id: notificationId, userId },
      data: { read: true },
    })
  }
    