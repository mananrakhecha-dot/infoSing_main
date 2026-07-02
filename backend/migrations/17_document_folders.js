exports.up = (pgm) => {
  pgm.createTable('document_folders', {
    id:         { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    user_id:    { type: 'uuid', notNull: true, references: '"users"', onDelete: 'CASCADE' },
    name:       { type: 'varchar(100)', notNull: true },
    color:      { type: 'varchar(20)', notNull: true, default: "'#16a34a'" },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });

  pgm.addIndex('document_folders', 'user_id');

  pgm.addColumn('envelopes', {
    folder_id: {
      type: 'uuid',
      references: '"document_folders"',
      onDelete: 'SET NULL',
    },
  });
};

exports.down = (pgm) => {
  pgm.dropColumn('envelopes', 'folder_id');
  pgm.dropTable('document_folders');
};
