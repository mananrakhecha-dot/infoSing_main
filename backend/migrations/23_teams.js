exports.up = (pgm) => {
  pgm.createTable('teams', {
    id:         { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    org_id:     { type: 'uuid', notNull: true, references: '"organizations"', onDelete: 'CASCADE' },
    name:       { type: 'varchar(255)', notNull: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });

  pgm.addIndex('teams', 'org_id');

  pgm.addColumn('users', {
    org_id: {
      type: 'uuid',
      references: '"organizations"',
      onDelete: 'SET NULL',
    },
  });

  pgm.addColumn('users', {
    team_id: {
      type: 'uuid',
      references: '"teams"',
      onDelete: 'SET NULL',
    },
  });

  pgm.addColumn('users', {
    org_role: {
      type: 'varchar(20)',
      // account_admin | team_admin | member | viewer | billing_admin
    },
  });

  pgm.addIndex('users', 'org_id');
  pgm.addIndex('users', 'team_id');
};

exports.down = (pgm) => {
  pgm.dropIndex('users', 'team_id');
  pgm.dropIndex('users', 'org_id');
  pgm.dropColumn('users', 'org_role');
  pgm.dropColumn('users', 'team_id');
  pgm.dropColumn('users', 'org_id');
  pgm.dropIndex('teams', 'org_id');
  pgm.dropTable('teams');
};
