import { Router } from "express";
import multer from "multer";
import { requireAuth } from "../../middleware/auth";
import {
  createBulkJob,
  saveBulkJobFields,
  setBulkJobRecipients,
  sendBulkJob,
  listBulkJobs,
  getBulkJob,
  resendBulkRecipient,
  remindAllBulkPending,
  cancelBulkJob,
} from "./bulkSendService";

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_, file, cb) => {
    if (file.mimetype === "application/pdf") cb(null, true);
    else cb(new Error("Only PDF files are allowed"));
  },
});

// Create bulk job (upload template PDF)
router.post("/", requireAuth, upload.single("document"), async (req, res, next) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: "PDF document required" });
      return;
    }
    const { subject, message } = req.body;
    if (!subject?.trim()) {
      res.status(400).json({ error: "Subject is required" });
      return;
    }

    const result = await createBulkJob(
      req.user!.userId,
      subject.trim(),
      message?.trim() || "",
      req.file.buffer,
      req.file.originalname,
    );
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

// Save field placements
router.patch("/:id/fields", requireAuth, async (req, res, next) => {
  try {
    const { fields } = req.body;
    if (!Array.isArray(fields)) {
      res.status(400).json({ error: "fields must be an array" });
      return;
    }
    await saveBulkJobFields(req.params.id, req.user!.userId, fields);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Set recipients
router.patch("/:id/recipients", requireAuth, async (req, res, next) => {
  try {
    const { recipients, auth_required } = req.body;
    if (!Array.isArray(recipients)) {
      res.status(400).json({ error: "recipients must be an array" });
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const validated = recipients.filter(
      (r: any) => r.email && emailRegex.test(r.email) && r.full_name?.trim(),
    );

    await setBulkJobRecipients(
      req.params.id,
      req.user!.userId,
      validated.map((r: any) => ({ email: r.email, full_name: r.full_name.trim() })),
      auth_required === "AES" ? "AES" : "SES",
    );
    res.json({ ok: true, count: validated.length });
  } catch (err) {
    next(err);
  }
});

// Send the bulk job
router.post("/:id/send", requireAuth, async (req, res, next) => {
  try {
    const shareWithTeam = req.body?.share_with_team === true || req.body?.share_with_team === 'true';
    await sendBulkJob(req.params.id, req.user!.userId, shareWithTeam);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// List bulk jobs for sender
router.get("/", requireAuth, async (req, res, next) => {
  try {
    const jobs = await listBulkJobs(req.user!.userId);
    res.json(jobs);
  } catch (err) {
    next(err);
  }
});

// Get single bulk job with recipients
router.get("/:id", requireAuth, async (req, res, next) => {
  try {
    const job = await getBulkJob(req.params.id, req.user!.userId);
    res.json(job);
  } catch (err) {
    next(err);
  }
});

// Resend signing email to a specific recipient
router.post("/:id/recipients/:recipientId/resend", requireAuth, async (req, res, next) => {
  try {
    await resendBulkRecipient(req.params.id, req.params.recipientId, req.user!.userId);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Remind all pending (SENT but not signed) recipients
router.post("/:id/remind-all", requireAuth, async (req, res, next) => {
  try {
    const result = await remindAllBulkPending(req.params.id, req.user!.userId);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// Cancel a bulk job
router.post("/:id/cancel", requireAuth, async (req, res, next) => {
  try {
    await cancelBulkJob(req.params.id, req.user!.userId);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
