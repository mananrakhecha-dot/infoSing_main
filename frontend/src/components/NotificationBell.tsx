import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { changeRequestApi, inboxApi } from '../api/envelopes';
import { orgApi, PendingInvite, OrgRole } from '../api/org';
import { useSocket } from '../hooks/useSocket';
import { useAuth } from '../hooks/useAuth';
import toast from 'react-hot-toast';

const ROLE_LABELS: Record<OrgRole, string> = {
  account_admin: 'Account Admin',
  team_admin:    'Team Admin',
  member:        'Member',
  viewer:        'Viewer',
  billing_admin: 'Billing Admin',
};

export function NotificationBell() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [changeRequestCount, setChangeRequestCount] = useState(0);
  const [inboxPending, setInboxPending] = useState(0);
  const [inboxItems, setInboxItems] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [orgInvites, setOrgInvites] = useState<PendingInvite[]>([]);
  const [inviteWorking, setInviteWorking] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [working, setWorking] = useState<string | null>(null);
  const [animate, setAnimate] = useState(false);
  const [hasUnseen, setHasUnseen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const { user } = useAuth();
  const { on, joinDashboard } = useSocket();

  const pendingCount = changeRequestCount + inboxPending + orgInvites.length;

  const refreshCounts = useCallback(async () => {
    if (!user) return;
    try {
      const [crRes, inboxRes] = await Promise.all([
        changeRequestApi.getPendingCount(),
        inboxApi.pendingCount(),
      ]);
      setChangeRequestCount(crRes.data.count);
      setInboxPending(inboxRes.data.count);
      // Mark unseen on initial load if there are already pending items
      if (crRes.data.count > 0 || inboxRes.data.count > 0) setHasUnseen(true);
    } catch {}
  }, [user]);

  const refreshNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const [notifRes, crRes, inboxListRes, invitesRes] = await Promise.all([
        changeRequestApi.getNotifications(),
        changeRequestApi.getPendingCount(),
        inboxApi.list(),
        orgApi.getPendingInvites().catch(() => [] as PendingInvite[]),
      ]);
      setNotifications(notifRes.data);
      setChangeRequestCount(crRes.data.count);
      const pendingInbox = inboxListRes.data.filter((e: any) => e.my_status === 'PENDING');
      setInboxItems(pendingInbox);
      setInboxPending(pendingInbox.length);
      setOrgInvites(invitesRes);
    } catch {}
  }, [user]);

  useEffect(() => {
    if (!user) return;
    refreshCounts();
    joinDashboard(user.id);
  }, [user, refreshCounts, joinDashboard]);

  // Change request from a recipient → notify the sender
  useEffect(() => {
    return on('notification:change_requested', () => {
      refreshNotifications();
      setHasUnseen(true);
      setAnimate(true);
      setTimeout(() => setAnimate(false), 1000);
      toast('New change request received', { icon: '📝' });
    });
  }, [on, refreshNotifications]);

  // New envelope sent to this user
  useEffect(() => {
    return on('notification:signing_request', (data: { envelopeId: string; subject: string; senderName: string }) => {
      setInboxPending(n => n + 1);
      setHasUnseen(true);
      setAnimate(true);
      setTimeout(() => setAnimate(false), 1000);
      toast(`${data.senderName} sent you "${data.subject}" to sign`, { icon: '✍️' });
    });
  }, [on]);

  // Sender clicked "Remind" on this user
  useEffect(() => {
    return on('notification:signing_reminder', (data: { envelopeId: string; subject: string; senderName: string }) => {
      setHasUnseen(true);
      setAnimate(true);
      setTimeout(() => setAnimate(false), 1000);
      toast(`Reminder: "${data.subject}" is waiting for your signature`, { icon: '🔔' });
    });
  }, [on]);

  // Org invite received in real-time
  useEffect(() => {
    return on('notification:org_invite', (data: { inviteId: string; orgName: string; teamName: string; inviterName: string; role: OrgRole }) => {
      setOrgInvites(prev => {
        if (prev.find(i => i.id === data.inviteId)) return prev;
        return [{
          id: data.inviteId,
          org_name: data.orgName,
          team_name: data.teamName,
          inviter_name: data.inviterName,
          role: data.role,
          expires_at: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
        } as PendingInvite, ...prev];
      });
      setHasUnseen(true);
      setAnimate(true);
      setTimeout(() => setAnimate(false), 1000);
      toast(`${data.inviterName} invited you to join "${data.orgName}"`, { icon: '🏢' });
    });
  }, [on]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
        setRejectingId(null);
        setRejectReason('');
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleToggle = async () => {
    const next = !open;
    setOpen(next);
    if (next) {
      setHasUnseen(false); // user has seen — stop the pulse
      await refreshNotifications();
    } else {
      setRejectingId(null);
      setRejectReason('');
    }
  };

  const handleApprove = async (id: string) => {
    setWorking(id);
    try {
      await changeRequestApi.approve(id);
      toast.success('Change request approved — envelope voided');
      await refreshNotifications();
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to approve');
    } finally { setWorking(null); }
  };

  const handleConfirmReject = async (id: string) => {
    if (!rejectReason.trim()) { toast.error('Please enter a reason'); return; }
    setWorking(id);
    try {
      await changeRequestApi.reject(id, rejectReason.trim());
      toast.success('Request rejected — recipient notified');
      setRejectingId(null);
      setRejectReason('');
      await refreshNotifications();
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to reject');
    } finally { setWorking(null); }
  };

  const handleAcceptInvite = async (inviteId: string) => {
    setInviteWorking(inviteId);
    try {
      const result = await orgApi.acceptInviteById(inviteId);
      toast.success(`Joined ${result.orgName}!`);
      setOrgInvites(prev => prev.filter(i => i.id !== inviteId));
      window.dispatchEvent(new Event('org-changed'));
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to accept invitation');
    } finally { setInviteWorking(null); }
  };

  const handleDeclineInvite = async (inviteId: string) => {
    setInviteWorking(inviteId);
    try {
      await orgApi.declineInviteById(inviteId);
      toast('Invitation declined', { icon: '👋' });
      setOrgInvites(prev => prev.filter(i => i.id !== inviteId));
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to decline invitation');
    } finally { setInviteWorking(null); }
  };

  const pending   = notifications.filter(n => n.status === 'PENDING');
  const responded = notifications.filter(n => n.status !== 'PENDING');
  const hasContent = inboxPending > 0 || notifications.length > 0 || orgInvites.length > 0;

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Bell button */}
      <button
        onClick={handleToggle}
        className={`relative w-9 h-9 flex items-center justify-center rounded-xl transition-all duration-200 ${
          open
            ? 'bg-brand-50 text-brand-600 shadow-inner'
            : 'text-gray-500 hover:bg-gray-100 hover:text-gray-700'
        }`}
        aria-label="Notifications"
      >
        {hasUnseen && (
          <span className="absolute inset-0 rounded-xl">
            <span className="absolute inset-0 rounded-xl bg-brand-400/20 animate-ping" />
          </span>
        )}
        <svg
          className={`w-5 h-5 relative z-10 transition-transform duration-300 ${animate ? 'animate-bounce' : ''}`}
          viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}
          strokeLinecap="round" strokeLinejoin="round"
        >
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {pendingCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center leading-none px-1 shadow-sm border-2 border-white z-20">
            {pendingCount > 9 ? '9+' : pendingCount}
          </span>
        )}
      </button>

      {/* Dropdown */}
      {open && (
        <div
          className="absolute right-0 top-11 w-[400px] bg-white/95 backdrop-blur-xl rounded-2xl shadow-xl border border-gray-100/80 z-50 overflow-hidden flex flex-col"
          style={{ maxHeight: '80vh', boxShadow: '0 20px 60px -10px rgba(0,0,0,0.15), 0 4px 20px -4px rgba(0,0,0,0.08)' }}
        >
          {/* Header */}
          <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between flex-shrink-0 bg-white/80">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-brand-50 flex items-center justify-center">
                <svg className="w-3.5 h-3.5 text-brand-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
              </div>
              <div>
                <h3 className="font-semibold text-gray-900 text-sm leading-tight">Notifications</h3>
                <p className="text-[11px] text-gray-400 leading-tight">Signing requests &amp; change requests</p>
              </div>
            </div>
            {pendingCount > 0 && (
              <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-full">
                {pendingCount} pending
              </span>
            )}
          </div>

          {/* Body */}
          <div className="overflow-y-auto flex-1 divide-y divide-gray-50">
            {!hasContent ? (
              <div className="px-4 py-14 text-center">
                <div className="w-14 h-14 rounded-2xl bg-gray-50 flex items-center justify-center mx-auto mb-4">
                  <svg className="w-7 h-7 text-gray-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                  </svg>
                </div>
                <p className="text-sm font-medium text-gray-400">All caught up!</p>
                <p className="text-xs text-gray-300 mt-1">No pending notifications</p>
              </div>
            ) : (
              <>
                {/* ── Org Invitations ── */}
                {orgInvites.length > 0 && (
                  <div>
                    <div className="px-5 pt-3.5 pb-1.5 flex items-center gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-brand-500" />
                      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                        Organization Invites
                      </p>
                    </div>
                    <div className="px-4 pb-2 space-y-2">
                      {orgInvites.map(invite => (
                        <div key={invite.id} className="rounded-xl bg-brand-50 border border-brand-100 overflow-hidden">
                          <div className="flex items-start gap-3 px-3.5 pt-3.5 pb-2.5">
                            {/* Org icon */}
                            <div className="w-9 h-9 rounded-xl bg-brand-600 flex items-center justify-center flex-shrink-0 shadow-sm">
                              <svg className="w-4.5 h-4.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                              </svg>
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-bold text-brand-900 truncate">{invite.org_name}</p>
                              <p className="text-[11px] text-brand-600 truncate">
                                {invite.inviter_name} invited you · {invite.team_name}
                              </p>
                              <span className="inline-block mt-1 text-[10px] font-semibold bg-white border border-brand-200 text-brand-700 px-2 py-0.5 rounded-full">
                                {ROLE_LABELS[invite.role] || invite.role}
                              </span>
                            </div>
                          </div>
                          <div className="flex gap-2 px-3.5 pb-3">
                            <button
                              onClick={() => handleAcceptInvite(invite.id)}
                              disabled={inviteWorking === invite.id}
                              className="flex-1 py-1.5 rounded-lg bg-brand-600 text-white text-xs font-semibold hover:bg-brand-700 active:scale-95 transition-all disabled:opacity-50 flex items-center justify-center gap-1.5 shadow-sm"
                            >
                              {inviteWorking === invite.id ? (
                                <svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/></svg>
                              ) : (
                                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                              )}
                              Accept
                            </button>
                            <button
                              onClick={() => handleDeclineInvite(invite.id)}
                              disabled={inviteWorking === invite.id}
                              className="flex-1 py-1.5 rounded-lg border border-gray-200 bg-white text-gray-500 text-xs font-semibold hover:bg-gray-50 active:scale-95 transition-all disabled:opacity-50"
                            >
                              Decline
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* ── Inbox: documents waiting for YOUR signature ── */}
                {inboxItems.length > 0 && (
                  <div>
                    <div className="px-5 pt-3.5 pb-1.5 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                        <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                          Needs Your Signature
                        </p>
                      </div>
                      <button
                        className="text-[10px] text-brand-600 font-semibold hover:underline"
                        onClick={() => { navigate('/inbox'); setOpen(false); }}
                      >
                        View all →
                      </button>
                    </div>
                    <div className="px-4 pb-2 space-y-2">
                      {inboxItems.slice(0, 3).map((env: any) => (
                        <div
                          key={env.id}
                          className="flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl bg-amber-50 border border-amber-100 hover:bg-amber-100 transition-colors"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-7 h-7 rounded-lg bg-amber-100 flex items-center justify-center flex-shrink-0">
                              <svg className="w-3.5 h-3.5 text-amber-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                                <path d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
                              </svg>
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-amber-900 truncate max-w-[180px]">{env.subject}</p>
                              <p className="text-[11px] text-amber-600 truncate">From {env.sender_name}</p>
                            </div>
                          </div>
                          {env.my_signing_token ? (
                            <button
                              className="flex-shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-brand-600 text-white text-[11px] font-semibold hover:bg-brand-700 active:scale-95 transition-all shadow-sm"
                              onClick={() => { navigate(`/sign/${env.my_signing_token}`); setOpen(false); }}
                            >
                              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                                <path d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"/>
                              </svg>
                              Sign
                            </button>
                          ) : (
                            <button
                              className="flex-shrink-0 px-2.5 py-1.5 rounded-lg bg-gray-100 text-gray-600 text-[11px] font-semibold hover:bg-gray-200 transition-all"
                              onClick={() => { navigate(`/envelopes/${env.id}`); setOpen(false); }}
                            >
                              View
                            </button>
                          )}
                        </div>
                      ))}
                      {inboxItems.length > 3 && (
                        <button
                          className="w-full text-center text-[11px] text-brand-600 font-semibold py-1.5 hover:underline"
                          onClick={() => { navigate('/inbox'); setOpen(false); }}
                        >
                          +{inboxItems.length - 3} more in Inbox
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* ── Change requests: recipients asking YOU to make changes ── */}
                {pending.length > 0 && (
                  <div>
                    <div className="px-5 pt-3.5 pb-1.5 flex items-center gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-orange-400" />
                      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                        Change Requests
                      </p>
                    </div>
                    {pending.map(n => (
                      <NotificationItem
                        key={n.id}
                        n={n}
                        working={working}
                        rejectingId={rejectingId}
                        rejectReason={rejectReason}
                        onApprove={handleApprove}
                        onStartReject={id => { setRejectingId(id); setRejectReason(''); }}
                        onCancelReject={() => { setRejectingId(null); setRejectReason(''); }}
                        onRejectReasonChange={setRejectReason}
                        onConfirmReject={handleConfirmReject}
                      />
                    ))}
                  </div>
                )}

                {responded.length > 0 && (
                  <div>
                    <div className="px-5 pt-3.5 pb-1.5 flex items-center gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-gray-300" />
                      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                        Responded
                      </p>
                    </div>
                    {responded.map(n => (
                      <NotificationItem
                        key={n.id}
                        n={n}
                        working={working}
                        rejectingId={rejectingId}
                        rejectReason={rejectReason}
                        onApprove={handleApprove}
                        onStartReject={id => { setRejectingId(id); setRejectReason(''); }}
                        onCancelReject={() => { setRejectingId(null); setRejectReason(''); }}
                        onRejectReasonChange={setRejectReason}
                        onConfirmReject={handleConfirmReject}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Footer */}
          {hasContent && (
            <div className="px-5 py-3 border-t border-gray-100 bg-gray-50/60 flex-shrink-0">
              <p className="text-[11px] text-gray-400 text-center">
                {inboxPending > 0 && `${inboxPending} signing request${inboxPending > 1 ? 's' : ''}`}
                {inboxPending > 0 && notifications.length > 0 && ' · '}
                {notifications.length > 0 && `${notifications.length} change request${notifications.length > 1 ? 's' : ''} (${responded.length} resolved)`}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function NotificationItem({
  n, working, rejectingId, rejectReason,
  onApprove, onStartReject, onCancelReject, onRejectReasonChange, onConfirmReject,
}: {
  n: any;
  working: string | null;
  rejectingId: string | null;
  rejectReason: string;
  onApprove: (id: string) => void;
  onStartReject: (id: string) => void;
  onCancelReject: () => void;
  onRejectReasonChange: (v: string) => void;
  onConfirmReject: (id: string) => void;
}) {
  const isPending   = n.status === 'PENDING';
  const isRejecting = rejectingId === n.id;
  const isWorking   = working === n.id;
  const initials    = n.recipient_email?.slice(0, 2).toUpperCase() ?? '??';

  const statusConfig: Record<string, { label: string; className: string; dot: string }> = {
    PENDING:  { label: 'Pending',  className: 'bg-amber-50 text-amber-700 border-amber-200',  dot: 'bg-amber-400'  },
    APPROVED: { label: 'Approved', className: 'bg-green-50 text-green-700 border-green-200',  dot: 'bg-green-500'  },
    REJECTED: { label: 'Rejected', className: 'bg-red-50   text-red-700   border-red-200',    dot: 'bg-red-500'    },
  };
  const status = statusConfig[n.status] ?? statusConfig.PENDING;

  return (
    <div className={`px-5 py-4 transition-colors ${isPending && !n.read_at ? 'bg-amber-50/40' : 'bg-white hover:bg-gray-50/60'}`}>
      <div className="flex items-center gap-3 mb-3">
        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-brand-500 to-emerald-600 flex items-center justify-center flex-shrink-0 shadow-sm">
          <span className="text-white text-[11px] font-bold">{initials}</span>
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-gray-800 truncate">{n.recipient_email}</p>
          <p className="text-[11px] text-gray-400 truncate">{n.envelope_subject}</p>
        </div>
        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border flex items-center gap-1 flex-shrink-0 ${status.className}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />
          {status.label}
        </span>
      </div>

      <div className="bg-gray-50 rounded-xl px-3.5 py-2.5 mb-3 border border-gray-100">
        {n.section_reference && (
          <p className="text-[10px] font-semibold text-brand-600 mb-1 uppercase tracking-wide">{n.section_reference}</p>
        )}
        <p className="text-xs text-gray-700 leading-relaxed line-clamp-3">{n.requested_changes}</p>
      </div>

      <p className="text-[10px] text-gray-400 mb-3 flex items-center gap-1">
        <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
        </svg>
        {new Date(n.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
        {' · '}
        {new Date(n.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}
      </p>

      {isPending && !isRejecting && (
        <div className="flex gap-2">
          <button
            className="flex-1 py-1.5 px-3 rounded-lg bg-brand-600 text-white text-xs font-semibold hover:bg-brand-700 active:scale-95 transition-all duration-150 disabled:opacity-50 flex items-center justify-center gap-1.5 shadow-sm"
            onClick={() => onApprove(n.id)}
            disabled={isWorking}
          >
            {isWorking ? (
              <svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/></svg>
            ) : (
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
            )}
            Approve & Void
          </button>
          <button
            className="flex-1 py-1.5 px-3 rounded-lg border border-red-200 bg-red-50 text-red-600 text-xs font-semibold hover:bg-red-100 active:scale-95 transition-all duration-150 disabled:opacity-50 flex items-center justify-center gap-1.5"
            onClick={() => onStartReject(n.id)}
            disabled={isWorking}
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            Reject
          </button>
        </div>
      )}

      {isPending && isRejecting && (
        <div className="space-y-2">
          <input
            type="text"
            className="input text-xs py-2 w-full"
            placeholder="Reason for rejection (sent to recipient)…"
            value={rejectReason}
            onChange={e => onRejectReasonChange(e.target.value)}
            autoFocus
          />
          <div className="flex gap-2">
            <button
              className="flex-1 py-1.5 px-3 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 active:scale-95 transition-all disabled:opacity-50"
              onClick={() => onConfirmReject(n.id)}
              disabled={isWorking || !rejectReason.trim()}
            >
              {isWorking ? 'Sending…' : 'Send Rejection'}
            </button>
            <button
              className="py-1.5 px-3 rounded-lg bg-gray-100 text-gray-600 text-xs font-semibold hover:bg-gray-200 active:scale-95 transition-all"
              onClick={onCancelReject}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {!isPending && n.sender_response && (
        <div className="bg-gray-50 rounded-xl px-3.5 py-2.5 border border-gray-100 mt-1">
          <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1">Your response</p>
          <p className="text-xs text-gray-600 leading-relaxed">{n.sender_response}</p>
        </div>
      )}
    </div>
  );
}
