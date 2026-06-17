import forge from 'node-forge';
import crypto from 'crypto';
import { getIntermediateCA } from './caStore';
import { query } from '../db/pool';

function generateSerial(): string {
  return forge.util.bytesToHex(forge.random.getBytesSync(16));
}

function encryptPrivateKey(pem: string): string {
  const keyHex = process.env.PRIVATE_KEY_ENCRYPTION_KEY!;
  const key = Buffer.from(keyHex, 'hex');
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
  const encrypted = Buffer.concat([cipher.update(pem, 'utf8'), cipher.final()]);
  return iv.toString('hex') + ':' + encrypted.toString('hex');
}

export function decryptPrivateKey(encrypted: string): string {
  const [ivHex, encHex] = encrypted.split(':');
  const keyHex = process.env.PRIVATE_KEY_ENCRYPTION_KEY!;
  const key = Buffer.from(keyHex, 'hex');
  const iv = Buffer.from(ivHex, 'hex');
  const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
  const decrypted = Buffer.concat([decipher.update(Buffer.from(encHex, 'hex')), decipher.final()]);
  return decrypted.toString('utf8');
}

export async function issueLeafCertificate(userId: string, email: string, fullName: string): Promise<void> {
  const intermediateCA = getIntermediateCA();
  const orgName = process.env.CA_ORG_NAME || 'MyOrg Digital Signing CA';
  const country = process.env.CA_COUNTRY || 'IN';

  const leafKeys = forge.pki.rsa.generateKeyPair({ bits: 2048, e: 0x10001 });
  const serialHex = generateSerial();

  const cert = forge.pki.createCertificate();
  cert.publicKey = leafKeys.publicKey;
  cert.serialNumber = serialHex;
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date();
  cert.validity.notAfter.setFullYear(cert.validity.notBefore.getFullYear() + 1);

  const subject: forge.pki.CertificateField[] = [
    { name: 'commonName', value: fullName },
    { name: 'emailAddress', value: email },
    { name: 'organizationName', value: orgName },
    { name: 'countryName', value: country },
  ];

  cert.setSubject(subject);
  cert.setIssuer(intermediateCA.cert.subject.attributes);
  cert.setExtensions([
    { name: 'basicConstraints', cA: false, critical: true },
    {
      name: 'keyUsage',
      digitalSignature: true,
      nonRepudiation: true,
      critical: true,
    },
    { name: 'extKeyUsage', emailProtection: true },
    { name: 'subjectKeyIdentifier' },
    { name: 'authorityKeyIdentifier', keyIdentifier: true },
  ]);

  cert.sign(intermediateCA.privateKey, forge.md.sha256.create());

  const certPem = forge.pki.certificateToPem(cert);
  const keyPem = forge.pki.privateKeyToPem(leafKeys.privateKey);
  const encryptedKey = encryptPrivateKey(keyPem);
  const expiresAt = cert.validity.notAfter;

  // Insert the new cert as an immutable row in the audit table
  const { rows: inserted } = await query<{ id: string }>(
    `INSERT INTO user_certificates (user_id, cert_pem, encrypted_private_key, cert_serial, expires_at)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [userId, certPem, encryptedKey, serialHex, expiresAt],
  );
  const newCertId = inserted[0].id;

  // If the user already has an active cert (renewal case), mark it SUPERSEDED
  await query(
    `UPDATE user_certificates SET status='SUPERSEDED', superseded_by_id=$1
     WHERE user_id=$2 AND status='ACTIVE' AND id != $1`,
    [newCertId, userId],
  );

  // Point users.active_cert_id at the new cert
  await query(
    `UPDATE users SET active_cert_id=$1, updated_at=now() WHERE id=$2`,
    [newCertId, userId],
  );
}

export async function revokeUserCertificate(userId: string, reason: string): Promise<void> {
  const { rowCount } = await query(
    `UPDATE user_certificates
     SET status='REVOKED', revoked_at=now(), revocation_reason=$1
     WHERE user_id=$2 AND status='ACTIVE'`,
    [reason, userId],
  );
  if (!rowCount) return;
  await query('UPDATE users SET active_cert_id=NULL WHERE id=$1', [userId]);
}

export async function checkAndRenewCertificates(): Promise<void> {
  const thirtyDaysFromNow = new Date();
  thirtyDaysFromNow.setDate(thirtyDaysFromNow.getDate() + 30);

  const { rows } = await query<{ id: string; email: string; full_name: string }>(
    `SELECT u.id, u.email, u.full_name
     FROM users u
     JOIN user_certificates uc ON u.active_cert_id = uc.id
     WHERE uc.expires_at < $1 AND u.identity_level IN ('SES','AES')`,
    [thirtyDaysFromNow]
  );

  for (const user of rows) {
    console.log(`[CA] Renewing certificate for ${user.email}`);
    await issueLeafCertificate(user.id, user.email, user.full_name);
  }
}
