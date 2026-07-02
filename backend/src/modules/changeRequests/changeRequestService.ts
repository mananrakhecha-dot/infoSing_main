import { query } from '../../db/pool';
import { AppError } from '../../middleware/errorHandler';
import { decodeSigningToken } from '../signing/signingService';
import {
  sendChangeRequestToSender,
  sendChangeRequestConfirmation,
  sendChangeRequestApproved,
  sendChangeRequestRejected,
} from '../../jobs/emailService';

export async function submitChangeRequest(
  token: string,
  requestedChanges: string,
  sectionReference: string | undefined,
  ip: string,
): Promise<void> {
  const payload = decodeSigningToken(token);
  const { envelopeId, email: recipientEmail } = payload;

  const { rows: envRows } = await query<any>(
    `SELECT e.*, u.full_name AS sender_name, u.email AS sender_email
     FROM envelopes e JOIN users u ON e.sender_id = u.id
     WHERE e.id = $1`,
    [envelopeId],
  );
  if (!envRows[0]) throw new AppError('Envelope not found', 404);
  const env = envRows[0];

  const terminalStatuses = ['COMPLETED', 'VOIDED', 'DECLINED', 'TAMPERED'];
  if (terminalStatuses.includes(env.status)) {
    throw new AppError('Cannot request changes on a completed or voided envelope', 400);
  }

  const { rows: recipRows } = await query<any>(
    `SELECT status FROM envelope_recipients WHERE envelope_id = $1 AND user_email = $2`,
    [envelopeId, recipientEmail],
  );
  if (recipRows[0]?.status === 'SIGNED') {
    throw new AppError('You have already signed this document', 400);
  }

  const { rows: existing } = await query<any>(
    `SELECT id FROM change_requests WHERE envelope_id = $1 AND recipient_email = $2 AND status = 'PENDING'`,
    [envelopeId, recipientEmail],
  );
  if (existing.length > 0) {
    throw new AppError('You already have a pending change request for this document', 409);
  }

  const { rows: inserted } = await query<any>(
    `INSERT INTO change_requests (envelope_id, recipient_email, requested_changes, section_reference, status)
     VALUES ($1, $2, $3, $4, 'PENDING') RETURNING *`,
    [envelopeId, recipientEmail, requestedChanges, sectionReference || null],
  );
  const changeRequest = inserted[0];

  // Emails — fire-and-forget; don't block the response on SMTP
  Promise.all([
    sendChangeRequestConfirmation(
      recipientEmail,
      env.sender_name,
      requestedChanges,
      env.subject,
    ).catch(e => console.error('[ChangeRequest] confirmation email failed', e)),

    sendChangeRequestToSender(
      env.sender_email,
      env.sender_name,
      recipientEmail,
      requestedChanges,
      sectionReference,
      env.subject,
      envelopeId,
    ).catch(e => console.error('[ChangeRequest] sender notification email failed', e)),
  ]);

  // Emit real-time notification to the sender's dashboard room
  try {
    const { io } = await import('../../index');
    io.to(`dashboard:${env.sender_id}`).emit('notification:change_requested', {
      requestId: changeRequest.id,
      envelopeId,
      envelopeSubject: env.subject,
      recipientEmail,
      requestedChanges,
      sectionReference: sectionReference || null,
      createdAt: changeRequest.created_at,
    });
  } catch (e) {
    console.error('[ChangeRequest] socket emit failed', e);
  }
}

export async function getNotifications(senderId: string): Promise<any[]> {
  const { rows } = await query<any>(
    `SELECT cr.*, e.subject AS envelope_subject
     FROM change_requests cr
     JOIN envelopes e ON cr.envelope_id = e.id
     WHERE e.sender_id = $1
     ORDER BY cr.created_at DESC`,
    [senderId],
  );
  return rows;
}

export async function getPendingCount(senderId: string): Promise<number> {
  const { rows } = await query<any>(
    `SELECT COUNT(*) AS count
     FROM change_requests cr
     JOIN envelopes e ON cr.envelope_id = e.id
     WHERE e.sender_id = $1 AND cr.status = 'PENDING'`,
    [senderId],
  );
  return parseInt(rows[0]?.count || '0', 10);
}

export async function approveChangeRequest(
  requestId: string,
  senderId: string,
): Promise<void> {
  const { rows } = await query<any>(
    `SELECT cr.*, e.subject AS envelope_subject, e.status AS envelope_status,
            e.sender_id, u.full_name AS sender_name
     FROM change_requests cr
     JOIN envelopes e ON cr.envelope_id = e.id
     JOIN users u ON e.sender_id = u.id
     WHERE cr.id = $1`,
    [requestId],
  );
  if (!rows[0]) throw new AppError('Change request not found', 404);
  const req = rows[0];

  if (req.sender_id !== senderId) throw new AppError('Forbidden', 403);
  if (req.status !== 'PENDING') throw new AppError('This request has already been responded to', 400);

  const terminalStatuses = ['COMPLETED', 'VOIDED', 'DECLINED', 'TAMPERED'];
  if (!terminalStatuses.includes(req.envelope_status)) {
    await query(
      `UPDATE envelopes SET status = 'VOIDED', void_reason = $1, updated_at = now() WHERE id = $2`,
      ['Change request approved — revised document will be sent', req.envelope_id],
    );
  }

  await query(
    `UPDATE change_requests SET status = 'APPROVED', responded_at = now(), read_at = COALESCE(read_at, now()) WHERE id = $1`,
    [requestId],
  );

  sendChangeRequestApproved(
    req.recipient_email,
    req.sender_name,
    req.envelope_subject,
  ).catch(e => console.error('[ChangeRequest] approved email failed', e));
}

export async function rejectChangeRequest(
  requestId: string,
  senderId: string,
  reason: string,
): Promise<void> {
  const { rows } = await query<any>(
    `SELECT cr.*, e.subject AS envelope_subject, e.sender_id, u.full_name AS sender_name,
            er.signing_token
     FROM change_requests cr
     JOIN envelopes e ON cr.envelope_id = e.id
     JOIN users u ON e.sender_id = u.id
     LEFT JOIN envelope_recipients er
       ON er.envelope_id = e.id AND er.user_email = cr.recipient_email
     WHERE cr.id = $1`,
    [requestId],
  );
  if (!rows[0]) throw new AppError('Change request not found', 404);
  const req = rows[0];

  if (req.sender_id !== senderId) throw new AppError('Forbidden', 403);
  if (req.status !== 'PENDING') throw new AppError('This request has already been responded to', 400);

  await query(
    `UPDATE change_requests
     SET status = 'REJECTED', sender_response = $1, responded_at = now(), read_at = COALESCE(read_at, now())
     WHERE id = $2`,
    [reason, requestId],
  );

  sendChangeRequestRejected(
    req.recipient_email,
    req.sender_name,
    reason,
    req.envelope_subject,
    req.signing_token,
  ).catch(e => console.error('[ChangeRequest] rejected email failed', e));
}

export async function markAsRead(requestId: string, senderId: string): Promise<void> {
  const { rows } = await query<any>(
    `SELECT cr.id FROM change_requests cr
     JOIN envelopes e ON cr.envelope_id = e.id
     WHERE cr.id = $1 AND e.sender_id = $2`,
    [requestId, senderId],
  );
  if (!rows[0]) throw new AppError('Not found', 404);
  await query(
    `UPDATE change_requests SET read_at = COALESCE(read_at, now()) WHERE id = $1`,
    [requestId],
  );
}
