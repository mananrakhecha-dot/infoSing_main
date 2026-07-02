exports.up = (pgm) => {
  pgm.createTable('bulk_send_jobs', {
    id:                  { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    sender_id:           { type: 'uuid', notNull: true, references: '"users"', onDelete: 'RESTRICT' },
    subject_template:    { type: 'varchar(500)', notNull: true },
    message_template:    { type: 'text' },
    document_file_path:  { type: 'text', notNull: true },
    document_file_name:  { type: 'varchar(255)', notNull: true },
    sha256_hash:         { type: 'varchar(64)', notNull: true },
    page_count:          { type: 'integer' },
    fields:              { type: 'jsonb', notNull: true, default: pgm.func("'[]'::jsonb") },
    auth_required:       { type: 'varchar(10)', notNull: true, default: pgm.func("'SES'") },
    status:              { type: 'varchar(20)', notNull: true, default: pgm.func("'DRAFT'") },
    total_count:         { type: 'integer', notNull: true, default: 0 },
    sent_count:          { type: 'integer', notNull: true, default: 0 },
    signed_count:        { type: 'integer', notNull: true, default: 0 },
    failed_count:        { type: 'integer', notNull: true, default: 0 },
    created_at:          { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    sent_at:             { type: 'timestamptz' },
  });

  pgm.addIndex('bulk_send_jobs', 'sender_id');

  pgm.createTable('bulk_send_recipients', {
    id:            { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    bulk_job_id:   { type: 'uuid', notNull: true, references: '"bulk_send_jobs"', onDelete: 'CASCADE' },
    email:         { type: 'varchar(255)', notNull: true },
    full_name:     { type: 'varchar(255)', notNull: true },
    envelope_id:   { type: 'uuid', references: '"envelopes"', onDelete: 'SET NULL' },
    status:        { type: 'varchar(20)', notNull: true, default: pgm.func("'QUEUED'") },
    error_message: { type: 'text' },
    created_at:    { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });

  pgm.addIndex('bulk_send_recipients', 'bulk_job_id');
  pgm.addIndex('bulk_send_recipients', 'envelope_id');

  pgm.addColumn('envelopes', {
    bulk_job_id: {
      type: 'uuid',
      references: '"bulk_send_jobs"',
      onDelete: 'SET NULL',
    },
  });
};

exports.down = (pgm) => {
  pgm.dropColumn('envelopes', 'bulk_job_id');
  pgm.dropTable('bulk_send_recipients');
  pgm.dropTable('bulk_send_jobs');
};
