/* eslint-disable camelcase */
exports.shorthands = undefined;

exports.up = (pgm) => {
  // 1. Create the child table — each row is one immutable certificate issuance
  pgm.createTable('user_certificates', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    user_id: { type: 'uuid', notNull: true, references: '"users"', onDelete: 'CASCADE' },

    // Certificate material (nullable: historical REVOKED rows may lack material)
    cert_pem: { type: 'text' },
    encrypted_private_key: { type: 'text' },
    cert_serial: { type: 'varchar(64)', notNull: true, unique: true },

    // Lifecycle
    status: { type: 'varchar(12)', notNull: true, default: pgm.func("'ACTIVE'") },
    issued_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    expires_at: { type: 'timestamptz', notNull: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },

    // Revocation fields (populated when status → REVOKED)
    revoked_at: { type: 'timestamptz' },
    revocation_reason: { type: 'varchar(100)' },

    // Renewal chain: superseded cert points at its replacement
    superseded_by_id: { type: 'uuid', references: '"user_certificates"', onDelete: 'SET NULL' },
  });

  // 2. Index for fast per-user history lookups
  pgm.createIndex('user_certificates', 'user_id');

  // 3. Migrate active certs from users → user_certificates (status = ACTIVE)
  pgm.sql(`
    INSERT INTO user_certificates (user_id, cert_pem, encrypted_private_key, cert_serial, expires_at, status)
    SELECT id, cert_pem, encrypted_private_key, cert_serial,
           COALESCE(cert_expires_at, now() + interval '1 year'),
           'ACTIVE'
    FROM users
    WHERE cert_pem IS NOT NULL AND cert_serial IS NOT NULL
  `);

  // 4. Migrate historical revoked serials from revoked_certificates (status = REVOKED)
  //    cert_pem / encrypted_private_key are NULL — the material was already wiped
  pgm.sql(`
    INSERT INTO user_certificates (user_id, cert_serial, status, expires_at, revoked_at, revocation_reason)
    SELECT user_id, serial_number, 'REVOKED',
           revoked_at,
           revoked_at,
           revocation_reason
    FROM revoked_certificates
    ON CONFLICT (cert_serial) DO NOTHING
  `);

  // 5. Add active_cert_id FK to users (nullable — NULL means no valid cert)
  pgm.sql(`
    ALTER TABLE users
    ADD COLUMN active_cert_id uuid REFERENCES user_certificates(id) ON DELETE SET NULL
  `);

  // 6. Wire up the FK for every user that has an ACTIVE cert
  pgm.sql(`
    UPDATE users u
    SET active_cert_id = uc.id
    FROM user_certificates uc
    WHERE uc.user_id = u.id AND uc.status = 'ACTIVE'
  `);

  // 7. Drop the old cert columns from users
  pgm.dropColumns('users', ['cert_pem', 'encrypted_private_key', 'cert_serial', 'cert_expires_at']);

  // 8. Drop revoked_certificates — absorbed into user_certificates
  pgm.dropTable('revoked_certificates');
};

exports.down = (pgm) => {
  // Restore revoked_certificates table
  pgm.createTable('revoked_certificates', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    serial_number: { type: 'varchar(64)', notNull: true, unique: true },
    user_id: { type: 'uuid', references: '"users"', onDelete: 'CASCADE' },
    revocation_reason: { type: 'varchar(50)' },
    revoked_at: { type: 'timestamptz', default: pgm.func('now()') },
  });

  // Restore revoked data
  pgm.sql(`
    INSERT INTO revoked_certificates (serial_number, user_id, revocation_reason, revoked_at)
    SELECT cert_serial, user_id, revocation_reason, revoked_at
    FROM user_certificates WHERE status = 'REVOKED'
    ON CONFLICT (serial_number) DO NOTHING
  `);

  // Restore cert columns on users
  pgm.addColumns('users', {
    cert_pem: { type: 'text' },
    encrypted_private_key: { type: 'text' },
    cert_serial: { type: 'varchar(64)' },
    cert_expires_at: { type: 'timestamptz' },
  });

  // Restore cert data for users whose active cert exists
  pgm.sql(`
    UPDATE users u
    SET cert_pem              = uc.cert_pem,
        encrypted_private_key = uc.encrypted_private_key,
        cert_serial           = uc.cert_serial,
        cert_expires_at       = uc.expires_at
    FROM user_certificates uc
    WHERE u.active_cert_id = uc.id
  `);

  // Remove active_cert_id (breaks the FK first)
  pgm.sql('ALTER TABLE users DROP COLUMN active_cert_id');

  // Drop user_certificates (cascade removes any dangling FKs)
  pgm.dropTable('user_certificates', { cascade: true });
};
