/* eslint-disable camelcase */
exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.addColumns('envelopes', {
    envelope_type: { type: 'VARCHAR(10)', notNull: true, default: pgm.func("'STANDARD'") },
  });

  // Best-effort backfill: self-signed envelopes are COMPLETED with exactly
  // 1 recipient whose email matches the sender's email
  pgm.sql(`
    UPDATE envelopes e
    SET envelope_type = 'SELF_SIGN'
    WHERE e.status = 'COMPLETED'
      AND (SELECT COUNT(*) FROM envelope_recipients WHERE envelope_id = e.id) = 1
      AND EXISTS (
        SELECT 1 FROM envelope_recipients er
        JOIN users u ON u.email = er.user_email
        WHERE er.envelope_id = e.id AND u.id = e.sender_id
      )
  `);
};

exports.down = (pgm) => {
  pgm.dropColumns('envelopes', ['envelope_type']);
};
