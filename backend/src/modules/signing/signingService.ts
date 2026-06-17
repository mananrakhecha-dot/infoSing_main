import jwt from "jsonwebtoken";
import crypto from "crypto";
import { query, withTransaction } from "../../db/pool";
import { readFile, computeSHA256 } from "../storage";
import { decryptPrivateKey } from "../../ca/certIssuer";
import {
  embedSignatureIntoPDF,
  drawVisualSignatureOnly,
  applyPkcs7Signature,
} from "./pdfSigner";
import { logEvent } from "../audit/auditService";
import { cocQueue } from "../../jobs/queues";
import { AppError } from "../../middleware/errorHandler";
import { getIntermediateCA, getPlatformSigningKeys } from "../../ca/caStore";

interface SigningTokenPayload {
  envelopeId: string;
  recipientId: string;
  email: string;
}

export function decodeSigningToken(token: string): SigningTokenPayload {
  try {
    return jwt.verify(
      token,
      process.env.SIGNING_LINK_SECRET!,
    ) as SigningTokenPayload;
  } catch {
    throw new AppError("Invalid or expired signing link", 410);
  }
}

export async function getSigningContext(
  token: string,
  ipAddress: string,
  userAgent: string,
): Promise<any> {
  const payload = decodeSigningToken(token);

  const { rows: recipients } = await query<any>(
    `SELECT er.*, e.subject, e.message, e.status as envelope_status, e.sender_id
     FROM envelope_recipients er
     JOIN envelopes e ON er.envelope_id=e.id
     WHERE er.id=$1 AND e.id=$2`,
    [payload.recipientId, payload.envelopeId],
  );

  if (!recipients[0]) throw new AppError("Signing session not found", 404);
  const recipient = recipients[0];

  if (recipient.envelope_status === "VOIDED")
    throw new AppError("This envelope has been voided", 410);
  if (recipient.status === "SIGNED")
    throw new AppError("You have already signed this document", 409);
  if (recipient.status === "DECLINED")
    throw new AppError("You have declined this document", 410);

  // Check identity gate
  const { rows: users } = await query<any>(
    `SELECT u.identity_level, u.edisclosure_accepted, uc.cert_pem
     FROM users u
     LEFT JOIN user_certificates uc ON u.active_cert_id = uc.id
     WHERE u.email=$1`,
    [payload.email],
  );
  const userRecord = users[0];

  // Mark as viewed
  if (!recipient.viewed_at) {
    await query(
      "UPDATE envelope_recipients SET viewed_at=now(), ip_address=$1, user_agent=$2 WHERE id=$3",
      [ipAddress, userAgent, recipient.id],
    );
    await logEvent({
      envelopeId: payload.envelopeId,
      recipientEmail: payload.email,
      eventType: "signing_link_opened",
      ipAddress,
      userAgent,
    });
    await checkAndUpdateDelivered(payload.envelopeId);
  }

  // Get document + fields
  const { rows: docs } = await query<any>(
    "SELECT * FROM envelope_documents WHERE envelope_id=$1",
    [payload.envelopeId],
  );
  const { rows: fields } = await query<any>(
    `SELECT sf.*, er.user_email FROM signature_fields sf
     JOIN envelope_recipients er ON sf.recipient_id=er.id
     WHERE er.id=$1`,
    [payload.recipientId],
  );

  // External signers (not registered users) always proceed — the platform cert
  // covers their signing cryptographically, so no personal AES cert is needed.
  const isExternalSigner = !userRecord;

  return {
    recipient,
    envelope: { id: payload.envelopeId, subject: recipient.subject },
    userRecord,
    documents: docs,
    fields,
    identityGate: {
      required: recipient.auth_required,
      current: userRecord?.identity_level || "NONE",
      canSign:
        isExternalSigner ||
        canSign(userRecord?.identity_level, recipient.auth_required),
      isExternalSigner,
    },
  };
}

function canSign(currentLevel: string, required: string): boolean {
  const levels = { NONE: 0, SES: 1, AES: 2 };
  return (
    (levels[currentLevel as keyof typeof levels] || 0) >=
    (levels[required as keyof typeof levels] || 0)
  );
}

export async function completeSigningCeremony(
  token: string,
  signatureDataMap: Record<string, string>, // fieldId -> base64 signature PNG
  ipAddress: string,
  userAgent: string,
  signingIp?: string,
): Promise<void> {
  const payload = decodeSigningToken(token);

  // Capture signing IP before any other logic
  const capturedIp = signingIp || ipAddress || "unknown";

  const { rows: recipients } = await query<any>(
    `SELECT er.*, e.subject, e.status as envelope_status
     FROM envelope_recipients er
     JOIN envelopes e ON er.envelope_id=e.id
     WHERE er.id=$1`,
    [payload.recipientId],
  );

  if (!recipients[0]) throw new AppError("Recipient not found", 404);
  const recipient = recipients[0];

  if (recipient.status === "SIGNED") throw new AppError("Already signed", 409);
  if (recipient.envelope_status === "VOIDED")
    throw new AppError("Envelope voided", 410);

  // Step 1 — Verify identity
  const { rows: users } = await query<any>(
    `SELECT u.*, uc.cert_pem, uc.encrypted_private_key
     FROM users u
     LEFT JOIN user_certificates uc ON u.active_cert_id = uc.id
     WHERE u.email=$1`,
    [payload.email],
  );
  const user = users[0];

  // External signers (not registered) sign via the platform cert.
  // Identity level checks only apply to registered users.
  const isExternalSigner = !user;

  if (!isExternalSigner) {
    if (!canSign(user.identity_level, recipient.auth_required)) {
      throw new AppError(
        recipient.auth_required === "AES"
          ? "Advanced identity verification (AES) required to sign"
          : "Email verification (SES) required to sign",
        403,
      );
    }
    if (!user.edisclosure_accepted) {
      throw new AppError("eDisclosure consent required before signing", 403);
    }
  }

  // Step 2 — Fetch document + signing_mode + original hash
  // signing_mode (SINGLE|MULTI) was set once in sendEnvelope() and drives
  // whether we apply PKCS#7 now (SINGLE) or visual-stamp-only (MULTI).
  // original_sha256_hash is the hash of the original unsigned PDF — never
  // overwritten — used for tamper detection across multiple signers.
  const { rows: docs } = await query<any>(
    `SELECT ed.*, e.signing_mode
     FROM envelope_documents ed
     JOIN envelopes e ON ed.envelope_id = e.id
     WHERE ed.envelope_id=$1`,
    [payload.envelopeId],
  );
  if (!docs[0]) throw new AppError("Document not found", 404);

  const docBuffer = readFile(docs[0].file_path, true);
  const preSignHash = computeSHA256(docBuffer);

  // Tamper check — compare against sha256_hash (the hash after the last
  // legitimate write: either upload time or previous signer's visual stamp).
  // This detects external tampering between signing ceremonies.
  // original_sha256_hash is preserved for audit trail purposes only.
  if (preSignHash !== docs[0].sha256_hash) {
    await query("UPDATE envelopes SET status='TAMPERED' WHERE id=$1", [
      payload.envelopeId,
    ]);
    await logEvent({
      envelopeId: payload.envelopeId,
      eventType: "envelope_voided",
      metadata: { reason: "TAMPERED" },
    });
    throw new AppError(
      "Document has been tampered with. Signing blocked.",
      409,
    );
  }

  await logEvent({
    envelopeId: payload.envelopeId,
    recipientEmail: payload.email,
    eventType: "pre_sign_hash",
    metadata: { hash: preSignHash },
  });

  // Step 3 — Resolve cert + key
  // Registered users: their own leaf cert issued at SES/AES upgrade.
  // External signers: platform signing cert (loaded at startup).
  let certPem: string;
  let privateKeyPem: string;

  if (isExternalSigner) {
    const platformKeys = getPlatformSigningKeys();
    if (!platformKeys) {
      throw new AppError(
        "Platform signing keys not available — please retry later",
        503,
      );
    }
    certPem = platformKeys.certPem;
    privateKeyPem = platformKeys.keyPem;
  } else {
    if (!user.cert_pem || !user.encrypted_private_key) {
      throw new AppError(
        "Signer certificate not found. Please complete identity verification.",
        403,
      );
    }
    certPem = user.cert_pem;
    privateKeyPem = decryptPrivateKey(user.encrypted_private_key);
  }

  // Step 4 — Get fields for this recipient
  const { rows: signatureFields } = await query<any>(
    `SELECT sf.* FROM signature_fields sf
     JOIN envelope_documents ed ON sf.envelope_document_id=ed.id
     WHERE ed.envelope_id=$1 AND sf.recipient_id=$2`,
    [payload.envelopeId, payload.recipientId],
  );

  const orgName = process.env.CA_ORG_NAME || "MyOrg Digital Signing CA";
  const intCA = getIntermediateCA();

  const fieldsForEmbed = signatureFields.map((f: any) => {
    const drawnData = signatureDataMap[f.id]; // base64 drawn by recipient (sig/initials only)
    // For contact-info / date / text fields the recipient never draws anything —
    // the value was pre-filled by the sender and stored as preview_data in the DB.
    // Use drawnData if present (sig/initials), otherwise fall back to preview_data.
    const resolvedValue = drawnData || (f.preview_data ?? undefined);
    return {
      pageNumber: f.page_number,
      x: parseFloat(f.x),
      y: parseFloat(f.y),
      width: parseFloat(f.width),
      height: parseFloat(f.height),
      fieldType: f.field_type,
      signatureData: drawnData, // only used by signature/initials rendering path
      value: resolvedValue, // used by all other field types
    };
  });

  const appearance = {
    signerName: recipient.full_name,
    signerEmail: isExternalSigner ? payload.email : user.email,
    caName: isExternalSigner
      ? "InfoSign Platform Signer"
      : intCA?.cert.subject.getField("CN")?.value || orgName,
    timestamp: new Date(),
    reason: isExternalSigner
      ? "Signed via InfoSign platform (external signer)"
      : "I approve this document",
  };

  // Step 5 — Embed into PDF
  // Registered SINGLE: recipient's own PKCS#7 applied now.
  // Registered MULTI:  visual stamp only — Platform CA seals after all sign (cocQueue).
  // External SINGLE:   visual stamp with platform cert + platform PKCS#7 applied now.
  // External MULTI:    visual stamp with platform cert — cocQueue applies PKCS#7 after all sign.
  const signingMode: string = docs[0].signing_mode ?? "SINGLE";
  let signedPdfBuffer: Buffer;

  if (isExternalSigner) {
    if (signingMode === "SINGLE") {
      // Draw visual stamp then apply platform PKCS#7 immediately
      const visualBuffer = await drawVisualSignatureOnly(
        docBuffer,
        certPem,
        fieldsForEmbed,
        appearance,
      );
      signedPdfBuffer = await applyPkcs7Signature(
        visualBuffer,
        certPem,
        privateKeyPem,
        appearance,
      );
    } else {
      // MULTI — visual stamp only; cocQueue applies platform PKCS#7 when all sign
      signedPdfBuffer = await drawVisualSignatureOnly(
        docBuffer,
        certPem,
        fieldsForEmbed,
        appearance,
      );
    }
  } else {
    if (signingMode === "SINGLE") {
      signedPdfBuffer = await embedSignatureIntoPDF(
        docBuffer,
        certPem,
        privateKeyPem,
        fieldsForEmbed,
        appearance,
      );
    } else {
      // MULTI — draw visual stamp only, no PKCS#7
      signedPdfBuffer = await drawVisualSignatureOnly(
        docBuffer,
        certPem,
        fieldsForEmbed,
        appearance,
      );
    }
  }

  // Step 6 — Atomically write PDF + update DB state under a row lock.
  // SELECT FOR UPDATE blocks any concurrent signing attempt on the same
  // recipient row until this transaction commits — preventing double-writes.
  const { encryptFile } = await import("../storage");
  const { promises: fsPromises } = await import("fs");

  let newHash: string = "";

  await withTransaction(async (txq) => {
    // Lock the recipient row — concurrent requests block here until we commit
    const { rows: locked } = await txq<any>(
      `SELECT status FROM envelope_recipients WHERE id=$1 FOR UPDATE`,
      [payload.recipientId],
    );

    // Re-check status inside the lock — another request may have signed
    // between our pre-check above and this point
    if (locked[0]?.status === "SIGNED") {
      throw new AppError("Already signed", 409);
    }

    // Write signed PDF to disk
    newHash = computeSHA256(signedPdfBuffer);
    const newPath = docs[0].file_path;
    await fsPromises.writeFile(newPath, encryptFile(signedPdfBuffer));

    // Update document hash
    await txq("UPDATE envelope_documents SET sha256_hash=$1 WHERE id=$2", [
      newHash,
      docs[0].id,
    ]);

    // Mark recipient as signed
    await txq(
      `UPDATE envelope_recipients SET status='SIGNED', signed_at=now(), ip_address=$1, user_agent=$2, signing_ip=$3 WHERE id=$4`,
      [ipAddress, userAgent, capturedIp, payload.recipientId],
    );
  });

  await logEvent({
    envelopeId: payload.envelopeId,
    recipientEmail: payload.email,
    eventType: "signed",
    ipAddress,
    userAgent,
    metadata: { docHashAfter: newHash, signerName: recipient.full_name },
  });

  await logEvent({
    envelopeId: payload.envelopeId,
    recipientEmail: payload.email,
    eventType: "identity_verified",
    ipAddress,
    metadata: {
      identityLevel: isExternalSigner ? "EXTERNAL" : user.identity_level,
    },
  });

  const { emitEnvelopeEvent } = await import("../../index");
  emitEnvelopeEvent(payload.envelopeId, "envelope:recipient_signed", {
    recipientId: payload.recipientId,
    status: "SIGNED",
  });

  // Check if all SIGNER recipients have signed. CC recipients never sign
  // and must not block envelope completion.
  const { rows: remaining } = await query<any>(
    `SELECT count(*) as cnt FROM envelope_recipients
     WHERE envelope_id=$1
       AND (recipient_type IS NULL OR recipient_type = 'SIGNER')
       AND status != 'SIGNED'
       AND status != 'DECLINED'`,
    [payload.envelopeId],
  );

  if (parseInt(remaining[0].cnt) === 0) {
    await query(
      `UPDATE envelopes SET status='COMPLETED', completed_at=now(), updated_at=now() WHERE id=$1`,
      [payload.envelopeId],
    );
    await logEvent({
      envelopeId: payload.envelopeId,
      eventType: "envelope_completed",
    });
    emitEnvelopeEvent(payload.envelopeId, "envelope:completed", {});

    // Single path: cocQueue worker generates the certificate PDF then emails
    // everyone (sender + all recipients) with both attachments.
    // No parallel fire-and-forget import, no separate emailQueue plain-link jobs.
    await cocQueue.add("generate", { envelopeId: payload.envelopeId });
  }
}

export async function declineEnvelope(
  token: string,
  reason: string,
  ipAddress: string,
): Promise<void> {
  const payload = decodeSigningToken(token);
  await query(
    `UPDATE envelope_recipients SET status='DECLINED', decline_reason=$1 WHERE id=$2`,
    [reason, payload.recipientId],
  );
  await query(
    `UPDATE envelopes SET status='DECLINED', updated_at=now() WHERE id=$1`,
    [payload.envelopeId],
  );
  await logEvent({
    envelopeId: payload.envelopeId,
    recipientEmail: payload.email,
    eventType: "envelope_declined",
    ipAddress,
    metadata: { reason },
  });
}

async function checkAndUpdateDelivered(envelopeId: string): Promise<void> {
  const { rows } = await query<any>(
    `SELECT count(*) as total,
       sum(CASE WHEN viewed_at IS NOT NULL THEN 1 ELSE 0 END) as viewed
     FROM envelope_recipients WHERE envelope_id=$1`,
    [envelopeId],
  );
  if (
    rows[0] &&
    parseInt(rows[0].total) > 0 &&
    rows[0].total === rows[0].viewed
  ) {
    await query(
      `UPDATE envelopes SET status='DELIVERED', updated_at=now() WHERE id=$1 AND status='SENT'`,
      [envelopeId],
    );
  }
}
