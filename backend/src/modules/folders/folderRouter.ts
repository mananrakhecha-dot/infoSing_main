import { Router, Request, Response, NextFunction } from "express";
import { requireAuth } from "../../middleware/auth";
import { query } from "../../db/pool";
import { AppError } from "../../middleware/errorHandler";
import { logEvent } from "../audit/auditService";

const router = Router();

const COLORS = new Set([
  "#16a34a", "#2563eb", "#7c3aed", "#d97706", "#dc2626", "#475569",
]);

// List all folders for the authenticated user (with envelope count)
router.get(
  "/",
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { rows } = await query<any>(
        `SELECT df.id, df.name, df.color, df.parent_id, df.created_at,
                COUNT(e.id)::int AS envelope_count
           FROM document_folders df
           LEFT JOIN envelopes e ON e.folder_id = df.id
          WHERE df.user_id = $1
          GROUP BY df.id
          ORDER BY df.created_at ASC`,
        [req.user!.userId],
      );
      res.json(rows);
    } catch (err) {
      next(err);
    }
  },
);

// Create a folder
router.post(
  "/",
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { name, color, parent_id } = req.body;
      if (!name?.trim()) throw new AppError("name is required", 400);
      if (name.trim().length > 100) throw new AppError("name too long (max 100 chars)", 400);

      const safeColor = color && COLORS.has(color) ? color : "#16a34a";

      // Validate parent folder belongs to this user (if provided)
      if (parent_id) {
        const { rows: pRows } = await query<any>(
          "SELECT id FROM document_folders WHERE id = $1 AND user_id = $2",
          [parent_id, req.user!.userId],
        );
        if (!pRows[0]) throw new AppError("Parent folder not found", 404);
      }

      const { rows } = await query<any>(
        `INSERT INTO document_folders (user_id, name, color, parent_id)
         VALUES ($1, $2, $3, $4)
         RETURNING id, name, color, parent_id, created_at`,
        [req.user!.userId, name.trim(), safeColor, parent_id ?? null],
      );
      res.status(201).json({ ...rows[0], envelope_count: 0 });
    } catch (err) {
      next(err);
    }
  },
);

// Rename a folder
router.patch(
  "/:id",
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { name, color } = req.body;
      if (!name?.trim()) throw new AppError("name is required", 400);
      if (name.trim().length > 100) throw new AppError("name too long (max 100 chars)", 400);

      const updates: string[] = ["name = $1"];
      const params: any[] = [name.trim()];

      if (color && COLORS.has(color)) {
        updates.push(`color = $${params.length + 1}`);
        params.push(color);
      }

      params.push(req.params.id, req.user!.userId);
      const { rows } = await query<any>(
        `UPDATE document_folders
            SET ${updates.join(", ")}
          WHERE id = $${params.length - 1} AND user_id = $${params.length}
          RETURNING id, name, color`,
        params,
      );

      if (!rows[0]) throw new AppError("Folder not found", 404);
      res.json(rows[0]);
    } catch (err) {
      next(err);
    }
  },
);

// Delete a folder (envelopes inside get folder_id = NULL via ON DELETE SET NULL)
router.delete(
  "/:id",
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { rows } = await query<any>(
        `DELETE FROM document_folders WHERE id = $1 AND user_id = $2 RETURNING id`,
        [req.params.id, req.user!.userId],
      );
      if (!rows[0]) throw new AppError("Folder not found", 404);
      res.json({ message: "Folder deleted" });
    } catch (err) {
      next(err);
    }
  },
);

// Move an envelope into a folder (or out with folderId = null)
router.patch(
  "/move/:envelopeId",
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { folder_id } = req.body;

      // Verify envelope belongs to this user
      const { rows: envRows } = await query<any>(
        "SELECT id FROM envelopes WHERE id = $1 AND sender_id = $2",
        [req.params.envelopeId, req.user!.userId],
      );
      if (!envRows[0]) throw new AppError("Envelope not found", 404);

      // If moving to a folder, verify folder belongs to this user
      if (folder_id) {
        const { rows: folderRows } = await query<any>(
          "SELECT id FROM document_folders WHERE id = $1 AND user_id = $2",
          [folder_id, req.user!.userId],
        );
        if (!folderRows[0]) throw new AppError("Folder not found", 404);
      }

      // Grab old folder name for audit context
      const { rows: prevRows } = await query<{ folder_id: string | null }>(
        "SELECT folder_id FROM envelopes WHERE id = $1",
        [req.params.envelopeId],
      );
      const oldFolderId = prevRows[0]?.folder_id ?? null;

      await query(
        "UPDATE envelopes SET folder_id = $1 WHERE id = $2",
        [folder_id ?? null, req.params.envelopeId],
      );

      // Resolve folder names for the audit entry
      const resolveFolder = async (fid: string | null) => {
        if (!fid) return null;
        const { rows } = await query<{ name: string }>("SELECT name FROM document_folders WHERE id=$1", [fid]);
        return rows[0]?.name ?? fid;
      };
      const [oldFolderName, newFolderName] = await Promise.all([
        resolveFolder(oldFolderId),
        resolveFolder(folder_id ?? null),
      ]);

      logEvent({
        envelopeId: req.params.envelopeId,
        recipientEmail: req.user!.email,
        eventType: "folder_moved",
        metadata: {
          fromFolder: oldFolderName ?? "All Documents",
          toFolder: newFolderName ?? "All Documents",
          fromFolderId: oldFolderId,
          toFolderId: folder_id ?? null,
        },
      }).catch(() => {});

      res.json({ message: "Envelope moved" });
    } catch (err) {
      next(err);
    }
  },
);

export default router;
