import { z } from "zod";
import { getWork, getWorkspaceOverview, searchWork, workQuery } from "./work.service.js";
import { Router } from "express";
import { previewWorkspaceInvite } from "./workspace.service.js";
import { authMiddleware } from "../../middleware/auth.middleware.js";
import { createWorkspace , getWorkspaces , addMemberToWorkspace ,getWorkspaceMembers ,deleteWorkspace , removeMemberFromWorkspace , inviteToWorkspace , joinWorkspace} from "./workspace.controller.js";

const router = Router();    

/**
 * @swagger
 * /workspace/create:
 *   post:
 *     summary: Create a new workspace
 *     tags: [Workspaces]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name]
 *             properties:
 *               name:
 *                 type: string
 *     responses:
 *       201:
 *         description: Workspace created
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Workspace'
 */
router.post("/create", authMiddleware, createWorkspace);

/**
 * @swagger
 * /workspace/:
 *   get:
 *     summary: Get all workspaces for the current user
 *     tags: [Workspaces]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of workspaces
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Workspace'
 */
router.get("/", authMiddleware, getWorkspaces);

/**
 * @swagger
 * /workspace/{workspaceId}/add:
 *   post:
 *     summary: Add member to workspace
 *     tags: [Workspaces]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: workspaceId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, role]
 *             properties:
 *               email:
 *                 type: string
 *               role:
 *                 type: string
 *                 enum: [ADMIN, MEMBER]
 *     responses:
 *       200:
 *         description: Member added successfully
 */
router.get("/:workspaceId/work", authMiddleware, async (req, res) => {
  res.json(await getWork(req.user!.id, String(req.params.workspaceId), workQuery.parse(req.query)));
});
router.get("/:workspaceId/search", authMiddleware, async (req, res) => {
  const query = z.string().trim().min(1).max(100).parse(req.query.q);
  res.json(await searchWork(req.user!.id, String(req.params.workspaceId), query));
});
router.get("/:workspaceId/overview", authMiddleware, async (req, res) => {
  res.json(await getWorkspaceOverview(req.user!.id, String(req.params.workspaceId)));
});

router.post("/:workspaceId/add", authMiddleware, addMemberToWorkspace);

/**
 * @swagger
 * /workspace/{workspaceId}/members:
 *   get:
 *     summary: Get workspace members
 *     tags: [Workspaces]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: workspaceId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: List of workspace members
 */
router.get("/:workspaceId/members", authMiddleware, getWorkspaceMembers);

/**
 * @swagger
 * /workspace/{workspaceId}/delete:
 *   delete:
 *     summary: Delete workspace
 *     tags: [Workspaces]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: workspaceId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Workspace deleted successfully
 */
router.delete("/:workspaceId/delete", authMiddleware, deleteWorkspace);

/**
 * @swagger
 * /workspace/{workspaceId}/remove-member:
 *   delete:
 *     summary: Remove member from workspace
 *     tags: [Workspaces]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: workspaceId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [userId]
 *             properties:
 *               userId:
 *                 type: string
 *     responses:
 *       200:
 *         description: Member removed successfully
 */
router.delete("/:workspaceId/remove-member", authMiddleware, removeMemberFromWorkspace);

/**
 * @swagger
 * /workspace/{workspaceId}/invite:
 *   post:
 *     summary: Invite member to workspace
 *     tags: [Workspaces]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: workspaceId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [role]
 *             properties:
 *               role:
 *                 type: string
 *                 enum: [ADMIN, MEMBER]
 *     responses:
 *       200:
 *         description: Member invited successfully
 */
router.post("/:workspaceId/invite", authMiddleware, inviteToWorkspace);

/**
 * @swagger
 * /workspace/{inviteCode}/join:
 *   post:
 *     summary: Join workspace using invite code
 *     tags: [Workspaces]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: inviteCode
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Joined workspace successfully
 */
router.get("/invite/:inviteCode", authMiddleware, async (req, res) => {
  res.json(await previewWorkspaceInvite(String(req.params.inviteCode)));
});

router.post("/:inviteCode/join", authMiddleware, joinWorkspace);
export default router;
