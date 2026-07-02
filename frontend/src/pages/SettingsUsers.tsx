import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, UserPlus, X, ChevronDown, Trash2, AlertCircle, Building2, ShieldCheck } from 'lucide-react';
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

// ── Transfer Ownership Modal ──────────────────────────────────────────────────
function TransferOwnershipModal({
  target,
  onConfirm,
  onClose,
}: {
  target: OrgUser;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const [confirmText, setConfirmText] = useState('');
  const [loading, setLoading] = useState(false);
  const required = 'transfer ownership';

  const handle = async () => {
    if (confirmText !== required) return;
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
        className="relative bg-white rounded-2xl shadow-xl border border-gray-100 w-full max-w-md z-10 p-6"
      >
        <div className="flex items-start gap-4 mb-5">
          <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center flex-shrink-0">
            <ShieldCheck className="w-5 h-5 text-amber-500" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-gray-900">Transfer ownership</h2>
            <p className="text-sm text-gray-500 mt-1 leading-relaxed">
              You are about to make <span className="font-medium text-gray-800">{target.full_name}</span> the
              new Account Admin. You will be downgraded to Team Admin and will no longer have owner privileges.
            </p>
          </div>
        </div>

        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 mb-4">
          <p className="text-xs text-amber-700 font-medium">This action cannot be undone without the new owner's help.</p>
        </div>

        <div className="mb-5">
          <label className="label mb-1.5 block">
            Type <span className="font-mono text-gray-800 bg-gray-100 px-1 rounded">transfer ownership</span> to confirm
          </label>
          <input
            className="input w-full"
            placeholder="transfer ownership"
            value={confirmText}
            onChange={e => setConfirmText(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && confirmText === required) handle(); }}
            autoFocus
          />
        </div>

        <div className="flex gap-3">
          <button onClick={onClose} disabled={loading} className="btn-secondary flex-1">Cancel</button>
          <button
            onClick={handle}
            disabled={loading || confirmText !== required}
            className="flex-1 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {loading ? 'Transferring…' : 'Transfer ownership'}
          </button>
        </div>
      </motion.div>
    </div>
  );
}

// ── Invite Modal ──────────────────────────────────────────────────────────────
function InviteModal({
  teams,
  myRole,
  onClose,
  onInvited,
}: {
  teams: Team[];
  myRole: OrgRole;
  onClose: () => void;
  onInvited: () => void;
}) {
  const [email, setEmail]     = useState('');
  const [teamId, setTeamId]   = useState(teams[0]?.id || '');
  const [role, setRole]       = useState<OrgRole>('member');
  const [loading, setLoading] = useState(false);

  const roles = myRole === 'account_admin' ? ADMIN_ASSIGNABLE_ROLES : ASSIGNABLE_ROLES;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !teamId) return;
    setLoading(true);
    try {
      await orgApi.invite(email.trim().toLowerCase(), teamId, role);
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
            <h2 className="text-base font-semibold text-gray-900">Invite new user</h2>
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
            <label className="label mb-1.5 block">Team</label>
            <div className="relative">
              <select
                className="input w-full appearance-none pr-8"
                value={teamId}
                onChange={e => setTeamId(e.target.value)}
                required
              >
                {teams.map(t => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
            </div>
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
              {loading ? (
                <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Sending…</>
              ) : 'Send invitation'}
            </motion.button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export function SettingsUsers() {
  const { user, refreshUser } = useAuth();
  const [users, setUsers]         = useState<OrgUser[]>([]);
  const [teams, setTeams]         = useState<Team[]>([]);
  const [myRole, setMyRole]       = useState<OrgRole | null>(null);
  const [search, setSearch]       = useState('');
  const [loading, setLoading]     = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [changingRole, setChangingRole] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<OrgUser | null>(null);
  const [transferTarget, setTransferTarget] = useState<OrgUser | null>(null);

  const load = async () => {
    try {
      const orgData = await orgApi.getOrg();
      if (!orgData) { setLoading(false); return; }
      setMyRole(orgData.org_role);

      if (!['account_admin', 'team_admin'].includes(orgData.org_role)) {
        setAccessDenied(true);
        setLoading(false);
        return;
      }

      const [usersData, teamsData] = await Promise.all([
        orgApi.listOrgUsers(),
        orgApi.listTeams(),
      ]);
      setUsers(usersData);
      setTeams(teamsData);
    } catch {
      toast.error('Failed to load users');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleRoleChange = async (userId: string, newRole: OrgRole) => {
    setChangingRole(userId);
    try {
      await orgApi.changeRole(userId, newRole);
      toast.success('Role updated');
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, org_role: newRole } : u));
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to update role');
    } finally {
      setChangingRole(null);
    }
  };

  const handleRemove = async (target: OrgUser) => {
    await orgApi.removeMember(target.id);
    toast.success(`${target.full_name} removed`);
    setUsers(prev => prev.filter(m => m.id !== target.id));
  };

  const handleTransfer = async (target: OrgUser) => {
    await orgApi.transferOwnership(target.id);
    toast.success(`Ownership transferred to ${target.full_name}`);
    await refreshUser();
    window.dispatchEvent(new Event('org-changed'));
    await load();
  };

  const canManage = myRole === 'account_admin' || myRole === 'team_admin';
  const availableRoles = myRole === 'account_admin' ? ADMIN_ASSIGNABLE_ROLES : ASSIGNABLE_ROLES;

  const filtered = users.filter(u =>
    u.full_name.toLowerCase().includes(search.toLowerCase()) ||
    u.email.toLowerCase().includes(search.toLowerCase())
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
            Only Account Admins and Team Admins can manage users.
          </p>
        </div>
      </Layout>
    );
  }

  // ── No org ────────────────────────────────────────────────────────────────────
  if (!loading && myRole === null) {
    return (
      <Layout>
        <div className="flex flex-col items-center justify-center h-96 text-center">
          <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mb-4">
            <Building2 className="w-8 h-8 text-gray-400" />
          </div>
          <h2 className="text-lg font-semibold text-gray-900 mb-2">No organization</h2>
          <p className="text-gray-500 text-sm max-w-xs">
            You are not part of an organization yet. Create one or accept an invitation.
          </p>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-5xl mx-auto px-6 py-8">

        {/* Page header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Users</h1>
            <div className="h-0.5 w-12 bg-brand-500 rounded mt-1" />
          </div>
          <div className="flex items-center gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                className="input pl-9 w-56 py-2 text-sm"
                placeholder="Search users…"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
            {canManage && (
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => setShowInvite(true)}
                className="btn-primary py-2 px-4 text-sm"
              >
                <UserPlus className="w-4 h-4" />
                Invite users
              </motion.button>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          {loading ? (
            <div className="p-8 space-y-3">
              {[1,2,3].map(i => <div key={i} className="skeleton h-12 rounded-lg" />)}
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <AlertCircle className="w-8 h-8 text-gray-300 mb-3" />
              <p className="text-gray-500 text-sm">
                {search ? 'No users match your search.' : 'No users in your organization yet.'}
              </p>
            </div>
          ) : (
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/50">
                  <th className="text-left px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Name</th>
                  <th className="text-left px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Email</th>
                  <th className="text-left px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Team</th>
                  <th className="text-left px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Role</th>
                  {canManage && <th className="px-6 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filtered.map(u => (
                  <tr key={u.id} className="hover:bg-gray-50/50 transition-colors">
                    <td className="px-6 py-3.5">
                      <div className="flex items-center gap-3">
                        <Avatar name={u.full_name} />
                        <span className="text-sm font-medium text-gray-900">{u.full_name}</span>
                        {u.id === user?.id && (
                          <span className="text-xs text-gray-400">(you)</span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-3.5 text-sm text-gray-500">{u.email}</td>
                    <td className="px-6 py-3.5 text-sm text-gray-500">{u.team_name || '—'}</td>
                    <td className="px-6 py-3.5">
                      {canManage && u.id !== user?.id ? (
                        <div className="relative inline-block">
                          <select
                            value={u.org_role}
                            disabled={changingRole === u.id}
                            onChange={e => handleRoleChange(u.id, e.target.value as OrgRole)}
                            className={`text-xs font-medium border rounded-full px-3 py-1 pr-6 appearance-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-brand-500/20 ${ROLE_COLORS[u.org_role]}`}
                          >
                            {availableRoles.map(r => (
                              <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                            ))}
                          </select>
                          <ChevronDown className="absolute right-1.5 top-1/2 -translate-y-1/2 w-3 h-3 pointer-events-none opacity-60" />
                        </div>
                      ) : (
                        <span className={`text-xs font-medium border rounded-full px-3 py-1 ${ROLE_COLORS[u.org_role]}`}>
                          {ROLE_LABELS[u.org_role] || u.org_role}
                        </span>
                      )}
                    </td>
                    {canManage && (
                      <td className="px-6 py-3.5">
                        <div className="flex items-center justify-end gap-1">
                          {/* Transfer ownership — only account_admin sees this for non-self members */}
                          {myRole === 'account_admin' && u.id !== user?.id && (
                            <button
                              onClick={() => setTransferTarget(u)}
                              className="p-1.5 rounded-lg text-gray-400 hover:text-amber-500 hover:bg-amber-50 transition-colors"
                              title="Transfer ownership to this member"
                            >
                              <ShieldCheck className="w-4 h-4" />
                            </button>
                          )}
                          {/* Remove member */}
                          {u.id !== user?.id && u.org_role !== 'account_admin' && (
                            <button
                              onClick={() => setRemoveTarget(u)}
                              className="p-1.5 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors"
                              title="Remove member"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <p className="text-xs text-gray-400 mt-3">{users.length} member{users.length !== 1 ? 's' : ''} in your organization</p>
      </div>

      {/* Modals */}
      <AnimatePresence>
        {showInvite && myRole && (
          <InviteModal
            teams={teams}
            myRole={myRole}
            onClose={() => setShowInvite(false)}
            onInvited={load}
          />
        )}
        {removeTarget && (
          <ConfirmRemoveModal
            user={removeTarget}
            onConfirm={() => handleRemove(removeTarget)}
            onClose={() => setRemoveTarget(null)}
          />
        )}
        {transferTarget && (
          <TransferOwnershipModal
            target={transferTarget}
            onConfirm={() => handleTransfer(transferTarget)}
            onClose={() => setTransferTarget(null)}
          />
        )}
      </AnimatePresence>
    </Layout>
  );
}
