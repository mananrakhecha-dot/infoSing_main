exports.up = (pgm) => {
  pgm.addColumn('document_folders', {
    parent_id: {
      type: 'uuid',
      references: '"document_folders"',
      onDelete: 'CASCADE',
      notNull: false,
    },
  });
};

exports.down = (pgm) => {
  pgm.dropColumn('document_folders', 'parent_id');
};
