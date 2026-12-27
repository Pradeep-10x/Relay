import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { duplicateRedisClient, redis } from "./redis.js";
import { logger } from "./logger.js";
import { prisma } from "./prisma.js";
import { verifyAccessToken } from "../utils/jwt.js";

let io: Server | undefined;

const projectRoom = (id: string) => `project-${id}`;

export function initSocket(server: HttpServer) {
  const origin = (process.env.SOCKET_CORS_ORIGIN || process.env.CLIENT_ORIGIN || "")
    .split(",").map(value => value.trim()).filter(Boolean);
  const sockets = new Server(server, { cors: { origin, credentials: true } });
  io = sockets;

  sockets.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (typeof token !== "string") return next(new Error("Unauthorized"));
      const { sub, exp } = verifyAccessToken(token) as { sub?: string; exp?: number };
      const user = sub ? await prisma.user.findUnique({
        where: { id: sub, deletedAt: null },
        select: { id: true },
      }) : null;
      if (!user || !exp) return next(new Error("Unauthorized"));
      socket.data.userId = user.id;
      socket.data.expiresAt = exp * 1000;
      next();
    } catch {
      next(new Error("Unauthorized"));
    }
  });

  void (async () => {
    const pub = duplicateRedisClient(redis, "socket-pub", { lazyConnect: true });
    const sub = duplicateRedisClient(pub, "socket-sub", { lazyConnect: true });
    try {
      await Promise.all([pub.connect(), sub.connect()]);
      sockets.adapter(createAdapter(pub, sub));
    } catch (error) {
      logger.warn({ err: error }, "Socket adapter unavailable");
      pub.disconnect();
      sub.disconnect();
    }
  })();

  sockets.on("connection", socket => {
    void socket.join(socket.data.userId);
    const timer = setTimeout(() => socket.disconnect(), Math.max(0, socket.data.expiresAt - Date.now()));
    socket.on("disconnect", () => clearTimeout(timer));
    let generation = 0;
    let room: string | undefined;

    socket.on("watchProject", async (projectId: string, reply?: (ok: boolean) => void) => {
      const ack = typeof reply === "function" ? reply : () => {};
      const request = ++generation;
      if (room) await socket.leave(room);
      room = undefined;
      if (typeof projectId !== "string" || projectId.length > 128) return ack(false);
      try {
        const membership = await prisma.projectMember.findFirst({
          where: {
            projectId, userId: socket.data.userId,
            project: { workspace: { members: { some: { userId: socket.data.userId } } } },
          },
          select: { userId: true },
        });
        if (!membership || !socket.connected || request !== generation) return ack(false);
        room = projectRoom(projectId);
        await socket.join(room);
        ack(true);
      } catch (error) {
        logger.warn({ err: error }, "Project subscription failed");
        ack(false);
      }
    });
    socket.on("unwatchProject", (projectId: string) => {
      if (room === projectRoom(projectId)) {
        ++generation;
        void socket.leave(room);
        room = undefined;
      }
    });
  });
}

export function getIo() {
  if (!io) throw new Error("Socket not initialized");
  return io;
}

export function disconnectUserSockets(userId: string) {
  io?.in(userId).disconnectSockets(true);
}

export function emitProjectChange(event: "whiteboardChanged" | "issueChanged", projectId: string, issueId?: string) {
  io?.to(projectRoom(projectId)).emit(event, { projectId, issueId });
}
