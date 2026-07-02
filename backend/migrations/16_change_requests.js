exports.up = (pgm) => {
  pgm.createTable('change_requests', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    envelope_id: {
      type: 'uuid',
      notNull: true,
      references: '"envelopes"',
      onDelete: 'CASCADE',
    },
    recipient_email: { type: 'varchar(255)', notNull: true },
    requested_changes: { type: 'text', notNull: true },
    section_reference: { type: 'varchar(500)' },
    status: {
      type: 'varchar(20)',
      notNull: true,
      default: "'PENDING'",
    },
    sender_response: { type: 'text' },
    read_at: { type: 'timestamptz' },
    responded_at: { type: 'timestamptz' },
    created_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('now()'),
    },
  });

  pgm.addIndex('change_requests', ['envelope_id']);
  pgm.addIndex('change_requests', ['recipient_email']);
};

exports.down = (pgm) => {
  pgm.dropTable('change_requests');
};
