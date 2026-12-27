import { lockWorkspace } from "../../lib/workspaceLock.js";
import { disconnectUserSockets } from "../../lib/socket.js";
import {prisma} from "../../lib/prisma.js";
import { ApiError } from "../../utils/ApiError.js";
import { WorkspaceRole } from "@prisma/client";
import crypto from "crypto";

export const createWorkspaceService = async (userId: string, name: string) => {

    return  await prisma.$transaction(async (tx) => {
    const workspace = await tx.workspace.create({
        data: {
            name,
        }
    });

    await tx.workspaceMember.create({
        data: {
            userId,
            workspaceId: workspace.id,
            role: WorkspaceRole.OWNER,
        }
    });


    return workspace
});
};

export const getUserWorkspacesService = async (userId: string) => {
    return await prisma.workspace.findMany({
        where: {
            members: {
                some: {
                    userId,
                }
            }
        },
        select: {
          id: true,
          name: true,
          members: {
            where: {
              userId,
            },
            select: {
              role: true,
            },
          },
        },
    });
};

export const addMembersToWorkspaceService = async (workspaceId: string, userId: string, role: WorkspaceRole , email: string) => {
 
  return prisma.$transaction(async (tx) => {
    const membership = await tx.workspaceMember.findUnique({
      where: {
        userId_workspaceId: {
          userId: userId,
          workspaceId,
        },
      },
    });

  if(!membership)
  {
    throw new ApiError(403, "You are not a member of this workspace");
  }

  if(membership.role !== WorkspaceRole.OWNER && membership.role !== WorkspaceRole.ADMIN)
  {
    throw new ApiError(403, "Only workspace owners and admins can add members");
  }

  
    const user = await tx.user.findUnique({
      where: { email },
    });

    if (!user) {
      throw new ApiError(404, "User not found");
    }
    if (user.id === userId) {
  throw new ApiError(400, "You are already part of this workspace");
}

    const existing = await tx.workspaceMember.findUnique({
      where: {
        userId_workspaceId: {
          userId: user.id,
          workspaceId,
        },
      },
    });

    if (existing) {
      throw new ApiError(400, "User already in workspace");
    }
    
    if (
      membership.role === WorkspaceRole.ADMIN &&
      role !== WorkspaceRole.MEMBER
    ) {
      throw new ApiError(403, "Admin can only assign MEMBER role");
    }

    if (role === WorkspaceRole.OWNER) {
      throw new ApiError(400, "Cannot assign OWNER role");
    }

 

    
    return tx.workspaceMember.create({
      data: {
        userId: user.id,
        workspaceId,
        role ,
      },
    });
  });
}

export const getWorkspaceMembersService = async (workspaceId: string , userId: string) => {
    const membership = await prisma.workspaceMember.findUnique({
        where: {
            userId_workspaceId: {
                userId,
                workspaceId,
            },
        },
    });

    if(!membership)
    {
        throw new ApiError(403, "You are not a member of this workspace");
    }

    return await prisma.workspaceMember.findMany({
        where: {
            workspaceId,
        },
       include: {
  user: {
    select: {
      id: true,
      email: true,
      name: true,
      avatar: true,
    },
  },
}

    });
}
    
export const deleteWorkspaceService = async (workspaceId: string, userId: string) => {
   
     return prisma.$transaction(async(tx)=> {

       const membership = await tx.workspaceMember.findUnique({
        where: {
            userId_workspaceId: {
                userId,
                workspaceId,
            },
        },
    });

    if(!membership)
    {
        throw new ApiError(403, "You are not a member of this workspace");
    }

    if(membership.role !== WorkspaceRole.OWNER)
    {
        throw new ApiError(403, "Only workspace owners can delete the workspace");
    }
     const workspace =  await tx.workspace.delete({
        where: {
            id: workspaceId,
        },
    });

     return { success: true, workspace };
}
     )
};

export const deleteWorkspaceMemberService = async (
  workspaceId: string,
  userId: string,
  targetUserId: string
) => {
  const removed = await prisma.$transaction(async (tx) => {
    await lockWorkspace(tx, workspaceId);
    const requester = await tx.workspaceMember.findUnique({
      where: { userId_workspaceId: { userId, workspaceId } },
    });
    if (!requester || requester.role === WorkspaceRole.MEMBER) {
      throw new ApiError(403, "Only owners and admins can remove workspace members");
    }

    const target = await tx.workspaceMember.findUnique({
      where: { userId_workspaceId: { userId: targetUserId, workspaceId } },
    });
    if (!target) throw new ApiError(404, "Workspace member not found");
    if (requester.role === WorkspaceRole.ADMIN && target.role !== WorkspaceRole.MEMBER) {
      throw new ApiError(403, "Only an owner can remove an admin or owner");
    }

    const successor = await tx.workspaceMember.findFirst({
      where: { workspaceId, role: WorkspaceRole.OWNER, userId: { not: targetUserId } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { userId: true },
    });
    if (target.role === WorkspaceRole.OWNER && !successor) {
      throw new ApiError(400, "Workspace must have at least one owner");
    }

    const owned = await tx.projectMember.findMany({
      where: { userId: targetUserId, role: "OWNER", project: { workspaceId } },
      select: { projectId: true },
    });
    if (owned.length && !successor) throw new ApiError(409, "Transfer project ownership first");
    for (const { projectId } of owned) {
      const ownerId = successor!.userId;
      await tx.projectMember.upsert({
        where: { userId_projectId: { userId: ownerId, projectId } },
        create: { userId: ownerId, projectId, role: "OWNER" },
        update: { role: "OWNER" },
      });
    }

    await tx.issue.updateMany({
      where: { assigneeId: targetUserId, project: { workspaceId } },
      data: { assigneeId: null, version: { increment: 1 } },
    });
    await tx.issue.updateMany({
      where: { reviewerId: targetUserId, project: { workspaceId } },
      data: { reviewerId: null, version: { increment: 1 } },
    });
    await tx.projectMember.deleteMany({ where: { userId: targetUserId, project: { workspaceId } } });
    await tx.workspaceInvite.deleteMany({ where: { workspaceId, createdBy: targetUserId } });
    return tx.workspaceMember.delete({ where: { id: target.id } });
  });
  disconnectUserSockets(targetUserId);
  return removed;
};

//invite to workspace by owner/admin only
export const inviteToWorkspaceService = async (
  workspaceId: string,
  userId: string,
  role ? : WorkspaceRole ) => {
    return prisma.$transaction(async(tx)=> {
      if(role === WorkspaceRole.OWNER)
      {
        throw new ApiError(400, "Cannot assign OWNER role");
      }
      const membership = await tx.workspaceMember.findUnique({
        where: {
          userId_workspaceId: {
            userId,
            workspaceId,
          },
        },
      });

      if(!membership)
      {
        throw new ApiError(403, "You are not a member of this workspace");
      }

      if(membership.role !== WorkspaceRole.OWNER && membership.role !== WorkspaceRole.ADMIN)
      {
        throw new ApiError(403, "Only workspace owners and admins can invite members");
      }
      const link = crypto.randomBytes(32).toString("hex");
      const expiresAt = new Date(Date.now() +  24 * 60 * 60 * 1000);
      return await tx.workspaceInvite.create({
        data: {
          workspaceId ,
          role : role || WorkspaceRole.MEMBER,
          token: link ,
          expiresAt,
          createdBy: userId,
        }
      });
    });
  }
  
  export const joinWorkspaceService = async (
    token: string,
    userId: string,
  ) => {
    return prisma.$transaction(async(tx)=> {
      const invite = await tx.workspaceInvite.findUnique({
        where: {
          token,
        },
      });
      if(!invite)
      {
        throw new ApiError(404, "Invite not found");
      }
      if(invite.expiresAt < new Date())
      {
        throw new ApiError(400, "Invite has expired");
      }
      const membership = await tx.workspaceMember.findUnique({
        where: {
          userId_workspaceId: {
            userId,
            workspaceId: invite.workspaceId,
          },
        },
      });
      if(membership)
      {
        throw new ApiError(400, "You are already a member of this workspace");
      }
      return await tx.workspaceMember.create({
        data: {
          userId,
          workspaceId: invite.workspaceId,
          role: invite.role,
        },
      });
    });
  };
            
      
  
  
  

export async function previewWorkspaceInvite(token: string) {
  const invite = await prisma.workspaceInvite.findUnique({
    where: { token },
    select: { role: true, expiresAt: true, workspace: { select: { id: true, name: true } } },
  });
  if (!invite) throw new ApiError(404, "Invitation not found. Ask a workspace admin for a new link.");
  if (invite.expiresAt <= new Date()) throw new ApiError(410, "This invitation expired. Ask a workspace admin for a new link.");
  return invite;
}
