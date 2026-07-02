import crypto from "crypto";
import { PDFDocument } from "pdf-lib";
import { query } from "../../db/pool";
import { saveFile, computeSHA256 } from "../storage";
import { AppError } from "../../middleware/errorHandler";
import { logEvent } from "../audit/auditService";

export async function createBulkJob(
  senderId: string,
  subjectTemplate: string,
  messageTemplate: string,
  fileBuffer: Buffer,
  fileName: string,
): Promise<{ jobId: string; pageCount: number }> {
  const sha256 = computeSHA256(fileBuffer);

  const pdfDoc = await PDFDocument.load(fileBuffer);
  const pageCount = pdfDoc.getPageCount();

  const fileId = crypto.randomUUID();
  const filePath = saveFile("documents", `bulk-template-${fileId}.pdf.enc`, fileBuffer, true);

  const { rows } = await query<{ id: string }>(
    `INSERT INTO bulk_send_jobs
       (sender_id, subject_template, message_template, document_file_path, document_file_name, sha256_hash, page_count)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id`,
    [senderId, subjectTemplate, messageTemplate, filePath, fileName, sha256, pageCount],
  );

  const jobId = rows[0].id;

  await logEvent({
    eventType: "bulk_job_created",
    metadata: { jobId, subject: subjectTemplate, senderId },
  });

  return { jobId, pageCount };
}

export async function saveBulkJobFields(
  jobId: string,
  senderId: string,
  fields: object[],
): Promise<void> {
  const { rows } = await query<any>(
    "SELECT id, status FROM bulk_send_jobs WHERE id=$1 AND sender_id=$2",
    [jobId, senderId],
  );
  if (!rows[0]) throw new AppError("Bulk job not found", 404);
  if (rows[0].status !== "DRAFT") throw new AppError("Bulk job is no longer a draft", 400);

  await query(
    "UPDATE bulk_send_jobs SET fields=$1 WHERE id=$2",
    [JSON.stringify(fields), jobId],
  );
}

export async function setBulkJobRecipients(
  jobId: string,
  senderId: string,
  recipients: { email: string; full_name: string }[],
  authRequired: "SES" | "AES",
): Promise<void> {
  if (recipients.length > 500) {
    throw new AppError("Maximum 500 recipients per bulk send job", 400);
  }

  const { rows } = await query<any>(
    "SELECT id, status FROM bulk_send_jobs WHERE id=$1 AND sender_id=$2",
    [jobId, senderId],
  );
  if (!rows[0]) throw new AppError("Bulk job not found", 404);
  if (rows[0].status !== "DRAFT") throw new AppError("Bulk job is no longer a draft", 400);

  // Clear existing recipients then batch insert
  await query("DELETE FROM bulk_send_recipients WHERE bulk_job_id=$1", [jobId]);

  if (recipients.length > 0) {
    const values = recipients
      .map((_, i) => `($1, $${i * 2 + 2}, $${i * 2 + 3})`)
      .join(", ");
    const params: any[] = [jobId];
    recipients.forEach((r) => params.push(r.email.toLowerCase(), r.full_name));
    await query(
      `INSERT INTO bulk_send_recipients (bulk_job_id, email, full_name) VALUES ${values}`,
      params,
    );
  }

  await query(
    "UPDATE bulk_send_jobs SET total_count=$1, auth_required=$2 WHERE id=$3",
    [recipients.length, authRequired, jobId],
  );
}

export async function sendBulkJob(
  jobId: string,
  senderId: string,
  shareWithTeam = false,
): Promise<void> {
  const { rows } = await query<any>(
    `SELECT bsj.*, u.full_name as sender_name
     FROM bulk_send_jobs bsj
     JOIN users u ON bsj.sender_id = u.id
     WHERE bsj.id=$1 AND bsj.sender_id=$2`,
    [jobId, senderId],
  );
  if (!rows[0]) throw new AppError("Bulk job not found", 404);

  const job = rows[0];
  if (job.status !== "DRAFT") throw new AppError("Bulk job already sent", 400);
  if (job.total_count === 0) throw new AppError("No recipients added", 400);

  await query(
    "UPDATE bulk_send_jobs SET status='PROCESSING', sent_at=now() WHERE id=$1",
    [jobId],
  );

  // Load recipients and enqueue one BullMQ job per recipient
  const { rows: recipients } = await query<any>(
    "SELECT id FROM bulk_send_recipients WHERE bulk_job_id=$1",
    [jobId],
  );

  const { bulkEnvelopeQueue } = await import("../../jobs/queues");
  for (const rec of recipients) {
    await bulkEnvelopeQueue.add("process-recipient", {
      jobId,
      recipientId: rec.id,
      shareWithTeam,
    });
  }

  await logEvent({
    eventType: "bulk_job_sent",
    metadata: { jobId, recipientCount: recipients.length, senderId },
  });
}

export async function listBulkJobs(senderId: string): Promise<any[]> {
  const { rows } = await query<any>(
    `SELECT id, subject_template, status, total_count, sent_count, signed_count,
            failed_count, created_at, sent_at, auth_required
     FROM bulk_send_jobs
     WHERE sender_id=$1
     ORDER BY created_at DESC`,
    [senderId],
  );
  return rows;
}

export async function getBulkJob(jobId: string, senderId: string): Promise<any> {
  const { rows: jobs } = await query<any>(
    `SELECT id, subject_template, message_template, document_file_name, status,
            total_count, sent_count, signed_count, failed_count,
            created_at, sent_at, auth_required, page_count, fields
     FROM bulk_send_jobs
     WHERE id=$1 AND sender_id=$2`,
    [jobId, senderId],
  );
  if (!jobs[0]) throw new AppError("Bulk job not found", 404);

  // Join envelope_recipients to get signing_token and signed_at per recipient
  const { rows: recipients } = await query<any>(
    `SELECT bsr.id, bsr.email, bsr.full_name, bsr.envelope_id, bsr.status,
            bsr.error_message, bsr.created_at,
            er.signing_token, er.signed_at, er.viewed_at,
            e.status as envelope_status
     FROM bulk_send_recipients bsr
     LEFT JOIN envelope_recipients er ON er.envelope_id = bsr.envelope_id
       AND er.user_email = bsr.email
     LEFT JOIN envelopes e ON e.id = bsr.envelope_id
     WHERE bsr.bulk_job_id=$1
     ORDER BY bsr.created_at ASC`,
    [jobId],
  );

  return { ...jobs[0], recipients };
}

export async function resendBulkRecipient(
  jobId: string,
  recipientId: string,
  senderId: string,
): Promise<void> {
  // Ownership check
  const { rows: jobs } = await query<any>(
    `SELECT bsj.id, bsj.subject_template, bsj.message_template, bsj.status,
            u.full_name as sender_name
     FROM bulk_send_jobs bsj
     JOIN users u ON u.id = bsj.sender_id
     WHERE bsj.id=$1 AND bsj.sender_id=$2`,
    [jobId, senderId],
  );
  if (!jobs[0]) throw new AppError("Bulk job not found", 404);

  const { rows: recips } = await query<any>(
    `SELECT bsr.email, bsr.full_name, bsr.status, er.signing_token
     FROM bulk_send_recipients bsr
     LEFT JOIN envelope_recipients er ON er.envelope_id = bsr.envelope_id
       AND er.user_email = bsr.email
     WHERE bsr.id=$1 AND bsr.bulk_job_id=$2`,
    [recipientId, jobId],
  );
  if (!recips[0]) throw new AppError("Recipient not found", 404);

  const recip = recips[0];
  if (recip.status === "SIGNED") throw new AppError("Recipient has already signed", 400);
  if (!recip.signing_token) throw new AppError("No signing link available yet — recipient may still be processing", 400);

  const { emailQueue } = await import("../../jobs/queues");
  await emailQueue.add("signing-invitation", {
    type: "signing-invitation",
    data: {
      recipientEmail: recip.email,
      recipientName: recip.full_name,
      senderName: jobs[0].sender_name,
      subject: jobs[0].subject_template,
      message: jobs[0].message_template || "",
      signingToken: recip.signing_token,
    },
  });
}

export async function remindAllBulkPending(
  jobId: string,
  senderId: string,
): Promise<{ count: number }> {
  const { rows: jobs } = await query<any>(
    `SELECT bsj.id, bsj.subject_template, bsj.message_template, bsj.status,
            u.full_name as sender_name
     FROM bulk_send_jobs bsj
     JOIN users u ON u.id = bsj.sender_id
     WHERE bsj.id=$1 AND bsj.sender_id=$2`,
    [jobId, senderId],
  );
  if (!jobs[0]) throw new AppError("Bulk job not found", 404);
  if (!["SENT", "PROCESSING"].includes(jobs[0].status)) {
    throw new AppError("Can only remind on active bulk jobs", 400);
  }

  const { rows: pending } = await query<any>(
    `SELECT bsr.email, bsr.full_name, er.signing_token
     FROM bulk_send_recipients bsr
     LEFT JOIN envelope_recipients er ON er.envelope_id = bsr.envelope_id
       AND er.user_email = bsr.email
     WHERE bsr.bulk_job_id=$1 AND bsr.status='SENT' AND er.signing_token IS NOT NULL`,
    [jobId],
  );

  if (pending.length === 0) return { count: 0 };

  const { emailQueue } = await import("../../jobs/queues");
  await Promise.all(
    pending.map((r: any) =>
      emailQueue.add("signing-invitation", {
        type: "signing-invitation",
        data: {
          recipientEmail: r.email,
          recipientName: r.full_name,
          senderName: jobs[0].sender_name,
          subject: `Reminder: ${jobs[0].subject_template}`,
          message: jobs[0].message_template || "",
          signingToken: r.signing_token,
        },
      }),
    ),
  );

  return { count: pending.length };
}

export async function cancelBulkJob(jobId: string, senderId: string): Promise<void> {
  const { rows } = await query<any>(
    "SELECT id, status FROM bulk_send_jobs WHERE id=$1 AND sender_id=$2",
    [jobId, senderId],
  );
  if (!rows[0]) throw new AppError("Bulk job not found", 404);
  if (rows[0].status === "COMPLETED") throw new AppError("Cannot cancel a completed job", 400);
  if (rows[0].status === "CANCELLED") throw new AppError("Job already cancelled", 400);

  await query(
    "UPDATE bulk_send_jobs SET status='CANCELLED' WHERE id=$1",
    [jobId],
  );

  await logEvent({
    eventType: "bulk_job_cancelled",
    metadata: { jobId, senderId },
  });
}
