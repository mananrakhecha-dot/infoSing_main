import api from "./client";

export type OrgRole = "account_admin" | "team_admin" | "member" | "viewer" | "billing_admin";

export interface Organization {
  id: string;
  name: string;
  slug: string;
  org_role: OrgRole;
  team_id: string;
  created_at: string;
}

export interface Team {
  id: string;
  org_id: string;
  name: string;
  member_count: number;
  created_at: string;
}

export interface OrgUser {
  id: string;
  email: string;
  full_name: string;
  org_role: OrgRole;
  team_name: string;
  team_id: string;
}

export interface AdminEvent {
  id: string;
  action: string;
  actor_name: string;
  actor_email: string;
  target_name?: string;
  target_email?: string;
  team_name?: string;
  metadata: Record<string, any>;
  created_at: string;
}

export interface InvitePreview {
  email: string;
  role: OrgRole;
  expires_at: string;
  accepted_at: string | null;
  team_name: string;
  org_name: string;
}

export interface PendingInvite {
  id: string;
  role: OrgRole;
  expires_at: string;
  team_name: string;
  org_name: string;
  inviter_name: string;
}

export interface TeamEnvelope {
  id: string;
  subject: string;
  status: string;
  created_at: string;
  completed_at: string | null;
  updated_at: string;
  signing_mode: string;
  void_reason: string | null;
  sender_id: string;
  sender_name: string;
  sender_email: string;
}

export const orgApi = {
  createOrg: (name: string) =>
    api.post("/org/create", { name }).then(r => r.data),

  getOrg: () =>
    api.get<Organization>("/org").then(r => r.data),

  // Teams
  createTeam: (name: string) =>
    api.post<Team>("/org/teams", { name }).then(r => r.data),

  listTeams: () =>
    api.get<Team[]>("/org/teams").then(r => r.data),

  renameTeam: (teamId: string, name: string) =>
    api.patch(`/org/teams/${teamId}`, { name }).then(r => r.data),

  getTeamMembers: (teamId: string) =>
    api.get<OrgUser[]>(`/org/teams/${teamId}/members`).then(r => r.data),

  // Users
  listOrgUsers: () =>
    api.get<OrgUser[]>("/org/users").then(r => r.data),

  // Invitations
  invite: (email: string, teamId: string, role: OrgRole) =>
    api.post("/org/invite", { email, team_id: teamId, role }).then(r => r.data),

  getInvitePreview: (token: string) =>
    api.get<InvitePreview>(`/org/invite/${token}`).then(r => r.data),

  acceptInvite: (token: string) =>
    api.post(`/org/invite/${token}/accept`).then(r => r.data),

  // Member management
  changeRole: (userId: string, role: OrgRole) =>
    api.patch(`/org/members/${userId}/role`, { role }).then(r => r.data),

  removeMember: (userId: string) =>
    api.delete(`/org/members/${userId}`).then(r => r.data),

  // Admin activity
  getAdminActivity: () =>
    api.get<AdminEvent[]>("/org/admin-activity").then(r => r.data),

  // My pending invites (for notification bell)
  getPendingInvites: () =>
    api.get<PendingInvite[]>("/org/my-invites").then(r => r.data),

  acceptInviteById: (inviteId: string) =>
    api.post(`/org/invite-by-id/${inviteId}/accept`).then(r => r.data),

  declineInviteById: (inviteId: string) =>
    api.post(`/org/invite-by-id/${inviteId}/decline`).then(r => r.data),

  getTeamEnvelopes: () =>
    api.get<TeamEnvelope[]>("/org/team-envelopes").then(r => r.data),

  transferOwnership: (targetUserId: string) =>
    api.post("/org/transfer-ownership", { target_user_id: targetUserId }).then(r => r.data),
};
