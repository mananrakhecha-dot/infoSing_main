/* eslint-disable camelcase */
exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.addColumns('envelope_recipients', {
    recipient_type: {
      type: 'VARCHAR(10)',
      notNull: true,
      default: "'SIGNER'",
    },
  });
};

exports.down = (pgm) => {
  pgm.dropColumns('envelope_recipients', ['recipient_type']);
};
