import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  UserPlus, UserMinus, ShieldCheck, Users, Building2,
  Pencil, AlertCircle, RefreshCw, Search, Filter,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import { orgApi, AdminEvent } from '../api/org';
import { useAuth } from '../hooks/useAuth';
import toast from 'react-hot-toast';

// ── Action config ─────────────────────────────────────────────────────────────

const ACTION_CONFIG: Record<string, {
  label: string;
  icon: React.ReactNode;
  color: string;
  bg: string;
  describe: (e: AdminEvent) => string;
}> = {
  org_created: {
    label: 'Org created',
    icon: <Building2 className="w-4 h-4" />,
    color: 'text-brand-600',
    bg: 'bg-brand-50',
    describe: e => `Created organization "${e.metadata?.org_name || ''}"`,
  },
  team_created: {
    label: 'Team created',
    icon: <Users className="w-4 h-4" />,
    color: 'text-teal-600',
    bg: 'bg-teal-50',
    describe: e => `Created team "${e.metadata?.team_name || e.team_name || ''}"`,
  },
  team_renamed: {
    label: 'Team renamed',
    icon: <Pencil className="w-4 h-4" />,
    color: 'text-amber-600',
    bg: 'bg-amber-50',
    describe: e => `Renamed team to "${e.metadata?.new_name || ''}"`,
  },
  user_invited: {
    label: 'User invited',
    icon: <UserPlus className="w-4 h-4" />,
    color: 'text-blue-600',
    bg: 'bg-blue-50',
    describe: e => `Invited ${e.metadata?.email || ''} as ${formatRole(e.metadata?.role)} to ${e.team_name || 'a team'}`,
  },
  invite_accepted: {
    label: 'Invite accepted',
    icon: <UserPlus className="w-4 h-4" />,
    color: 'text-brand-600',
    bg: 'bg-brand-50',
    describe: e => `${e.actor_name || e.metadata?.email || ''} accepted invitation and joined${e.team_name ? ` ${e.team_name}` : ''}`,
  },
  role_changed: {
    label: 'Role changed',
    icon: <ShieldCheck className="w-4 h-4" />,
    color: 'text-purple-600',
    bg: 'bg-purple-50',
    describe: e => `Changed ${e.target_name || e.metadata?.target_email || ''}'s role from ${formatRole(e.metadata?.old_role)} to ${formatRole(e.metadata?.new_role)}`,
  },
  member_removed: {
    label: 'Member removed',
    icon: <UserMinus className="w-4 h-4" />,
    color: 'text-red-500',
    bg: 'bg-red-50',
    describe: e => `Removed ${e.target_name || e.metadata?.target_email || ''} from the organization`,
  },
};

function formatRole(role?: string): string {
  if (!role) return '—';
  return role.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const diff = now.getTime() - d.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return d.toLocaleDateString();
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  });
}

function Avatar({ name }: { name: string }) {
  const initials = name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
  return (
    <div className="w-7 h-7 rounded-full bg-brand-100 text-brand-700 flex items-center justify-center text-xs font-bold flex-shrink-0">
      {initials}
    </div>
  );
}

// Group events by date label
function groupByDate(events: AdminEvent[]): { label: string; events: AdminEvent[] }[] {
  const groups: Record<string, AdminEvent[]> = {};
  events.forEach(e => {
    const label = formatDate(e.created_at);
    if (!groups[label]) groups[label] = [];
    groups[label].push(e);
  });
  return Object.entries(groups).map(([label, events]) => ({ label, events }));
}

const ALL_ACTIONS = Object.keys(ACTION_CONFIG);

// ── Main page ─────────────────────────────────────────────────────────────────
export function AdminActivity() {
  const { user }   = useAuth();
  const [events, setEvents]       = useState<AdminEvent[]>([]);
  const [loading, setLoading]     = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [search, setSearch]       = useState('');
  const [actionFilter, setActionFilter] = useState('all');
  const [refreshing, setRefreshing] = useState(false);

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    try {
      const data = await orgApi.getAdminActivity();
      setEvents(data);
    } catch (err: any) {
      if (err.response?.status === 403) {
        setAccessDenied(true);
      } else {
        toast.error('Failed to load activity log');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { load(); }, []);

  // Filter
  const filtered = events.filter(e => {
    const matchesAction = actionFilter === 'all' || e.action === actionFilter;
    const q = search.toLowerCase();
    const matchesSearch = !q ||
      e.actor_name?.toLowerCase().includes(q) ||
      e.actor_email?.toLowerCase().includes(q) ||
      e.target_name?.toLowerCase().includes(q) ||
      e.target_email?.toLowerCase().includes(q) ||
      e.team_name?.toLowerCase().includes(q) ||
      ACTION_CONFIG[e.action]?.label.toLowerCase().includes(q);
    return matchesAction && matchesSearch;
  });

  const grouped = groupByDate(filtered);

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
            Only Account Admins can view the admin activity log.
          </p>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-4xl mx-auto px-6 py-8">

        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Admin Activity</h1>
            <div className="h-0.5 w-12 bg-brand-500 rounded mt-1" />
            <p className="text-sm text-gray-500 mt-1.5">All admin actions across your organization</p>
          </div>
          <button
            onClick={() => load(true)}
            disabled={refreshing}
            className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 border border-gray-200 hover:border-gray-300 rounded-lg px-3 py-2 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {/* Filters */}
        <div className="flex items-center gap-3 mb-6">
          <div className="relative flex-1 max-w-xs">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              className="input pl-9 w-full py-2 text-sm"
              placeholder="Search by name, email, team…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <div className="relative">
            <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
            <select
              className="input pl-8 pr-4 py-2 text-sm appearance-none"
              value={actionFilter}
              onChange={e => setActionFilter(e.target.value)}
            >
              <option value="all">All actions</option>
              {ALL_ACTIONS.map(a => (
                <option key={a} value={a}>{ACTION_CONFIG[a]?.label || a}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="space-y-4">
            {[1,2,3,4,5].map(i => (
              <div key={i} className="skeleton h-16 rounded-xl" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm flex flex-col items-center justify-center py-20 text-center">
            <AlertCircle className="w-8 h-8 text-gray-300 mb-3" />
            <p className="text-gray-500 text-sm">
              {search || actionFilter !== 'all'
                ? 'No events match your filters.'
                : 'No admin activity recorded yet.'}
            </p>
          </div>
        ) : (
          <div className="space-y-8">
            {grouped.map(({ label, events: dayEvents }) => (
              <div key={label}>
                {/* Date label */}
                <div className="flex items-center gap-3 mb-3">
                  <div className="h-px flex-1 bg-gray-100" />
                  <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">{label}</span>
                  <div className="h-px flex-1 bg-gray-100" />
                </div>

                {/* Events for this day */}
                <div className="bg-white rounded-2xl border border-gray-100 shadow-sm divide-y divide-gray-50 overflow-hidden">
                  {dayEvents.map((event, idx) => {
                    const config = ACTION_CONFIG[event.action];
                    return (
                      <motion.div
                        key={event.id}
                        initial={{ opacity: 0, x: -8 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: idx * 0.03 }}
                        className="flex items-start gap-4 px-5 py-4 hover:bg-gray-50/50 transition-colors"
                      >
                        {/* Action icon */}
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5 ${config?.bg || 'bg-gray-100'} ${config?.color || 'text-gray-500'}`}>
                          {config?.icon || <AlertCircle className="w-4 h-4" />}
                        </div>

                        {/* Content */}
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-gray-800 leading-snug">
                            {config?.describe(event) || event.action}
                          </p>
                          <div className="flex items-center gap-2 mt-1">
                            {event.actor_name && (
                              <div className="flex items-center gap-1.5">
                                <Avatar name={event.actor_name} />
                                <span className="text-xs text-gray-500">{event.actor_name}</span>
                              </div>
                            )}
                            {event.team_name && event.action !== 'team_created' && event.action !== 'team_renamed' && (
                              <span className="text-xs text-gray-400">· {event.team_name}</span>
                            )}
                          </div>
                        </div>

                        {/* Time */}
                        <span className="text-xs text-gray-400 flex-shrink-0 mt-0.5" title={new Date(event.created_at).toLocaleString()}>
                          {formatTime(event.created_at)}
                        </span>
                      </motion.div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {filtered.length > 0 && (
          <p className="text-xs text-gray-400 mt-4 text-center">
            Showing {filtered.length} event{filtered.length !== 1 ? 's' : ''} · Last 200 events retained
          </p>
        )}
      </div>
    </Layout>
  );
}
