/* eslint-disable camelcase */
exports.shorthands = undefined;

exports.up = (pgm) => {
  // Allow NULL so Google OAuth users don't need a password
  pgm.alterColumn('users', 'password_hash', { type: 'text', notNull: false });
  // Store Google subject ID to prevent duplicate accounts
  pgm.addColumn('users', {
    google_id: { type: 'varchar(128)', unique: true },
  });
};

exports.down = (pgm) => {
  pgm.dropColumn('users', 'google_id');
  pgm.alterColumn('users', 'password_hash', { type: 'text', notNull: true });
};
