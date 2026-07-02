exports.up = (pgm) => {
  pgm.addColumn('envelopes', {
    org_id: {
      type: 'uuid',
      references: '"organizations"',
      onDelete: 'SET NULL',
    },
  });
  pgm.addIndex('envelopes', 'org_id');
};

exports.down = (pgm) => {
  pgm.dropIndex('envelopes', 'org_id');
  pgm.dropColumn('envelopes', 'org_id');
};
