import { Router, Request, Response, NextFunction } from 'express';
import { requireAuth } from '../../middleware/auth';
import {
  getNotifications,
  getPendingCount,
  approveChangeRequest,
  rejectChangeRequest,
  markAsRead,
} from './changeRequestService';

const router = Router();

router.get('/', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const notifications = await getNotifications(req.user!.userId);
    res.json(notifications);
  } catch (err) { next(err); }
});

router.get('/pending-count', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const count = await getPendingCount(req.user!.userId);
    res.json({ count });
  } catch (err) { next(err); }
});

router.patch('/:id/approve', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    await approveChangeRequest(req.params.id, req.user!.userId);
    res.json({ success: true });
  } catch (err) { next(err); }
});

router.patch('/:id/reject', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { reason } = req.body;
    if (!reason?.trim()) { res.status(400).json({ error: 'Reason is required' }); return; }
    await rejectChangeRequest(req.params.id, req.user!.userId, reason.trim());
    res.json({ success: true });
  } catch (err) { next(err); }
});

router.patch('/:id/read', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    await markAsRead(req.params.id, req.user!.userId);
    res.json({ success: true });
  } catch (err) { next(err); }
});

export default router;
