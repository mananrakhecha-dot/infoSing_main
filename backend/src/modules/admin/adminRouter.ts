import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import path from 'path';
import crypto from 'crypto';
import { requireAuth, requireAdmin } from '../../middleware/auth';
import { query } from '../../db/pool';
import { saveFile, readFile } from '../storage';
import { logEvent } from '../audit/auditService';
import { AppError } from '../../middleware/errorHandler';
import { exportBulkAuditCsv, exportBulkAuditPdf } from '../audit/auditExportService';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_, file, cb) => {
    if (['image/jpeg', 'image/png', 'image/jpg'].includes(file.mimetype)) cb(null, true);
    else cb(new Error('Only JPEG/PNG images allowed for ID upload'));
  },
});

// Upload government ID
router.post('/id-upload', requireAuth, upload.single('id_document'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.file) { res.status(400).json({ error: 'Image file required' }); return; }

    const filename = `${crypto.randomUUID()}${path.extname(req.file.originalname)}`;
    const filePath = saveFile('id-uploads', filename, req.file.buffer, true);

    const { rows } = await query<{ id: string }>(
      `INSERT INTO id_uploads (user_id, file_path, file_name) VALUES ($1, $2, $3) RETURNING id`,
      [req.user!.userId, filePath, req.file.originalname]
    );

    await logEvent({ eventType: 'id_upload', recipientEmail: req.user!.email, metadata: { uploadId: rows[0].id } });
    res.status(201).json({ message: 'ID uploaded for review', uploadId: rows[0].id });
  } catch (err) { next(err); }
});

// List pending ID reviews (admin only)
router.get('/id-reviews', requireAuth, requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { rows } = await query<any>(
      `SELECT idu.*, u.email, u.full_name, u.phone_verified, u.identity_level
       FROM id_uploads idu JOIN users u ON idu.user_id=u.id
       WHERE idu.status='PENDING' ORDER BY idu.created_at ASC`
    );
    res.json(rows);
  } catch (err) { next(err); }
});

// Serve ID image for admin review
router.get('/id-reviews/:uploadId/image', requireAuth, requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { rows } = await query<any>('SELECT * FROM id_uploads WHERE id=$1', [req.params.uploadId]);
    if (!rows[0]) { res.status(404).json({ error: 'Upload not found' }); return; }
    const buf = readFile(rows[0].file_path, true);
    const ext = path.extname(rows[0].file_name).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : 'image/jpeg';
    res.setHeader('Content-Type', mime);
    res.send(buf);
  } catch (err) { next(err); }
});

// Approve ID
router.post('/id-reviews/:uploadId/approve', requireAuth, requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { rows } = await query<any>(
      `UPDATE id_uploads SET status='APPROVED', reviewed_by=$1, reviewed_at=now()
       WHERE id=$2 RETURNING user_id`,
      [req.user!.userId, req.params.uploadId]
    );
    if (!rows[0]) throw new AppError('Upload not found', 404);

    await logEvent({ eventType: 'id_approved', metadata: { uploadId: req.params.uploadId, reviewedBy: req.user!.userId } });
    res.json({ message: 'ID approved' });
  } catch (err) { next(err); }
});

// Reject ID
router.post('/id-reviews/:uploadId/reject', requireAuth, requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { reason } = req.body;
    await query(
      `UPDATE id_uploads SET status='REJECTED', reviewed_by=$1, reviewed_at=now(), reject_reason=$2
       WHERE id=$3`,
      [req.user!.userId, reason || 'Rejected by admin', req.params.uploadId]
    );
    await logEvent({ eventType: 'id_rejected', metadata: { uploadId: req.params.uploadId, reason } });
    res.json({ message: 'ID rejected' });
  } catch (err) { next(err); }
});

// List all users (admin)
router.get('/users', requireAuth, requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { rows } = await query<any>(
      'SELECT id, email, full_name, role, identity_level, phone_verified, email_verified, created_at FROM users ORDER BY created_at DESC'
    );
    res.json(rows);
  } catch (err) { next(err); }
});

// Delete a user (admin only)
router.delete('/users/:userId', requireAuth, requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { userId } = req.params;

    // Guard: cannot delete yourself
    if (userId === req.user!.userId)
      throw new AppError('You cannot delete your own account', 400);

    // Load target user
    const { rows: targetRows } = await query<any>('SELECT id, email, full_name, role FROM users WHERE id=$1', [userId]);
    if (!targetRows[0]) throw new AppError('User not found', 404);

    // Guard: cannot delete another admin account
    if (targetRows[0].role === 'admin')
      throw new AppError('Admin accounts cannot be deleted', 403);

    // Remove envelopes first — envelopes.sender_id has ON DELETE RESTRICT, so we must
    // clear them before deleting the user. Cascade from envelopes handles
    // envelope_documents → signature_fields and envelope_recipients → signature_fields.
    await query('DELETE FROM envelopes WHERE sender_id=$1', [userId]);

    // Delete the user — CASCADE handles: otp_sessions, id_uploads, refresh_tokens,
    // password_reset_tokens.
    await query('DELETE FROM users WHERE id=$1', [userId]);

    await logEvent({
      eventType: 'user_deleted',
      metadata: {
        deletedUserId: userId,
        deletedEmail: targetRows[0].email,
        deletedName: targetRows[0].full_name,
        deletedBy: req.user!.userId,
      },
    });

    res.json({ message: 'User deleted successfully' });
  } catch (err) { next(err); }
});

router.get('/audit-export', requireAuth, requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const fmt = (req.query.format as string) ?? 'pdf';
    if (!['pdf', 'csv'].includes(fmt)) throw new AppError('format must be pdf or csv', 400);
    const from = req.query.from ? new Date(req.query.from as string) : new Date(Date.now() - 30 * 86400_000);
    const to   = req.query.to   ? new Date(req.query.to   as string) : new Date();
    if (fmt === 'csv') {
      const csv = await exportBulkAuditCsv(from, to);
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="audit-bulk-export.csv"');
      return res.send(csv);
    }
    const pdf = await exportBulkAuditPdf(from, to);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="audit-bulk-export.pdf"');
    res.send(pdf);
  } catch (err) { next(err); }
});

export default router;
