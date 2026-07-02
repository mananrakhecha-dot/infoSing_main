import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search, Plus, MoreVertical, Pencil, Check, X,
  Users, UserPlus, ChevronDown, Trash2, AlertCircle, Building2,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import { orgApi, OrgUser, OrgRole, Team } from '../api/org';
import { useAuth } from '../hooks/useAuth';
import toast from 'react-hot-toast';

const ROLE_LABELS: Record<OrgRole, string> = {
  account_admin: 'Account Admin',
  team_admin:    'Team Admin',
  member:        'Member',
  viewer:        'Viewer',
  billing_admin: 'Billing Admin',
};

const ROLE_COLORS: Record<OrgRole, string> = {
  account_admin: 'bg-purple-50 text-purple-700 border-purple-200',
  team_admin:    'bg-brand-50 text-brand-700 border-brand-200',
  member:        'bg-gray-50 text-gray-600 border-gray-200',
  viewer:        'bg-amber-50 text-amber-700 border-amber-200',
  billing_admin: 'bg-blue-50 text-blue-700 border-blue-200',
};

const ASSIGNABLE_ROLES: OrgRole[] = ['team_admin', 'member', 'viewer'];
const ADMIN_ASSIGNABLE_ROLES: OrgRole[] = ['account_admin', 'team_admin', 'member', 'viewer', 'billing_admin'];

function Avatar({ name }: { name: string }) {
  const initials = name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
  return (
    <div className="w-8 h-8 rounded-full bg-brand-100 text-brand-700 flex items-center justify-center text-xs font-bold flex-shrink-0">
      {initials}
    </div>
  );
}

function TeamAvatar({ name }: { name: string }) {
  const letter = name[0]?.toUpperCase() || '?';
  const colors = [
    'bg-purple-500', 'bg-brand-600', 'bg-amber-500',
    'bg-blue-500', 'bg-rose-500', 'bg-teal-500',
  ];
  const color = colors[name.charCodeAt(0) % colors.length];
  return (
    <div className={`w-9 h-9 rounded-xl ${color} text-white flex items-center justify-center text-sm font-bold flex-shrink-0`}>
      {letter}
    </div>
  );
}

// ── Confirm Remove Modal ──────────────────────────────────────────────────────
function ConfirmRemoveModal({
  user: target,
  onConfirm,
  onClose,
}: {
  user: OrgUser;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(false);

  const handle = async () => {
    setLoading(true);
    try { await onConfirm(); onClose(); }
    finally { setLoading(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose} />
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="relative bg-white rounded-2xl shadow-xl border border-gray-100 w-full max-w-sm z-10 p-6"
      >
        <div className="flex items-start gap-4 mb-5">
          <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center flex-shrink-0">
            <Trash2 className="w-5 h-5 text-red-500" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-gray-900">Remove member</h2>
            <p className="text-sm text-gray-500 mt-1">
              Remove <span className="font-medium text-gray-800">{target.full_name}</span> from the organization?
              They will lose access immediately.
            </p>
          </div>
        </div>
        <div className="flex gap-3">
          <button onClick={onClose} disabled={loading} className="btn-secondary flex-1">Cancel</button>
          <button onClick={handle} disabled={loading} className="btn-danger flex-1">
            {loading ? 'Removing…' : 'Remove'}
          </button>
        </div>
      </motion.div>
    </div>
  );
}

// ── Invite to Team Modal ──────────────────────────────────────────────────────
function InviteToTeamModal({
  team,
  myRole,
  onClose,
  onInvited,
}: {
  team: Team;
  myRole: OrgRole;
  onClose: () => void;
  onInvited: () => void;
}) {
  const [email, setEmail]     = useState('');
  const [role, setRole]       = useState<OrgRole>('member');
  const [loading, setLoading] = useState(false);

  const roles = myRole === 'account_admin' ? ADMIN_ASSIGNABLE_ROLES : ASSIGNABLE_ROLES;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setLoading(true);
    try {
      await orgApi.invite(email.trim().toLowerCase(), team.id, role);
      toast.success(`Invitation sent to ${email}`);
      onInvited();
      onClose();
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to send invitation');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose} />
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="relative bg-white rounded-2xl shadow-xl border border-gray-100 w-full max-w-md z-10"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div>
            <h2 className="text-base font-semibold text-gray-900">Invite to {team.name}</h2>
            <p className="text-xs text-gray-400 mt-0.5">An email invitation will be sent</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="label mb-1.5 block">Email address</label>
            <input
              className="input w-full"
              type="email"
              placeholder="colleague@company.com"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
              autoFocus
            />
          </div>
          <div>
            <label className="label mb-1.5 block">Role</label>
            <div className="relative">
              <select
                className="input w-full appearance-none pr-8"
                value={role}
                onChange={e => setRole(e.target.value as OrgRole)}
              >
                {roles.map(r => (
                  <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                ))}
              </select>
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
            </div>
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary flex-1 py-2.5 justify-center">
              Cancel
            </button>
            <motion.button
              type="submit"
              disabled={loading || !email.trim()}
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.98 }}
              className="btn-primary flex-1 py-2.5 justify-center"
            >
              {loading
                ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Sending…</>
                : 'Send invitation'
              }
            </motion.button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}

// ── Add Team Modal ─────────────────────────────────────────────────────────────
function AddTeamModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (team: Team) => void;
}) {
  const [name, setName]       = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setLoading(true);
    try {
      const team = await orgApi.createTeam(name.trim());
      toast.success(`Team "${name}" created`);
      onCreated(team);
      onClose();
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to create team');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose} />
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="relative bg-white rounded-2xl shadow-xl border border-gray-100 w-full max-w-sm z-10"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h2 className="text-base font-semibold text-gray-900">Add team</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="label mb-1.5 block">Team name</label>
            <input
              className="input w-full"
              placeholder="e.g. Legal, Finance, HR"
              value={name}
              onChange={e => setName(e.target.value)}
              required
              autoFocus
            />
          </div>
          <div className="flex gap-3">
            <button type="button" onClick={onClose} className="btn-secondary flex-1 py-2.5 justify-center">
              Cancel
            </button>
            <motion.button
              type="submit"
              disabled={loading || !name.trim()}
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.98 }}
              className="btn-primary flex-1 py-2.5 justify-center"
            >
              {loading
                ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Creating…</>
                : 'Create team'
              }
            </motion.button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export function SettingsTeams() {
  const { user } = useAuth();

  const [teams, setTeams]               = useState<Team[]>([]);
  const [selectedTeam, setSelectedTeam] = useState<Team | null>(null);
  const [members, setMembers]           = useState<OrgUser[]>([]);
  const [myRole, setMyRole]             = useState<OrgRole | null>(null);
  const [teamSearch, setTeamSearch]     = useState('');
  const [memberSearch, setMemberSearch] = useState('');
  const [loading, setLoading]           = useState(true);
  const [membersLoading, setMembersLoading] = useState(false);
  const [accessDenied, setAccessDenied] = useState(false);

  const [editingName, setEditingName]   = useState(false);
  const [nameInput, setNameInput]       = useState('');
  const [renamingTeam, setRenamingTeam] = useState(false);

  const [showAddTeam, setShowAddTeam]   = useState(false);
  const [showInvite, setShowInvite]     = useState(false);
  const [changingRole, setChangingRole] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<OrgUser | null>(null);

  // Load teams and org role on mount
  useEffect(() => {
    const init = async () => {
      try {
        const orgData = await orgApi.getOrg();
        if (!orgData) { setLoading(false); return; }
        setMyRole(orgData.org_role);

        if (!['account_admin', 'team_admin'].includes(orgData.org_role)) {
          setAccessDenied(true);
          setLoading(false);
          return;
        }

        const teamsData = await orgApi.listTeams();
        setTeams(teamsData);
        if (teamsData.length > 0) setSelectedTeam(teamsData[0]);
      } catch {
        toast.error('Failed to load teams');
      } finally {
        setLoading(false);
      }
    };
    init();
  }, []);

  // Load members when selected team changes
  useEffect(() => {
    if (!selectedTeam) return;
    setMembersLoading(true);
    setMemberSearch('');
    orgApi.getTeamMembers(selectedTeam.id)
      .then(setMembers)
      .catch(() => toast.error('Failed to load team members'))
      .finally(() => setMembersLoading(false));
  }, [selectedTeam]);

  const handleSelectTeam = (team: Team) => {
    setSelectedTeam(team);
    setEditingName(false);
  };

  const handleStartRename = () => {
    if (!selectedTeam) return;
    setNameInput(selectedTeam.name);
    setEditingName(true);
  };

  const handleRename = async () => {
    if (!selectedTeam || !nameInput.trim() || nameInput.trim() === selectedTeam.name) {
      setEditingName(false);
      return;
    }
    setRenamingTeam(true);
    try {
      await orgApi.renameTeam(selectedTeam.id, nameInput.trim());
      const updated = { ...selectedTeam, name: nameInput.trim() };
      setSelectedTeam(updated);
      setTeams(prev => prev.map(t => t.id === selectedTeam.id ? updated : t));
      toast.success('Team renamed');
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to rename team');
    } finally {
      setRenamingTeam(false);
      setEditingName(false);
    }
  };

  const handleRoleChange = async (userId: string, newRole: OrgRole) => {
    setChangingRole(userId);
    try {
      await orgApi.changeRole(userId, newRole);
      toast.success('Role updated');
      setMembers(prev => prev.map(m => m.id === userId ? { ...m, org_role: newRole } : m));
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to update role');
    } finally {
      setChangingRole(null);
    }
  };

  const handleRemoveMember = async (target: OrgUser) => {
    await orgApi.removeMember(target.id);
    toast.success(`${target.full_name} removed`);
    setMembers(prev => prev.filter(m => m.id !== target.id));
    setTeams(prev => prev.map(t =>
      t.id === selectedTeam?.id ? { ...t, member_count: t.member_count - 1 } : t
    ));
    if (selectedTeam) setSelectedTeam(t => t ? { ...t, member_count: t.member_count - 1 } : t);
  };

  const canManage = myRole === 'account_admin' || myRole === 'team_admin';
  const availableRoles = myRole === 'account_admin' ? ADMIN_ASSIGNABLE_ROLES : ASSIGNABLE_ROLES;

  const filteredTeams   = teams.filter(t => t.name.toLowerCase().includes(teamSearch.toLowerCase()));
  const filteredMembers = members.filter(m =>
    m.full_name.toLowerCase().includes(memberSearch.toLowerCase()) ||
    m.email.toLowerCase().includes(memberSearch.toLowerCase())
  );

  // ── Access denied ────────────────────────────────────────────────────────────
  if (!loading && accessDenied) {
    return (
      <Layout>
        <div className="flex flex-col items-center justify-center h-96 text-center">
          <div className="w-16 h-16 bg-red-50 rounded-full flex items-center justify-center mb-4">
            <AlertCircle className="w-8 h-8 text-red-400" />
          </div>
          <h2 className="text-lg font-semibold text-gray-900 mb-2">Access restricted</h2>
          <p className="text-gray-500 text-sm max-w-xs">
            Only Account Admins and Team Admins can manage teams.
          </p>
        </div>
      </Layout>
    );
  }

  // ── No org ───────────────────────────────────────────────────────────────────
  if (!loading && myRole === null) {
    return (
      <Layout>
        <div className="flex flex-col items-center justify-center h-96 text-center">
          <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mb-4">
            <Building2 className="w-8 h-8 text-gray-400" />
          </div>
          <h2 className="text-lg font-semibold text-gray-900 mb-2">No organization</h2>
          <p className="text-gray-500 text-sm max-w-xs">
            You are not part of an organization yet.
          </p>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-6xl mx-auto px-6 py-8">

        {/* Page header */}
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900">Teams</h1>
          <div className="h-0.5 w-12 bg-brand-500 rounded mt-1" />
        </div>

        {loading ? (
          <div className="grid grid-cols-[280px_1fr] gap-6">
            <div className="space-y-2">
              {[1,2,3].map(i => <div key={i} className="skeleton h-14 rounded-xl" />)}
            </div>
            <div className="skeleton h-64 rounded-2xl" />
          </div>
        ) : (
          <div className="grid grid-cols-[280px_1fr] gap-6 items-start">

            {/* ── Left panel — team list ─────────────────────────────────────── */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
              {/* Search + Add */}
              <div className="p-3 border-b border-gray-100 space-y-2">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                  <input
                    className="w-full pl-8 pr-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-400"
                    placeholder="Search teams…"
                    value={teamSearch}
                    onChange={e => setTeamSearch(e.target.value)}
                  />
                </div>
                {myRole === 'account_admin' && (
                  <button
                    onClick={() => setShowAddTeam(true)}
                    className="w-full flex items-center justify-center gap-1.5 text-sm font-medium text-brand-600 hover:text-brand-700 border border-brand-200 hover:border-brand-300 rounded-lg py-2 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add team
                  </button>
                )}
              </div>

              {/* Team list */}
              <div className="divide-y divide-gray-50 max-h-[calc(100vh-280px)] overflow-y-auto">
                {filteredTeams.length === 0 ? (
                  <p className="text-sm text-gray-400 text-center py-8">No teams found</p>
                ) : filteredTeams.map(team => (
                  <button
                    key={team.id}
                    onClick={() => handleSelectTeam(team)}
                    className={`w-full flex items-center gap-3 px-3 py-3 text-left transition-colors ${
                      selectedTeam?.id === team.id
                        ? 'bg-brand-50 border-r-2 border-brand-500'
                        : 'hover:bg-gray-50'
                    }`}
                  >
                    <TeamAvatar name={team.name} />
                    <div className="min-w-0">
                      <p className={`text-sm font-medium truncate ${selectedTeam?.id === team.id ? 'text-brand-700' : 'text-gray-900'}`}>
                        {team.name}
                      </p>
                      <p className="text-xs text-gray-400">{team.member_count} member{team.member_count !== 1 ? 's' : ''}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* ── Right panel — team detail ──────────────────────────────────── */}
            {selectedTeam ? (
              <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                {/* Team header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
                  <div className="flex items-center gap-3">
                    <TeamAvatar name={selectedTeam.name} />
                    <div>
                      {editingName ? (
                        <div className="flex items-center gap-2">
                          <input
                            className="text-base font-semibold text-gray-900 border border-brand-300 rounded-lg px-2 py-0.5 focus:outline-none focus:ring-2 focus:ring-brand-500/20 w-48"
                            value={nameInput}
                            onChange={e => setNameInput(e.target.value)}
                            autoFocus
                            onKeyDown={e => { if (e.key === 'Enter') handleRename(); if (e.key === 'Escape') setEditingName(false); }}
                          />
                          <button
                            onClick={handleRename}
                            disabled={renamingTeam}
                            className="p-1 rounded text-brand-600 hover:bg-brand-50 transition-colors"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => setEditingName(false)}
                            className="p-1 rounded text-gray-400 hover:bg-gray-100 transition-colors"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <h2 className="text-base font-semibold text-gray-900">{selectedTeam.name}</h2>
                          {canManage && (
                            <button
                              onClick={handleStartRename}
                              className="p-1 rounded text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
                              title="Rename team"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                      <p className="text-xs text-gray-400">{selectedTeam.member_count} member{selectedTeam.member_count !== 1 ? 's' : ''}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Member search */}
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                      <input
                        className="input pl-8 w-44 py-2 text-sm"
                        placeholder="Search users…"
                        value={memberSearch}
                        onChange={e => setMemberSearch(e.target.value)}
                      />
                    </div>
                    {/* Invite button */}
                    {canManage && (
                      <motion.button
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => setShowInvite(true)}
                        className="btn-primary py-2 px-3 text-sm"
                      >
                        <UserPlus className="w-4 h-4" />
                        Invite users
                      </motion.button>
                    )}
                  </div>
                </div>

                {/* Members table */}
                {membersLoading ? (
                  <div className="p-6 space-y-3">
                    {[1,2,3].map(i => <div key={i} className="skeleton h-12 rounded-lg" />)}
                  </div>
                ) : filteredMembers.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-16 text-center">
                    <Users className="w-8 h-8 text-gray-300 mb-3" />
                    <p className="text-gray-500 text-sm">
                      {memberSearch ? 'No members match your search.' : 'No members in this team yet.'}
                    </p>
                    {canManage && !memberSearch && (
                      <button
                        onClick={() => setShowInvite(true)}
                        className="mt-3 text-sm text-brand-600 hover:text-brand-700 font-medium"
                      >
                        + Invite someone
                      </button>
                    )}
                  </div>
                ) : (
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-gray-100 bg-gray-50/50">
                        <th className="text-left px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Name</th>
                        <th className="text-left px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Email</th>
                        <th className="text-left px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Role</th>
                        {canManage && <th className="px-6 py-3" />}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {filteredMembers.map(m => (
                        <tr key={m.id} className="hover:bg-gray-50/50 transition-colors">
                          <td className="px-6 py-3.5">
                            <div className="flex items-center gap-3">
                              <Avatar name={m.full_name} />
                              <span className="text-sm font-medium text-gray-900">{m.full_name}</span>
                              {m.id === user?.id && <span className="text-xs text-gray-400">(you)</span>}
                            </div>
                          </td>
                          <td className="px-6 py-3.5 text-sm text-gray-500">{m.email}</td>
                          <td className="px-6 py-3.5">
                            {canManage && m.id !== user?.id ? (
                              <div className="relative inline-block">
                                <select
                                  value={m.org_role}
                                  disabled={changingRole === m.id}
                                  onChange={e => handleRoleChange(m.id, e.target.value as OrgRole)}
                                  className={`text-xs font-medium border rounded-full px-3 py-1 pr-6 appearance-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-brand-500/20 ${ROLE_COLORS[m.org_role]}`}
                                >
                                  {availableRoles.map(r => (
                                    <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                                  ))}
                                </select>
                                <ChevronDown className="absolute right-1.5 top-1/2 -translate-y-1/2 w-3 h-3 pointer-events-none opacity-60" />
                              </div>
                            ) : (
                              <span className={`text-xs font-medium border rounded-full px-3 py-1 ${ROLE_COLORS[m.org_role]}`}>
                                {ROLE_LABELS[m.org_role] || m.org_role}
                              </span>
                            )}
                          </td>
                          {canManage && (
                            <td className="px-6 py-3.5 text-right">
                              {m.id !== user?.id && m.org_role !== 'account_admin' && (
                                <button
                                  onClick={() => setRemoveTarget(m)}
                                  className="p-1.5 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors"
                                  title="Remove member"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-gray-100 shadow-sm flex flex-col items-center justify-center py-20 text-center">
                <Users className="w-10 h-10 text-gray-300 mb-3" />
                <p className="text-gray-500 text-sm">Select a team to view its members</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modals */}
      <AnimatePresence>
        {showAddTeam && (
          <AddTeamModal
            onClose={() => setShowAddTeam(false)}
            onCreated={team => {
              setTeams(prev => [...prev, team]);
              setSelectedTeam(team);
            }}
          />
        )}
        {showInvite && selectedTeam && myRole && (
          <InviteToTeamModal
            team={selectedTeam}
            myRole={myRole}
            onClose={() => setShowInvite(false)}
            onInvited={() => {
              if (selectedTeam) {
                orgApi.getTeamMembers(selectedTeam.id).then(setMembers);
              }
            }}
          />
        )}
        {removeTarget && (
          <ConfirmRemoveModal
            user={removeTarget}
            onConfirm={() => handleRemoveMember(removeTarget)}
            onClose={() => setRemoveTarget(null)}
          />
        )}
      </AnimatePresence>
    </Layout>
  );
}
