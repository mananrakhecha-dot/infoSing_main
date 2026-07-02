exports.up = (pgm) => {
  pgm.addColumns('envelopes', {
    expires_at: { type: 'timestamptz', notNull: false },
  });
};

exports.down = (pgm) => {
  pgm.dropColumns('envelopes', ['expires_at']);
};
