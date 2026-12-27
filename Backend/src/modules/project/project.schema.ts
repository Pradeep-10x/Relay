import {z} from "zod";

export const createProjectSchema = z.object({
    name: z.string().trim().min(1, "Project name is required").max(80),
});

export const addMemberSchema = z.object({
  email: z.string().email("Invalid email address"),
  role: z.enum(["ADMIN", "MEMBER"], "Role must be either ADMIN or MEMBER"),
});

export const projectParamsSchema = z.object({
  workspaceId: z.string().min(1, "Workspace ID is required").optional(),
  projectId: z.string().min(1, "Project ID is required").optional(),
});