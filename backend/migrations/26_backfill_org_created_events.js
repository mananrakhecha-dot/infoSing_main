exports.up = (pgm) => {
  // Insert a retroactive org_created event for every existing organization
  // that was created before event logging was added.  The account_admin is
  // treated as the actor (they created the org).  Uses ON CONFLICT DO NOTHING
  // via a WHERE NOT EXISTS guard so re-running is safe.
  pgm.sql(`
    INSERT INTO admin_audit_events (org_id, actor_id, action, metadata)
    SELECT
      o.id,
      u.id,
      'org_created',
      jsonb_build_object(
        'org_name', o.name,
        'slug',     o.slug,
        'note',     'retroactive backfill'
      )
    FROM organizations o
    JOIN users u
      ON u.org_id   = o.id
     AND u.org_role = 'account_admin'
    WHERE NOT EXISTS (
      SELECT 1
      FROM admin_audit_events a
      WHERE a.org_id = o.id
        AND a.action = 'org_created'
    )
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DELETE FROM admin_audit_events
    WHERE action = 'org_created'
      AND metadata->>'note' = 'retroactive backfill'
  `);
};
