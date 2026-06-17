import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { authApi } from '../api/auth';
import toast from 'react-hot-toast';
import { Layout } from '../components/Layout';
import { IdentityBadge } from '../components/StatusBadge';
import { Eye, EyeOff } from 'lucide-react';
import { motion } from 'framer-motion';

// ── Identity progress bar ────────────────────────────────────────────────────
const LEVELS = [
  { key: 'NONE', label: 'None',    color: 'bg-gray-300',   ring: 'ring-gray-200',   desc: 'Account created' },
  { key: 'SES',  label: 'SES',     color: 'bg-blue-500',   ring: 'ring-blue-100',   desc: 'Email verified' },
  { key: 'AES',  label: 'AES',     color: 'bg-brand-600',  ring: 'ring-brand-100',  desc: 'Phone + ID verified' },
] as const;

function IdentityProgress({ level }: { level: string }) {
  const currentIndex = LEVELS.findIndex(l => l.key === level);
  return (
    <div className="mt-4 pt-4 border-t border-gray-100">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-semibold text-gray-500">Identity Level</span>
        <span className="text-xs text-gray-400">
          {level === 'AES' ? 'Maximum assurance reached' : 'Upgrade available'}
        </span>
      </div>
      <div className="flex items-center gap-0">
        {LEVELS.map((l, i) => {
          const done = i <= currentIndex;
          const active = i === currentIndex;
          return (
            <React.Fragment key={l.key}>
              <div className="flex flex-col items-center">
                <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ring-2 transition-all ${
                  done ? `${l.color} text-white ${l.ring}` : 'bg-gray-100 text-gray-400 ring-gray-100'
                } ${active ? 'scale-110 shadow-sm' : ''}`}>
                  {done && i < currentIndex ? (
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
                  ) : (
                    <span>{l.label[0]}</span>
                  )}
                </div>
                <span className={`mt-1 text-[10px] font-semibold ${done ? (active ? 'text-brand-700' : 'text-gray-500') : 'text-gray-300'}`}>{l.label}</span>
                <span className={`text-[9px] ${done ? 'text-gray-400' : 'text-gray-200'}`}>{l.desc}</span>
              </div>
              {i < LEVELS.length - 1 && (
                <div className={`flex-1 h-0.5 mx-1 mb-6 transition-colors ${i < currentIndex ? 'bg-brand-300' : 'bg-gray-150'}`} style={{ backgroundColor: i < currentIndex ? undefined : '#e5e7eb' }}/>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}

// ── Password strength bar ────────────────────────────────────────────────────
function PasswordStrengthBar({ pw }: { pw: string }) {
  if (!pw.length) return null;
  const length  = pw.length >= 8;
  const number  = /[0-9]/.test(pw);
  const special = /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(pw);
  const met = [length, number, special].filter(Boolean).length;

  const levels = [
    { label: 'Weak',   bar: 'bg-red-400',   text: 'text-red-500',   hint: !length ? '8+ characters needed' : !number ? 'Add a number' : 'Add a special character' },
    { label: 'Fair',   bar: 'bg-amber-400', text: 'text-amber-500', hint: !number ? 'Add a number' : 'Add a special character' },
    { label: 'Strong', bar: 'bg-brand-500', text: 'text-brand-600', hint: 'All requirements met ✓' },
  ];
  const s = levels[met - 1] ?? levels[0];
  const barWidths = ['w-1/3', 'w-2/3', 'w-full'];

  return (
    <div className="mt-2 space-y-1">
      <div className="flex items-center gap-2.5">
        <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
          <div className={`h-full ${s.bar} rounded-full transition-all duration-300 ${barWidths[met - 1]}`}/>
        </div>
        <span className={`text-xs font-semibold w-12 text-right ${s.text}`}>{s.label}</span>
      </div>
      <p className="text-xs text-gray-400">{s.hint}</p>
    </div>
  );
}

// ── Eye toggle button ────────────────────────────────────────────────────────
function EyeBtn({ show, onToggle }: { show: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle}
      className="absolute inset-y-0 right-3 flex items-center text-gray-400 hover:text-gray-600 transition-colors">
      {show ? <EyeOff className="w-4 h-4"/> : <Eye className="w-4 h-4"/>}
    </button>
  );
}

// ── Section card ─────────────────────────────────────────────────────────────
function SectionCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-card overflow-hidden">
      <div className="px-6 py-4 border-b border-gray-50">
        <h2 className="text-sm font-semibold text-gray-900">{title}</h2>
        {subtitle && <p className="text-xs text-gray-400 mt-0.5">{subtitle}</p>}
      </div>
      <div className="p-6">{children}</div>
    </div>
  );
}

// ── Main ─────────────────────────────────────────────────────────────────────
export function Profile() {
  const { user, refreshUser } = useAuth();
  const [nameForm, setNameForm]   = useState({ full_name: user?.full_name || '' });
  const [nameLoading, setNameLoading] = useState(false);
  const [pwForm, setPwForm]       = useState({ current: '', password: '', confirm: '' });
  const [pwLoading, setPwLoading] = useState(false);
  const [showCurrent, setShowCurrent]   = useState(false);
  const [showNew, setShowNew]           = useState(false);
  const [showConfirm, setShowConfirm]   = useState(false);

  const initials = user?.full_name
    ? user.full_name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
    : 'U';

  const pw = pwForm.password;
  const pwRules = {
    length:  pw.length >= 8,
    number:  /[0-9]/.test(pw),
    special: /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(pw),
    match:   pw.length > 0 && pw === pwForm.confirm,
  };

  const handleNameSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameForm.full_name.trim()) return toast.error('Name cannot be empty');
    setNameLoading(true);
    try {
      await authApi.updateProfile({ full_name: nameForm.full_name.trim() });
      await refreshUser();
      toast.success('Name updated');
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to update name');
    } finally { setNameLoading(false); }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwForm.current) return toast.error('Enter your current password');
    if (pwForm.password !== pwForm.confirm) return toast.error('Passwords do not match');
    if (!pwRules.length || !pwRules.number || !pwRules.special) return toast.error('Password does not meet requirements');
    setPwLoading(true);
    try {
      await authApi.changePassword({ current_password: pwForm.current, new_password: pwForm.password });
      toast.success('Password changed successfully');
      setPwForm({ current: '', password: '', confirm: '' });
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to change password');
    } finally { setPwLoading(false); }
  };

  return (
    <Layout>
      <div className="max-w-2xl fade-in-up space-y-5">

        {/* ── Page heading ── */}
        <div>
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight">Profile</h1>
          <p className="text-sm text-gray-500 mt-0.5">Manage your account settings and security</p>
        </div>

        {/* ── Identity card ── */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="bg-white rounded-2xl border border-gray-100 shadow-card p-6"
        >
          <div className="flex items-center gap-5">
            <div className="w-16 h-16 rounded-2xl bg-brand-600 flex items-center justify-center text-white text-xl font-bold flex-shrink-0 shadow-sm">
              {initials}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-lg font-semibold text-gray-900 truncate">{user?.full_name}</p>
              <p className="text-sm text-gray-500 truncate">{user?.email}</p>
              <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                <IdentityBadge level={user?.identity_level || 'NONE'}/>
                {user?.role === 'admin' && (
                  <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 font-medium">
                    Admin
                  </span>
                )}
              </div>
            </div>
            {user?.identity_level !== 'AES' && (
              <Link to="/verify-identity"
                className="flex-shrink-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-50 border border-brand-200 text-brand-700 text-sm font-semibold hover:bg-brand-100 transition-colors">
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                Upgrade
              </Link>
            )}
          </div>
          <IdentityProgress level={user?.identity_level || 'NONE'}/>
        </motion.div>

        {/* ── Personal info ── */}
        <SectionCard title="Personal Information" subtitle="Update your display name">
          <form onSubmit={handleNameSave} className="space-y-4">
            <div>
              <label className="label">Full Name</label>
              <input className="input mt-1" value={nameForm.full_name}
                onChange={e => setNameForm({ full_name: e.target.value })}
                placeholder="Your full name"/>
            </div>
            <div>
              <label className="label">Email Address</label>
              <div className="relative mt-1">
                <input className="input bg-gray-50 text-gray-400 cursor-not-allowed pr-10" value={user?.email || ''} disabled/>
                <div className="absolute inset-y-0 right-3 flex items-center">
                  <span className="text-[10px] font-medium text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded">locked</span>
                </div>
              </div>
              <p className="text-xs text-gray-400 mt-1">Email address cannot be changed</p>
            </div>
            <button type="submit" disabled={nameLoading}
              className="btn-primary text-sm py-2 px-5">
              {nameLoading ? (
                <span className="flex items-center gap-2"><span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin"/>Saving…</span>
              ) : 'Save Changes'}
            </button>
          </form>
        </SectionCard>

        {/* ── Security ── */}
        <SectionCard title="Security" subtitle="Password must be ≥8 chars with a number and special character">
          <form onSubmit={handlePasswordChange} className="space-y-5">
            {/* Current password */}
            <div>
              <label className="label">Current Password</label>
              <div className="relative mt-1">
                <input className="input pr-10" type={showCurrent ? 'text' : 'password'}
                  value={pwForm.current}
                  onChange={e => setPwForm(f => ({ ...f, current: e.target.value }))}
                  placeholder="Your current password"
                  autoComplete="current-password"/>
                <EyeBtn show={showCurrent} onToggle={() => setShowCurrent(v => !v)}/>
              </div>
            </div>

            {/* New password + strength bar */}
            <div>
              <label className="label">New Password</label>
              <div className="relative mt-1">
                <input className="input pr-10" type={showNew ? 'text' : 'password'}
                  value={pwForm.password}
                  onChange={e => setPwForm(f => ({ ...f, password: e.target.value }))}
                  placeholder="New password"
                  autoComplete="new-password"/>
                <EyeBtn show={showNew} onToggle={() => setShowNew(v => !v)}/>
              </div>
              <PasswordStrengthBar pw={pwForm.password}/>
            </div>

            {/* Confirm */}
            <div>
              <label className="label">Confirm New Password</label>
              <div className="relative mt-1">
                <input
                  className={`input pr-10 ${pwForm.confirm.length > 0 ? (pwRules.match ? 'border-brand-300' : 'border-red-300') : ''}`}
                  type={showConfirm ? 'text' : 'password'}
                  value={pwForm.confirm}
                  onChange={e => setPwForm(f => ({ ...f, confirm: e.target.value }))}
                  placeholder="Repeat new password"
                  autoComplete="new-password"/>
                <EyeBtn show={showConfirm} onToggle={() => setShowConfirm(v => !v)}/>
              </div>
              {pwForm.confirm.length > 0 && (
                <div className={`flex items-center gap-1.5 mt-1.5 text-xs font-medium ${pwRules.match ? 'text-brand-600' : 'text-red-500'}`}>
                  {pwRules.match ? (
                    <><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>Passwords match</>
                  ) : (
                    <><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>Passwords do not match</>
                  )}
                </div>
              )}
            </div>

            <button type="submit" disabled={pwLoading}
              className="btn-primary text-sm py-2 px-5">
              {pwLoading ? (
                <span className="flex items-center gap-2"><span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin"/>Updating…</span>
              ) : 'Update Password'}
            </button>
          </form>
        </SectionCard>

        {/* ── Account details ── */}
        <SectionCard title="Account Details">
          <dl className="space-y-0">
            {[
              { label: 'Account Role',   value: user?.role,           badge: user?.role === 'admin' ? 'bg-purple-50 text-purple-700 border-purple-200' : 'bg-gray-100 text-gray-600 border-gray-200' },
              { label: 'Identity Level', value: user?.identity_level, badge: user?.identity_level === 'AES' ? 'bg-brand-50 text-brand-700 border-brand-200' : 'bg-blue-50 text-blue-700 border-blue-200' },
              { label: 'Phone Verified', value: user?.phone_verified ? 'Verified' : 'Not verified', badge: user?.phone_verified ? 'bg-brand-50 text-brand-700 border-brand-200' : 'bg-gray-100 text-gray-500 border-gray-200' },
            ].map(row => (
              <div key={row.label} className="flex items-center justify-between py-3.5 border-b border-gray-50 last:border-0">
                <dt className="text-sm text-gray-500">{row.label}</dt>
                <dd>
                  <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-semibold border capitalize ${row.badge}`}>
                    {row.value}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        </SectionCard>

      </div>
    </Layout>
  );
}


