import crypto from "crypto";
import { query, withTransaction } from "../../db/pool";
import { AppError } from "../../middleware/errorHandler";
import { sendOrgInvitationEmail } from "../../jobs/emailService";

export type OrgRole = "account_admin" | "team_admin" | "member" | "viewer" | "billing_admin";

const INVITE_EXPIRY_MS = 48 * 60 * 60 * 1000; // 48 hours

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

// ── Organization ─────────────────────────────────────────────────────────────

export async function createOrganization(userId: string, name: string) {
  const existing = await query("SELECT org_id FROM users WHERE id=$1", [userId]);
  if (existing.rows[0]?.org_id) {
    throw new AppError("You are already part of an organization", 409);
  }

  const baseSlug = slugify(name);
  if (!baseSlug) {
    throw new AppError("Organization name must contain at least one letter or number", 400);
  }

  let slug = baseSlug;
  let attempt = 1;

  return withTransaction(async (txq) => {
    // Find a free slug inside the transaction to avoid TOCTOU races
    while (true) {
      const taken = await txq("SELECT id FROM organizations WHERE slug=$1", [slug]);
      if (taken.rows.length === 0) break;
      slug = `${baseSlug}-${attempt++}`;
    }

    const { rows: orgRows } = await txq(
      "INSERT INTO organizations (name, slug) VALUES ($1, $2) RETURNING *",
      [name.trim(), slug],
    );
    const org = orgRows[0];

    const { rows: teamRows } = await txq(
      "INSERT INTO teams (org_id, name) VALUES ($1, $2) RETURNING *",
      [org.id, "Default"],
    );
    const defaultTeam = teamRows[0];

    await txq(
      "UPDATE users SET org_id=$1, team_id=$2, org_role=$3, updated_at=now() WHERE id=$4",
      [org.id, defaultTeam.id, "account_admin", userId],
    );

    await logAdminEvent(txq, {
      orgId: org.id,
      actorId: userId,
      action: "org_created",
      metadata: { org_name: name, slug },
    });

    return { org, defaultTeam };
  });
}

export async function getOrganization(userId: string) {
  const { rows } = await query<any>(
    `SELECT o.*, u.org_role, u.team_id
       FROM organizations o
       JOIN users u ON u.org_id = o.id
      WHERE u.id = $1`,
    [userId],
  );
  return rows[0] || null;
}

// ── Teams ────────────────────────────────────────────────────────────────────

export async function createTeam(userId: string, name: string) {
  const { rows } = await query<any>(
    "SELECT org_id, org_role FROM users WHERE id=$1",
    [userId],
  );
  const user = rows[0];
  if (!user?.org_id) throw new AppError("You are not part of an organization", 403);
  if (user.org_role !== "account_admin") throw new AppError("Only Account Admins can create teams", 403);

  const { rows: teamRows } = await query<any>(
    "INSERT INTO teams (org_id, name) VALUES ($1, $2) RETURNING *",
    [user.org_id, name.trim()],
  );

  await logAdminEvent(query, {
    orgId: user.org_id,
    actorId: userId,
    action: "team_created",
    metadata: { team_name: name },
  });

  return teamRows[0];
}

export async function listTeams(userId: string) {
  const { rows: userRows } = await query<any>(
    "SELECT org_id FROM users WHERE id=$1",
    [userId],
  );
  const orgId = userRows[0]?.org_id;
  if (!orgId) throw new AppError("You are not part of an organization", 403);

  const { rows } = await query<any>(
    `SELECT t.*, COUNT(u.id)::int AS member_count
       FROM teams t
       LEFT JOIN users u ON u.team_id = t.id
      WHERE t.org_id = $1
      GROUP BY t.id
      ORDER BY t.created_at ASC`,
    [orgId],
  );
  return rows;
}

export async function renameTeam(userId: string, teamId: string, name: string) {
  const { rows } = await query<any>(
    "SELECT org_id, org_role, team_id FROM users WHERE id=$1",
    [userId],
  );
  const user = rows[0];
  if (!user?.org_id) throw new AppError("Not part of an organization", 403);
  if (!["account_admin", "team_admin"].includes(user.org_role)) {
    throw new AppError("Insufficient permissions", 403);
  }
  // team_admin can only rename their own team
  if (user.org_role === "team_admin" && user.team_id !== teamId) {
    throw new AppError("Team admins can only rename their own team", 403);
  }

  const { rows: teamRows } = await query<any>(
    "SELECT id, org_id FROM teams WHERE id=$1",
    [teamId],
  );
  if (!teamRows[0] || teamRows[0].org_id !== user.org_id) {
    throw new AppError("Team not found", 404);
  }

  await query("UPDATE teams SET name=$1 WHERE id=$2", [name.trim(), teamId]);

  await logAdminEvent(query, {
    orgId: user.org_id,
    actorId: userId,
    teamId,
    action: "team_renamed",
    metadata: { new_name: name },
  });
}

export async function getTeamMembers(userId: string, teamId: string) {
  const { rows: userRows } = await query<any>(
    "SELECT org_id, org_role FROM users WHERE id=$1",
    [userId],
  );
  const user = userRows[0];
  if (!user?.org_id) throw new AppError("Not part of an organization", 403);
  if (!["account_admin", "team_admin"].includes(user.org_role)) {
    throw new AppError("Insufficient permissions", 403);
  }

  const { rows: teamRows } = await query<any>(
    "SELECT id, org_id FROM teams WHERE id=$1",
    [teamId],
  );
  if (!teamRows[0] || teamRows[0].org_id !== user.org_id) {
    throw new AppError("Team not found", 404);
  }

  const { rows } = await query<any>(
    `SELECT u.id, u.email, u.full_name, u.org_role, u.created_at,
            t.name AS team_name, t.id AS team_id
       FROM users u
       LEFT JOIN teams t ON t.id = u.team_id
      WHERE u.team_id = $1
      ORDER BY u.full_name ASC`,
    [teamId],
  );
  return rows;
}

// ── Invitations ──────────────────────────────────────────────────────────────

export async function inviteUser(
  actorId: string,
  email: string,
  teamId: string,
  role: OrgRole,
) {
  const { rows } = await query<any>(
    "SELECT org_id, org_role, full_name FROM users WHERE id=$1",
    [actorId],
  );
  const actor = rows[0];
  if (!actor?.org_id) throw new AppError("Not part of an organization", 403);
  if (!["account_admin", "team_admin"].includes(actor.org_role)) {
    throw new AppError("Insufficient permissions to invite users", 403);
  }

  // Team Admins cannot assign account_admin or billing_admin
  if (actor.org_role === "team_admin" && ["account_admin", "billing_admin"].includes(role)) {
    throw new AppError("You do not have permission to assign this role. Contact your Account Admin.", 403);
  }

  // Validate team belongs to this org
  const { rows: teamRows } = await query<any>(
    "SELECT id, name FROM teams WHERE id=$1 AND org_id=$2",
    [teamId, actor.org_id],
  );
  if (!teamRows[0]) throw new AppError("Team not found", 404);

  // Check for existing pending invite
  const { rows: existing } = await query<any>(
    `SELECT id FROM org_invitations
      WHERE email=$1 AND org_id=$2 AND accepted_at IS NULL AND expires_at > now()`,
    [email.toLowerCase(), actor.org_id],
  );
  if (existing.length > 0) {
    throw new AppError("An active invitation already exists for this email", 409);
  }

  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + INVITE_EXPIRY_MS);

  const { rows: insertedRows } = await query<any>(
    `INSERT INTO org_invitations (org_id, team_id, email, role, token_hash, expires_at, invited_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [actor.org_id, teamId, email.toLowerCase(), role, tokenHash, expiresAt, actorId],
  );
  const inviteId = insertedRows[0]?.id;

  const { rows: orgRows } = await query<any>(
    "SELECT name FROM organizations WHERE id=$1",
    [actor.org_id],
  );

  await logAdminEvent(query, {
    orgId: actor.org_id,
    actorId,
    teamId,
    action: "user_invited",
    metadata: { email, role, team_name: teamRows[0].name },
  });

  // If invitee is already a user, emit a real-time in-app notification
  const { rows: existingUser } = await query<any>(
    "SELECT id FROM users WHERE email=$1",
    [email.toLowerCase()],
  );
  if (existingUser[0] && inviteId) {
    try {
      const { io } = await import("../../index");
      io.to(`dashboard:${existingUser[0].id}`).emit("notification:org_invite", {
        inviteId,
        orgName: orgRows[0].name,
        teamName: teamRows[0].name,
        inviterName: actor.full_name,
        role,
      });
    } catch { /* non-critical */ }
  }

  const inviteUrl = `${process.env.FRONTEND_URL}/accept-invite/${token}`;
  await sendOrgInvitationEmail(email, orgRows[0].name, teamRows[0].name, actor.full_name, role, inviteUrl);

  return { inviteUrl };
}

// ── Team envelopes (envelopes sent by members of the same team) ──────────────

export async function getTeamEnvelopes(userId: string) {
  const { rows: userRows } = await query<any>(
    "SELECT team_id, org_id FROM users WHERE id=$1",
    [userId],
  );
  const user = userRows[0];
  // Must belong to both a team and an org to see team envelopes
  if (!user?.team_id || !user?.org_id) return [];

  const { rows } = await query<any>(
    `SELECT e.id, e.subject, e.status, e.created_at, e.completed_at, e.updated_at,
            e.signing_mode, e.void_reason,
            u.id AS sender_id, u.full_name AS sender_name, u.email AS sender_email
       FROM envelopes e
       JOIN users u ON u.id = e.sender_id
      WHERE u.team_id = $1
        AND u.id != $2
        AND e.org_id = $3
      ORDER BY e.created_at DESC
      LIMIT 100`,
    [user.team_id, userId, user.org_id],
  );
  return rows;
}

// ── Pending invites for the logged-in user (by their email) ──────────────────

export async function getPendingInvitesForUser(userId: string) {
  const { rows: userRows } = await query<any>(
    "SELECT email FROM users WHERE id=$1",
    [userId],
  );
  if (!userRows[0]) return [];

  const { rows } = await query<any>(
    `SELECT i.id, i.role, i.expires_at,
            COALESCE(t.name, 'Deleted team') AS team_name, o.name AS org_name,
            u.full_name AS inviter_name
       FROM org_invitations i
       LEFT JOIN teams t ON t.id = i.team_id
       JOIN organizations o ON o.id = i.org_id
       LEFT JOIN users u ON u.id = i.invited_by
      WHERE i.email = $1
        AND i.accepted_at IS NULL
        AND i.expires_at > now()
      ORDER BY i.expires_at DESC`,
    [userRows[0].email.toLowerCase()],
  );
  return rows;
}

// ── Accept an invite by ID (authenticated — no token URL needed) ─────────────

export async function acceptInviteById(inviteId: string, userId: string) {
  const { rows: userRows } = await query<any>(
    "SELECT email, org_id FROM users WHERE id=$1",
    [userId],
  );
  const user = userRows[0];
  if (!user) throw new AppError("User not found", 404);
  if (user.org_id) throw new AppError("You are already part of an organization", 409);

  const { rows } = await query<any>(
    `SELECT i.*, t.name AS team_name, o.name AS org_name
       FROM org_invitations i
       JOIN teams t ON t.id = i.team_id
       JOIN organizations o ON o.id = i.org_id
      WHERE i.id = $1`,
    [inviteId],
  );
  const invite = rows[0];
  if (!invite) throw new AppError("Invitation not found", 404);
  if (invite.accepted_at) throw new AppError("Invitation already used", 409);
  if (new Date(invite.expires_at) < new Date()) throw new AppError("Invitation expired", 410);
  if (invite.email.toLowerCase() !== user.email.toLowerCase()) {
    throw new AppError("This invitation was sent to a different email address", 403);
  }

  await withTransaction(async (txq) => {
    await txq(
      "UPDATE users SET org_id=$1, team_id=$2, org_role=$3, updated_at=now() WHERE id=$4",
      [invite.org_id, invite.team_id, invite.role, userId],
    );
    await txq(
      "UPDATE org_invitations SET accepted_at=now() WHERE id=$1",
      [inviteId],
    );
    await logAdminEvent(txq, {
      orgId: invite.org_id,
      actorId: userId,
      teamId: invite.team_id,
      action: "invite_accepted",
      metadata: { email: invite.email, role: invite.role },
    });
  });

  return { orgName: invite.org_name, teamName: invite.team_name, role: invite.role };
}

// ── Decline an invite (delete it so admin can re-invite if needed) ───────────

export async function declineInvite(inviteId: string, userId: string) {
  const { rows: userRows } = await query<any>(
    "SELECT email FROM users WHERE id=$1",
    [userId],
  );
  if (!userRows[0]) throw new AppError("User not found", 404);

  const { rows } = await query<any>(
    "SELECT id, email FROM org_invitations WHERE id=$1 AND accepted_at IS NULL AND expires_at > now()",
    [inviteId],
  );
  if (!rows[0]) throw new AppError("Invitation not found or already expired", 404);
  if (rows[0].email.toLowerCase() !== userRows[0].email.toLowerCase()) {
    throw new AppError("Not your invitation", 403);
  }

  await query("DELETE FROM org_invitations WHERE id=$1", [inviteId]);
}

export async function acceptInvite(token: string, userId: string) {
  const tokenHash = hashToken(token);

  const { rows } = await query<any>(
    `SELECT i.*, t.name AS team_name, o.name AS org_name
       FROM org_invitations i
       JOIN teams t ON t.id = i.team_id
       JOIN organizations o ON o.id = i.org_id
      WHERE i.token_hash = $1`,
    [tokenHash],
  );
  const invite = rows[0];

  if (!invite) throw new AppError("Invalid or expired invitation", 404);
  if (invite.accepted_at) throw new AppError("This invitation has already been used", 409);
  if (new Date(invite.expires_at) < new Date()) throw new AppError("Invitation has expired", 410);

  const { rows: userRows } = await query<any>(
    "SELECT email, org_id FROM users WHERE id=$1",
    [userId],
  );
  const user = userRows[0];
  if (!user) throw new AppError("User not found", 404);
  if (user.email.toLowerCase() !== invite.email.toLowerCase()) {
    throw new AppError("This invitation was sent to a different email address", 403);
  }
  if (user.org_id) throw new AppError("You are already part of an organization", 409);

  await withTransaction(async (txq) => {
    await txq(
      "UPDATE users SET org_id=$1, team_id=$2, org_role=$3, updated_at=now() WHERE id=$4",
      [invite.org_id, invite.team_id, invite.role, userId],
    );
    await txq(
      "UPDATE org_invitations SET accepted_at=now() WHERE token_hash=$1",
      [tokenHash],
    );
    await logAdminEvent(txq, {
      orgId: invite.org_id,
      actorId: userId,
      teamId: invite.team_id,
      action: "invite_accepted",
      metadata: { email: invite.email, role: invite.role },
    });
  });

  return { orgName: invite.org_name, teamName: invite.team_name, role: invite.role };
}

export async function getInvitePreview(token: string) {
  const tokenHash = hashToken(token);
  const { rows } = await query<any>(
    `SELECT i.email, i.role, i.expires_at, i.accepted_at,
            t.name AS team_name, o.name AS org_name
       FROM org_invitations i
       JOIN teams t ON t.id = i.team_id
       JOIN organizations o ON o.id = i.org_id
      WHERE i.token_hash = $1`,
    [tokenHash],
  );
  if (!rows[0]) throw new AppError("Invalid or expired invitation", 404);
  return rows[0];
}

// ── Member management ────────────────────────────────────────────────────────

export async function changeRole(actorId: string, targetUserId: string, newRole: OrgRole) {
  const { rows } = await query<any>(
    "SELECT org_id, org_role FROM users WHERE id=$1",
    [actorId],
  );
  const actor = rows[0];
  if (!actor?.org_id) throw new AppError("Not part of an organization", 403);
  if (!["account_admin", "team_admin"].includes(actor.org_role)) {
    throw new AppError("Insufficient permissions", 403);
  }
  if (actor.org_role === "team_admin" && ["account_admin", "billing_admin"].includes(newRole)) {
    throw new AppError("You do not have permission to assign this role. Contact your Account Admin.", 403);
  }
  if (actorId === targetUserId) throw new AppError("You cannot change your own role", 400);

  const { rows: targetRows } = await query<any>(
    "SELECT org_id, org_role, full_name, email FROM users WHERE id=$1",
    [targetUserId],
  );
  const target = targetRows[0];
  if (!target || target.org_id !== actor.org_id) {
    throw new AppError("User not found in your organization", 404);
  }

  const oldRole = target.org_role;
  await query("UPDATE users SET org_role=$1, updated_at=now() WHERE id=$2", [newRole, targetUserId]);

  await logAdminEvent(query, {
    orgId: actor.org_id,
    actorId,
    targetUserId,
    action: "role_changed",
    metadata: { old_role: oldRole, new_role: newRole, target_email: target.email },
  });
}

export async function removeMember(actorId: string, targetUserId: string) {
  const { rows } = await query<any>(
    "SELECT org_id, org_role FROM users WHERE id=$1",
    [actorId],
  );
  const actor = rows[0];
  if (!actor?.org_id) throw new AppError("Not part of an organization", 403);
  if (!["account_admin", "team_admin"].includes(actor.org_role)) {
    throw new AppError("Insufficient permissions", 403);
  }
  if (actorId === targetUserId) throw new AppError("You cannot remove yourself", 400);

  const { rows: targetRows } = await query<any>(
    "SELECT org_id, org_role, email FROM users WHERE id=$1",
    [targetUserId],
  );
  const target = targetRows[0];
  if (!target || target.org_id !== actor.org_id) {
    throw new AppError("User not found in your organization", 404);
  }
  if (target.org_role === "account_admin") {
    throw new AppError("Account Admins cannot be removed this way", 403);
  }

  await query(
    "UPDATE users SET org_id=NULL, team_id=NULL, org_role=NULL, updated_at=now() WHERE id=$1",
    [targetUserId],
  );

  await logAdminEvent(query, {
    orgId: actor.org_id,
    actorId,
    targetUserId,
    action: "member_removed",
    metadata: { target_email: target.email },
  });
}

// ── All org users ─────────────────────────────────────────────────────────────

export async function listOrgUsers(userId: string) {
  const { rows: userRows } = await query<any>(
    "SELECT org_id, org_role FROM users WHERE id=$1",
    [userId],
  );
  const user = userRows[0];
  if (!user?.org_id) throw new AppError("Not part of an organization", 403);
  if (!["account_admin", "team_admin"].includes(user.org_role)) {
    throw new AppError("Insufficient permissions", 403);
  }

  const { rows } = await query<any>(
    `SELECT u.id, u.email, u.full_name, u.org_role, t.name AS team_name, t.id AS team_id
       FROM users u
       LEFT JOIN teams t ON t.id = u.team_id
      WHERE u.org_id = $1
      ORDER BY u.full_name ASC`,
    [user.org_id],
  );
  return rows;
}

// ── Admin activity log ────────────────────────────────────────────────────────

export async function getAdminActivity(userId: string) {
  const { rows: userRows } = await query<any>(
    "SELECT org_id, org_role FROM users WHERE id=$1",
    [userId],
  );
  const user = userRows[0];
  if (!user?.org_id) throw new AppError("Not part of an organization", 403);
  if (user.org_role !== "account_admin") {
    throw new AppError("Only Account Admins can view admin activity", 403);
  }

  const { rows } = await query<any>(
    `SELECT a.*,
            actor.full_name AS actor_name, actor.email AS actor_email,
            target.full_name AS target_name, target.email AS target_email,
            t.name AS team_name
       FROM admin_audit_events a
       LEFT JOIN users actor ON actor.id = a.actor_id
       LEFT JOIN users target ON target.id = a.target_user_id
       LEFT JOIN teams t ON t.id = a.team_id
      WHERE a.org_id = $1
      ORDER BY a.created_at DESC
      LIMIT 200`,
    [user.org_id],
  );
  return rows;
}

// ── Transfer ownership ────────────────────────────────────────────────────────

export async function transferOwnership(actorId: string, targetUserId: string) {
  const { rows } = await query<any>(
    "SELECT org_id, org_role, full_name, email FROM users WHERE id=$1",
    [actorId],
  );
  const actor = rows[0];
  if (!actor?.org_id) throw new AppError("Not part of an organization", 403);
  if (actor.org_role !== "account_admin") {
    throw new AppError("Only the Account Admin can transfer ownership", 403);
  }
  if (actorId === targetUserId) throw new AppError("You are already the owner", 400);

  const { rows: targetRows } = await query<any>(
    "SELECT org_id, org_role, full_name, email FROM users WHERE id=$1",
    [targetUserId],
  );
  const target = targetRows[0];
  if (!target || target.org_id !== actor.org_id) {
    throw new AppError("User not found in your organization", 404);
  }

  await withTransaction(async (txq) => {
    // Promote target to account_admin
    await txq(
      "UPDATE users SET org_role='account_admin', updated_at=now() WHERE id=$1",
      [targetUserId],
    );
    // Demote current admin to team_admin
    await txq(
      "UPDATE users SET org_role='team_admin', updated_at=now() WHERE id=$1",
      [actorId],
    );
    await logAdminEvent(txq, {
      orgId: actor.org_id,
      actorId,
      targetUserId,
      action: "ownership_transferred",
      metadata: {
        from_email: actor.email,
        to_email: target.email,
        to_name: target.full_name,
      },
    });
  });
}

// ── Internal helper ───────────────────────────────────────────────────────────

async function logAdminEvent(
  txq: any,
  opts: {
    orgId: string;
    actorId: string;
    targetUserId?: string;
    teamId?: string;
    action: string;
    metadata?: Record<string, any>;
  },
) {
  await txq(
    `INSERT INTO admin_audit_events (org_id, actor_id, target_user_id, team_id, action, metadata)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      opts.orgId,
      opts.actorId,
      opts.targetUserId || null,
      opts.teamId || null,
      opts.action,
      JSON.stringify(opts.metadata || {}),
    ],
  );
}
