import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Building2, Users, ShieldCheck, CheckCircle2, AlertCircle } from 'lucide-react';
import { Layout } from '../components/Layout';
import { orgApi, Organization, OrgRole } from '../api/org';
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

export function SettingsOrganization() {
  const [org, setOrg]         = useState<Organization | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [orgName, setOrgName] = useState('');

  useEffect(() => {
    orgApi.getOrg()
      .then(data => setOrg(data))
      .catch(() => setOrg(null))
      .finally(() => setLoading(false));
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgName.trim()) return;
    setCreating(true);
    try {
      await orgApi.createOrg(orgName.trim());
      toast.success('Organization created!');
      // Reload to get full org details and trigger sidebar refresh
      const fresh = await orgApi.getOrg();
      setOrg(fresh);
      // Notify Layout to refresh its orgRole
      window.dispatchEvent(new Event('org-changed'));
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to create organization');
    } finally {
      setCreating(false);
    }
  };

  // ── Loading ──────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <Layout>
        <div className="max-w-2xl mx-auto px-6 py-8 space-y-4">
          <div className="skeleton h-8 w-48 rounded-lg" />
          <div className="skeleton h-48 rounded-2xl" />
        </div>
      </Layout>
    );
  }

  // ── No org — show create form ────────────────────────────────────────────────
  if (!org) {
    return (
      <Layout>
        <div className="max-w-xl mx-auto px-6 py-16">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden"
          >
            {/* Illustration header */}
            <div className="bg-gradient-to-br from-brand-500 to-emerald-500 px-8 py-10 text-center">
              <div className="w-16 h-16 bg-white/20 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <Building2 className="w-8 h-8 text-white" />
              </div>
              <h1 className="text-xl font-bold text-white">Create your organization</h1>
              <p className="text-white/80 text-sm mt-1">
                Set up a workspace for your team to collaborate and sign documents together.
              </p>
            </div>

            {/* Form */}
            <form onSubmit={handleCreate} className="px-8 py-8 space-y-6">
              {/* What you get */}
              <div className="space-y-3">
                {[
                  { icon: <Users className="w-4 h-4" />, text: 'Invite team members and assign roles' },
                  { icon: <ShieldCheck className="w-4 h-4" />, text: 'Manage departments as separate teams' },
                  { icon: <CheckCircle2 className="w-4 h-4" />, text: 'Track all admin actions in an audit log' },
                ].map(({ icon, text }) => (
                  <div key={text} className="flex items-center gap-3 text-sm text-gray-600">
                    <span className="w-7 h-7 rounded-lg bg-brand-50 text-brand-600 flex items-center justify-center flex-shrink-0">
                      {icon}
                    </span>
                    {text}
                  </div>
                ))}
              </div>

              <div className="border-t border-gray-100" />

              {/* Input */}
              <div>
                <label className="label mb-1.5 block">Organization name</label>
                <input
                  className="input w-full"
                  placeholder="e.g. Acme Corp, Legal Team, My Company…"
                  value={orgName}
                  onChange={e => setOrgName(e.target.value)}
                  maxLength={255}
                  autoFocus
                  required
                />
                <p className="text-xs text-gray-400 mt-1.5">
                  You'll become the Account Admin and can invite others after setup.
                </p>
              </div>

              <motion.button
                type="submit"
                disabled={creating || !orgName.trim()}
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.98 }}
                className="btn-primary w-full py-3 justify-center text-sm font-semibold"
              >
                {creating ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Creating…
                  </>
                ) : (
                  <>
                    <Building2 className="w-4 h-4" />
                    Create organization
                  </>
                )}
              </motion.button>
            </form>
          </motion.div>
        </div>
      </Layout>
    );
  }

  // ── Has org — show org info ──────────────────────────────────────────────────
  return (
    <Layout>
      <div className="max-w-2xl mx-auto px-6 py-8">

        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900">Organization</h1>
          <div className="h-0.5 w-12 bg-brand-500 rounded mt-1" />
          <p className="text-sm text-gray-500 mt-1.5">Your organization details and your role within it.</p>
        </div>

        {/* Org card */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden"
        >
          {/* Header */}
          <div className="bg-gradient-to-br from-brand-500 to-emerald-500 px-6 py-6">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 bg-white/20 rounded-xl flex items-center justify-center flex-shrink-0">
                <Building2 className="w-7 h-7 text-white" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-white">{org.name}</h2>
                <p className="text-white/70 text-sm font-mono mt-0.5">/{org.slug}</p>
              </div>
            </div>
          </div>

          {/* Details */}
          <div className="divide-y divide-gray-50">
            <Row label="Your role">
              <span className={`text-xs font-semibold border rounded-full px-3 py-1 ${ROLE_COLORS[org.org_role]}`}>
                {ROLE_LABELS[org.org_role] || org.org_role}
              </span>
            </Row>
            <Row label="Organization ID">
              <span className="font-mono text-xs text-gray-500 bg-gray-50 px-2 py-1 rounded-lg">{org.id}</span>
            </Row>
            <Row label="Created">
              <span className="text-sm text-gray-600">
                {new Date(org.created_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
              </span>
            </Row>
          </div>

          {/* Role explanation */}
          <div className="px-6 py-4 bg-gray-50/60">
            <RoleExplainer role={org.org_role} />
          </div>
        </motion.div>
      </div>
    </Layout>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between px-6 py-4">
      <span className="text-sm font-medium text-gray-500">{label}</span>
      {children}
    </div>
  );
}

function RoleExplainer({ role }: { role: OrgRole }) {
  const explanations: Record<OrgRole, { icon: React.ReactNode; text: string }> = {
    account_admin: {
      icon: <ShieldCheck className="w-4 h-4 text-purple-600" />,
      text: 'You can manage all members, teams, roles, and view the full admin activity log.',
    },
    team_admin: {
      icon: <Users className="w-4 h-4 text-brand-600" />,
      text: 'You can invite members to your team and manage roles within your team.',
    },
    member: {
      icon: <CheckCircle2 className="w-4 h-4 text-gray-500" />,
      text: 'You are a member of this organization. You can sign and send documents.',
    },
    viewer: {
      icon: <AlertCircle className="w-4 h-4 text-amber-500" />,
      text: 'You have view-only access to documents in this organization.',
    },
    billing_admin: {
      icon: <ShieldCheck className="w-4 h-4 text-blue-600" />,
      text: 'You manage billing and subscription settings for this organization.',
    },
  };

  const { icon, text } = explanations[role];
  return (
    <div className="flex items-start gap-2.5">
      <span className="mt-0.5 flex-shrink-0">{icon}</span>
      <p className="text-xs text-gray-500">{text}</p>
    </div>
  );
}
