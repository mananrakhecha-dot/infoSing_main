exports.up = (pgm) => {
  pgm.addColumns('users', {
    saved_signature_png: { type: 'text', notNull: false },
    saved_initials_png:  { type: 'text', notNull: false },
  });
};

exports.down = (pgm) => {
  pgm.dropColumns('users', ['saved_signature_png', 'saved_initials_png']);
};
