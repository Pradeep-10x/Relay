import { Router } from "express";
import { authMiddleware } from "../../middleware/auth.middleware.js";
import { getBoardService, updateBoard } from "./board.services.js";
import { strokeSchema } from "./board.schema.js";

const router = Router();
const path = "/projects/:projectId/whiteboard";

/**
 * @swagger
 * /projects/{projectId}/whiteboard:
 *   get:
 *     summary: Get saved whiteboard strokes
 *     tags: [Whiteboard]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: projectId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Whiteboard strokes
 */
router.get(path, authMiddleware, async (req, res) => {
  res.json({ board: await getBoardService(String(req.params.projectId), req.user!.id) });
});
router.post(`${path}/strokes`, authMiddleware, async (req, res) => {
  await updateBoard(String(req.params.projectId), req.user!.id, strokeSchema.parse(req.body));
  res.sendStatus(204);
});
router.delete(path, authMiddleware, async (req, res) => {
  await updateBoard(String(req.params.projectId), req.user!.id);
  res.sendStatus(204);
});
export default router;
