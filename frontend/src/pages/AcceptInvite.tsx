import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CheckCircle, AlertCircle, Users, FileText, LogIn, UserPlus } from 'lucide-react';
import { orgApi, InvitePreview } from '../api/org';
import { useAuth } from '../hooks/useAuth';
import toast from 'react-hot-toast';

type Status = 'loading' | 'invalid' | 'already_used' | 'expired' | 'preview' | 'accepting' | 'success';

const ROLE_LABELS: Record<string, string> = {
  account_admin: 'Account Admin',
  team_admin: 'Team Admin',
  member: 'Member',
  viewer: 'Viewer',
  billing_admin: 'Billing Admin',
};

export function AcceptInvite() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const { user, refreshUser } = useAuth();

  const [status, setStatus] = useState<Status>('loading');
  const [preview, setPreview] = useState<InvitePreview | null>(null);

  useEffect(() => {
    if (!token) { setStatus('invalid'); return; }

    orgApi.getInvitePreview(token)
      .then(data => {
        if (data.accepted_at) { setStatus('already_used'); return; }
        if (new Date(data.expires_at) < new Date()) { setStatus('expired'); return; }
        setPreview(data);
        setStatus('preview');
      })
      .catch(() => setStatus('invalid'));
  }, [token]);

  const handleAccept = async () => {
    if (!token) return;
    setStatus('accepting');
    try {
      await orgApi.acceptInvite(token);
      await refreshUser();
      window.dispatchEvent(new Event('org-changed'));
      setStatus('success');
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to accept invitation');
      setStatus('preview');
    }
  };

  // ── Loading ────────────────────────────────────────────────────────────────
  if (status === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-brand-50 via-white to-emerald-50">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-4 border-brand-200 border-t-brand-600 rounded-full animate-spin" />
          <p className="text-sm text-gray-500">Loading invitation…</p>
        </div>
      </div>
    );
  }

  // ── Invalid ────────────────────────────────────────────────────────────────
  if (status === 'invalid') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-brand-50 via-white to-emerald-50 p-4">
        <motion.div
          initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md bg-white rounded-2xl shadow-sm border border-gray-100 p-8 text-center"
        >
          <div className="w-16 h-16 bg-red-50 rounded-full flex items-center justify-center mx-auto mb-5">
            <AlertCircle className="w-8 h-8 text-red-500" />
          </div>
          <h1 className="text-xl font-bold text-gray-900 mb-3">Invalid invitation</h1>
          <p className="text-gray-500 text-sm leading-relaxed mb-6">
            This invitation link is invalid or does not exist.
          </p>
          <Link to="/login">
            <button className="btn-primary w-full py-2.5 justify-center">Go to sign in</button>
          </Link>
        </motion.div>
      </div>
    );
  }

  // ── Already used ───────────────────────────────────────────────────────────
  if (status === 'already_used') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-brand-50 via-white to-emerald-50 p-4">
        <motion.div
          initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md bg-white rounded-2xl shadow-sm border border-gray-100 p-8 text-center"
        >
          <div className="w-16 h-16 bg-amber-50 rounded-full flex items-center justify-center mx-auto mb-5">
            <AlertCircle className="w-8 h-8 text-amber-500" />
          </div>
          <h1 className="text-xl font-bold text-gray-900 mb-3">Invitation already used</h1>
          <p className="text-gray-500 text-sm leading-relaxed mb-6">
            This invitation has already been accepted. If you have an account, sign in below.
          </p>
          <Link to="/login">
            <button className="btn-primary w-full py-2.5 justify-center">Sign in</button>
          </Link>
        </motion.div>
      </div>
    );
  }

  // ── Expired ────────────────────────────────────────────────────────────────
  if (status === 'expired') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-brand-50 via-white to-emerald-50 p-4">
        <motion.div
          initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md bg-white rounded-2xl shadow-sm border border-gray-100 p-8 text-center"
        >
          <div className="w-16 h-16 bg-red-50 rounded-full flex items-center justify-center mx-auto mb-5">
            <AlertCircle className="w-8 h-8 text-red-500" />
          </div>
          <h1 className="text-xl font-bold text-gray-900 mb-3">Invitation expired</h1>
          <p className="text-gray-500 text-sm leading-relaxed mb-6">
            This invitation link expired after 48 hours. Please ask your admin to send a new invitation.
          </p>
          <Link to="/login">
            <button className="btn-secondary w-full py-2.5 justify-center">Go to sign in</button>
          </Link>
        </motion.div>
      </div>
    );
  }

  // ── Success ────────────────────────────────────────────────────────────────
  if (status === 'success') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-brand-50 via-white to-emerald-50 p-4">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}
          className="w-full max-w-md bg-white rounded-2xl shadow-sm border border-gray-100 p-8 text-center"
        >
          <motion.div
            initial={{ scale: 0 }} animate={{ scale: 1 }}
            transition={{ delay: 0.1, type: 'spring', stiffness: 200 }}
            className="w-16 h-16 bg-brand-50 rounded-full flex items-center justify-center mx-auto mb-5 relative"
          >
            <div className="absolute inset-0 rounded-full bg-brand-100 animate-ping opacity-30" />
            <CheckCircle className="w-8 h-8 text-brand-600 relative z-10" />
          </motion.div>
          <h1 className="text-xl font-bold text-gray-900 mb-2">You're in!</h1>
          <p className="text-gray-500 text-sm leading-relaxed mb-1">
            You've joined <span className="font-semibold text-gray-800">{preview?.org_name}</span>
          </p>
          <p className="text-gray-400 text-sm mb-6">
            Team: <span className="text-gray-600">{preview?.team_name}</span> &nbsp;·&nbsp;
            Role: <span className="text-gray-600">{ROLE_LABELS[preview?.role || ''] || preview?.role}</span>
          </p>
          <button
            onClick={() => navigate('/home')}
            className="btn-primary w-full py-2.5 justify-center"
          >
            Go to dashboard →
          </button>
        </motion.div>
      </div>
    );
  }

  // ── Preview + Accept ───────────────────────────────────────────────────────
  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-brand-50 via-white to-emerald-50 p-4">
      <motion.div
        initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="w-full max-w-md"
      >
        {/* Logo */}
        <div className="flex items-center justify-center gap-2 mb-8">
          <div className="w-9 h-9 bg-brand-600 rounded-xl flex items-center justify-center shadow-sm">
            <FileText className="w-5 h-5 text-white" />
          </div>
          <span className="text-lg font-bold text-gray-900">InfoSign</span>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          {/* Header */}
          <div className="bg-gradient-to-r from-brand-600 to-emerald-500 px-8 py-6 text-white text-center">
            <div className="w-12 h-12 bg-white/20 rounded-full flex items-center justify-center mx-auto mb-3">
              <Users className="w-6 h-6 text-white" />
            </div>
            <h1 className="text-xl font-bold mb-1">You've been invited</h1>
            <p className="text-brand-100 text-sm">to join an organization on InfoSign</p>
          </div>

          {/* Invite details */}
          <div className="px-8 py-6">
            <div className="space-y-3 mb-6">
              <div className="flex items-center justify-between py-2.5 border-b border-gray-100">
                <span className="text-sm text-gray-500">Organization</span>
                <span className="text-sm font-semibold text-gray-900">{preview?.org_name}</span>
              </div>
              <div className="flex items-center justify-between py-2.5 border-b border-gray-100">
                <span className="text-sm text-gray-500">Team</span>
                <span className="text-sm font-semibold text-gray-900">{preview?.team_name}</span>
              </div>
              <div className="flex items-center justify-between py-2.5 border-b border-gray-100">
                <span className="text-sm text-gray-500">Role</span>
                <span className="text-sm font-semibold text-brand-700 bg-brand-50 px-2.5 py-0.5 rounded-full">
                  {ROLE_LABELS[preview?.role || ''] || preview?.role}
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-sm text-gray-500">Invited email</span>
                <span className="text-sm text-gray-700">{preview?.email}</span>
              </div>
            </div>

            {/* Action area */}
            {user ? (
              // Logged in — show accept button
              user.email === preview?.email ? (
                <motion.button
                  onClick={handleAccept}
                  disabled={status === 'accepting'}
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.98 }}
                  className="btn-primary w-full py-2.5 justify-center"
                >
                  {status === 'accepting' ? (
                    <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Joining…</>
                  ) : (
                    'Accept invitation'
                  )}
                </motion.button>
              ) : (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-700 text-center">
                  You are signed in as <strong>{user.email}</strong> but this invitation was sent to <strong>{preview?.email}</strong>.
                  Please sign in with the correct account.
                </div>
              )
            ) : (
              // Not logged in — show sign in / register options
              <div className="space-y-3">
                <p className="text-sm text-gray-500 text-center mb-4">
                  Sign in or create an account to accept this invitation.
                </p>
                <Link
                  to={`/login?returnTo=/accept-invite/${token}`}
                  className="flex items-center justify-center gap-2 btn-primary w-full py-2.5"
                >
                  <LogIn className="w-4 h-4" />
                  Sign in to accept
                </Link>
                <Link
                  to={`/register?returnTo=/accept-invite/${token}`}
                  className="flex items-center justify-center gap-2 btn-secondary w-full py-2.5"
                >
                  <UserPlus className="w-4 h-4" />
                  Create account
                </Link>
              </div>
            )}
          </div>
        </div>

        <p className="text-center text-xs text-gray-400 mt-4">
          This invitation expires {preview ? new Date(preview.expires_at).toLocaleDateString() : ''}.
        </p>
      </motion.div>
    </div>
  );
}
