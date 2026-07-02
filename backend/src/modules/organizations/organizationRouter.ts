import { Router, Request, Response, NextFunction } from "express";
import { requireAuth } from "../../middleware/auth";
import {
  createOrganization,
  getOrganization,
  createTeam,
  listTeams,
  renameTeam,
  getTeamMembers,
  inviteUser,
  acceptInvite,
  acceptInviteById,
  declineInvite,
  getPendingInvitesForUser,
  getInvitePreview,
  changeRole,
  removeMember,
  transferOwnership,
  listOrgUsers,
  getAdminActivity,
  getTeamEnvelopes,
  OrgRole,
} from "./organizationService";

const router = Router();

// ── Organization ──────────────────────────────────────────────────────────────

router.post(
  "/create",
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { name } = req.body;
      if (!name?.trim()) {
        res.status(400).json({ error: "Organization name is required" });
        return;
      }
      const result = await createOrganization(req.user!.userId, name);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  "/",
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const org = await getOrganization(req.user!.userId);
      res.json(org);
    } catch (err) {
      next(err);
    }
  },
);

// ── Teams ─────────────────────────────────────────────────────────────────────

router.post(
  "/teams",
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { name } = req.body;
      if (!name?.trim()) {
        res.status(400).json({ error: "Team name is required" });
        return;
      }
      const team = await createTeam(req.user!.userId, name);
      res.status(201).json(team);
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  "/teams",
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const teams = await listTeams(req.user!.userId);
      res.json(teams);
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  "/teams/:teamId",
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { name } = req.body;
      if (!name?.trim()) {
        res.status(400).json({ error: "Team name is required" });
        return;
      }
      await renameTeam(req.user!.userId, req.params.teamId, name);
      res.json({ message: "Team renamed" });
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  "/teams/:teamId/members",
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const members = await getTeamMembers(req.user!.userId, req.params.teamId);
      res.json(members);
    } catch (err) {
      next(err);
    }
  },
);

// ── Users (org-wide list) ─────────────────────────────────────────────────────

router.get(
  "/users",
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const users = await listOrgUsers(req.user!.userId);
      res.json(users);
    } catch (err) {
      next(err);
    }
  },
);

// ── Invitations ───────────────────────────────────────────────────────────────

router.post(
  "/invite",
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { email, team_id, role } = req.body;
      if (!email || !team_id || !role) {
        res.status(400).json({ error: "email, team_id, and role are required" });
        return;
      }
      const validRoles: OrgRole[] = ["account_admin", "team_admin", "member", "viewer", "billing_admin"];
      if (!validRoles.includes(role)) {
        res.status(400).json({ error: "Invalid role" });
        return;
      }
      const result = await inviteUser(req.user!.userId, email, team_id, role);
      res.status(201).json({ message: "Invitation sent", ...result });
    } catch (err) {
      next(err);
    }
  },
);

// Public — preview invite details before accepting
router.get(
  "/invite/:token",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const preview = await getInvitePreview(req.params.token);
      res.json(preview);
    } catch (err) {
      next(err);
    }
  },
);

// Requires auth — must be logged in to accept
router.post(
  "/invite/:token/accept",
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await acceptInvite(req.params.token, req.user!.userId);
      res.json({ message: "Invitation accepted", ...result });
    } catch (err) {
      next(err);
    }
  },
);

// Pending invites for the logged-in user
router.get(
  "/my-invites",
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const invites = await getPendingInvitesForUser(req.user!.userId);
      res.json(invites);
    } catch (err) { next(err); }
  },
);

// Accept by invite ID (in-app, no token URL required)
router.post(
  "/invite-by-id/:inviteId/accept",
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await acceptInviteById(req.params.inviteId, req.user!.userId);
      res.json({ message: "Invitation accepted", ...result });
    } catch (err) { next(err); }
  },
);

// Decline invite
router.post(
  "/invite-by-id/:inviteId/decline",
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await declineInvite(req.params.inviteId, req.user!.userId);
      res.json({ message: "Invitation declined" });
    } catch (err) { next(err); }
  },
);

// ── Role & membership management ──────────────────────────────────────────────

router.patch(
  "/members/:userId/role",
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { role } = req.body;
      if (!role) {
        res.status(400).json({ error: "role is required" });
        return;
      }
      await changeRole(req.user!.userId, req.params.userId, role as OrgRole);
      res.json({ message: "Role updated" });
    } catch (err) {
      next(err);
    }
  },
);

router.delete(
  "/members/:userId",
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await removeMember(req.user!.userId, req.params.userId);
      res.json({ message: "Member removed" });
    } catch (err) {
      next(err);
    }
  },
);

// Transfer org ownership to another member
router.post(
  "/transfer-ownership",
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { target_user_id } = req.body;
      if (!target_user_id) {
        res.status(400).json({ error: "target_user_id is required" });
        return;
      }
      await transferOwnership(req.user!.userId, target_user_id);
      res.json({ message: "Ownership transferred" });
    } catch (err) {
      next(err);
    }
  },
);

// ── Team envelopes ────────────────────────────────────────────────────────────

router.get(
  "/team-envelopes",
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const envelopes = await getTeamEnvelopes(req.user!.userId);
      res.json(envelopes);
    } catch (err) { next(err); }
  },
);

// ── Admin activity log ────────────────────────────────────────────────────────

router.get(
  "/admin-activity",
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const events = await getAdminActivity(req.user!.userId);
      res.json(events);
    } catch (err) {
      next(err);
    }
  },
);

export default router;
