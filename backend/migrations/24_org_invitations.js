exports.up = (pgm) => {
  pgm.createTable('org_invitations', {
    id:          { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    org_id:      { type: 'uuid', notNull: true, references: '"organizations"', onDelete: 'CASCADE' },
    team_id:     { type: 'uuid', references: '"teams"', onDelete: 'SET NULL' },
    email:       { type: 'varchar(255)', notNull: true },
    role:        { type: 'varchar(20)', notNull: true, default: pgm.func("'member'") },
    token_hash:  { type: 'varchar(64)', notNull: true, unique: true },
    expires_at:  { type: 'timestamptz', notNull: true },
    accepted_at: { type: 'timestamptz' },
    invited_by:  { type: 'uuid', references: '"users"', onDelete: 'SET NULL' },
    created_at:  { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });

  pgm.addIndex('org_invitations', 'org_id');
  pgm.addIndex('org_invitations', 'email');

  pgm.createTable('admin_audit_events', {
    id:             { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    org_id:         { type: 'uuid', notNull: true, references: '"organizations"', onDelete: 'CASCADE' },
    actor_id:       { type: 'uuid', references: '"users"', onDelete: 'SET NULL' },
    target_user_id: { type: 'uuid', references: '"users"', onDelete: 'SET NULL' },
    team_id:        { type: 'uuid', references: '"teams"', onDelete: 'SET NULL' },
    action:         { type: 'varchar(50)', notNull: true },
    metadata:       { type: 'jsonb', default: pgm.func("'{}'::jsonb") },
    created_at:     { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });

  pgm.addIndex('admin_audit_events', 'org_id');
  pgm.addIndex('admin_audit_events', 'actor_id');
};

exports.down = (pgm) => {
  pgm.dropIndex('admin_audit_events', 'actor_id');
  pgm.dropIndex('admin_audit_events', 'org_id');
  pgm.dropTable('admin_audit_events');
  pgm.dropIndex('org_invitations', 'email');
  pgm.dropIndex('org_invitations', 'org_id');
  pgm.dropTable('org_invitations');
};
