import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { authApi } from '../api/auth';
import toast from 'react-hot-toast';
import { Layout } from '../components/Layout';
import { Eye, EyeOff, Shield, User, Lock, CheckCircle2, Circle, ChevronRight, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

// ─── Types ───────────────────────────────────────────────────────────────────
type IdentityLevel = 'NONE' | 'SES' | 'AES';

// ─── Identity progress (light version) ───────────────────────────────────────
const LEVELS: { key: IdentityLevel; label: string; desc: string; dot: string; ring: string }[] = [
  { key: 'NONE', label: 'None', desc: 'Account created',    dot: 'bg-gray-300',   ring: 'ring-gray-100' },
  { key: 'SES',  label: 'SES',  desc: 'Email verified',     dot: 'bg-blue-500',   ring: 'ring-blue-100' },
  { key: 'AES',  label: 'AES',  desc: 'Phone + ID verified',dot: 'bg-brand-600',  ring: 'ring-brand-100' },
];

function IdentityProgress({ level }: { level: string }) {
  const idx = LEVELS.findIndex(l => l.key === level);
  return (
    <div className="flex items-center w-full">
      {LEVELS.map((l, i) => {
        const done = i <= idx;
        const active = i === idx;
        return (
          <React.Fragment key={l.key}>
            <div className="flex flex-col items-center flex-shrink-0">
              <div className={`relative w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold ring-2 transition-all duration-300
                ${done ? `${l.dot} text-white ${l.ring} ${active ? 'scale-110 shadow-md' : ''}` : 'bg-gray-100 text-gray-400 ring-gray-100'}`}>
                {done && i < idx
                  ? <CheckCircle2 className="w-4 h-4" />
                  : <span className="text-[11px] font-bold">{l.label[0]}</span>}
              </div>
              <p className={`mt-1.5 text-[10px] font-semibold ${done ? (active ? 'text-brand-700' : 'text-gray-500') : 'text-gray-300'}`}>{l.label}</p>
              <p className={`text-[9px] leading-tight text-center max-w-[60px] ${done ? 'text-gray-400' : 'text-gray-200'}`}>{l.desc}</p>
            </div>
            {i < LEVELS.length - 1 && (
              <div className="flex-1 mx-2 mb-7 h-px relative overflow-hidden rounded-full bg-gray-100">
                <motion.div
                  className="absolute inset-y-0 left-0 rounded-full bg-brand-400"
                  initial={{ width: 0 }}
                  animate={{ width: i < idx ? '100%' : '0%' }}
                  transition={{ duration: 0.7, delay: i * 0.2, ease: 'easeOut' }}
                />
              </div>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

// ─── Password strength ────────────────────────────────────────────────────────
function PasswordStrengthBar({ pw }: { pw: string }) {
  if (!pw.length) return null;
  const checks = {
    length:  pw.length >= 8,
    number:  /[0-9]/.test(pw),
    special: /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(pw),
  };
  const met = Object.values(checks).filter(Boolean).length;
  const levels = [
    { label: 'Weak',   color: 'bg-red-400',   text: 'text-red-400',    hint: 'Too weak — add length, numbers, or symbols' },
    { label: 'Fair',   color: 'bg-amber-400', text: 'text-amber-400',  hint: 'Getting there — try adding a special character' },
    { label: 'Strong', color: 'bg-emerald-400',text: 'text-emerald-400',hint: 'Strong password ✓' },
  ];
  const s = levels[met - 1] ?? levels[0];
  return (
    <div className="mt-2 space-y-1.5">
      <div className="flex gap-1">
        {[0, 1, 2].map(i => (
          <div key={i} className={`flex-1 h-1 rounded-full transition-all duration-300 ${i < met ? s.color : 'bg-gray-100'}`} />
        ))}
      </div>
      <div className="flex items-center justify-between">
        <p className="text-xs text-gray-400">{s.hint}</p>
        <span className={`text-xs font-semibold ${s.text}`}>{s.label}</span>
      </div>
    </div>
  );
}

// ─── Eye toggle ───────────────────────────────────────────────────────────────
function EyeBtn({ show, onToggle }: { show: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle}
      className="absolute inset-y-0 right-3 flex items-center text-gray-400 hover:text-gray-600 transition-colors">
      {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
    </button>
  );
}

// ─── Input with icon ──────────────────────────────────────────────────────────
function IconInput({ icon, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { icon: React.ReactNode }) {
  return (
    <div className="relative">
      <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none text-gray-400">{icon}</div>
      <input
        {...props}
        className={`input pl-9 ${props.disabled ? 'bg-gray-50 text-gray-400 cursor-not-allowed' : ''} ${props.className ?? ''}`}
      />
    </div>
  );
}

// ─── Section card ─────────────────────────────────────────────────────────────
function SectionCard({
  title, subtitle, icon, children, badge,
}: { title: string; subtitle?: string; icon?: React.ReactNode; children: React.ReactNode; badge?: React.ReactNode }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-card overflow-hidden">
      <div className="px-6 py-4 border-b border-gray-100 flex items-center gap-3">
        {icon && (
          <div className="w-8 h-8 rounded-lg bg-brand-50 flex items-center justify-center text-brand-600 flex-shrink-0">
            {icon}
          </div>
        )}
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-gray-900">{title}</h2>
            {badge}
          </div>
          {subtitle && <p className="text-xs text-gray-400 mt-0.5">{subtitle}</p>}
        </div>
      </div>
      <div className="p-6">{children}</div>
    </div>
  );
}

// ─── Checklist item ───────────────────────────────────────────────────────────
function CheckItem({ label, done, action }: { label: string; done: boolean; action: string | null }) {
  return (
    <div className="flex items-center gap-3 group">
      <div className={`w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 transition-all ${
        done ? 'bg-brand-500 shadow-sm' : 'bg-gray-100 border border-gray-200'
      }`}>
        {done
          ? <CheckCircle2 className="w-3.5 h-3.5 text-white" />
          : <Circle className="w-3 h-3 text-gray-300" />}
      </div>
      <span className={`text-sm flex-1 ${done ? 'text-gray-700' : 'text-gray-400'}`}>{label}</span>
      {!done && action && (
        <Link to={action}
          className="flex items-center gap-0.5 text-xs text-brand-600 hover:text-brand-700 font-medium transition-colors opacity-0 group-hover:opacity-100">
          Complete <ChevronRight className="w-3 h-3" />
        </Link>
      )}
      {done && <CheckCircle2 className="w-3.5 h-3.5 text-brand-400 flex-shrink-0" />}
    </div>
  );
}


// ─── Geometric background shape (adapted from 21st.dev Geometric component) ──
function ElegantShape({
  className = '',
  delay = 0,
  width = 400,
  height = 100,
  rotate = 0,
  gradient = 'from-brand-300/20',
}: {
  className?: string;
  delay?: number;
  width?: number;
  height?: number;
  rotate?: number;
  gradient?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -120, rotate: rotate - 15 }}
      animate={{ opacity: 1, y: 0, rotate }}
      transition={{ duration: 2.4, delay, ease: [0.23, 0.86, 0.39, 0.96] as [number,number,number,number], opacity: { duration: 1.2 } }}
      className={`absolute pointer-events-none ${className}`}
    >
      <motion.div
        animate={{ y: [0, 18, 0] }}
        transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
        style={{ width, height }}
        className="relative"
      >
        <div className={[
          'absolute inset-0 rounded-full',
          'bg-gradient-to-r to-transparent',
          gradient,
          'backdrop-blur-[1px] border border-white/60',
          'shadow-[0_4px_24px_0_rgba(22,163,74,0.08)]',
          'after:absolute after:inset-0 after:rounded-full',
          'after:bg-[radial-gradient(circle_at_50%_50%,rgba(255,255,255,0.5),transparent_70%)]',
        ].join(' ')} />
      </motion.div>
    </motion.div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export function Profile() {
  const { user, refreshUser } = useAuth();
  const [nameForm, setNameForm]     = useState({ full_name: user?.full_name || '' });
  const [nameLoading, setNameLoading] = useState(false);
  const [nameSaved, setNameSaved]   = useState(false);
  const [pwForm, setPwForm]         = useState({ current: '', password: '', confirm: '' });
  const [pwLoading, setPwLoading]   = useState(false);
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew]         = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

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
      setNameSaved(true);
      setTimeout(() => setNameSaved(false), 2500);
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

  const level = (user?.identity_level || 'NONE') as IdentityLevel;
  const levelConfig: Record<IdentityLevel, { badge: string; label: string }> = {
    NONE: { badge: 'bg-gray-100 text-gray-500 border-gray-200',       label: 'Unverified' },
    SES:  { badge: 'bg-blue-50 text-blue-700 border-blue-200',         label: 'Standard Electronic' },
    AES:  { badge: 'bg-brand-50 text-brand-700 border-brand-200',      label: 'Advanced Electronic' },
  };
  const lc = levelConfig[level];

  const checks = [
    { label: 'Email verified',          done: true,                            action: null },
    { label: 'Phone number verified',   done: !!user?.phone_verified,          action: '/verify-identity' },
    { label: 'Government ID approved',  done: level === 'AES',                 action: '/verify-identity' },
  ];
  const checksDone = checks.filter(c => c.done).length;

  const stagger = (i: number) => ({ initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.4, delay: i * 0.06, ease: [0.16, 1, 0.3, 1] as [number,number,number,number] } });

  return (
    <Layout>
      {/* ── Geometric background (21st.dev Geometric pattern, light-adapted) ── */}
      <div className="fixed inset-0 -z-10 pointer-events-none overflow-hidden">
        {/* Base soft gradient wash */}
        <div className="absolute inset-0 bg-gradient-to-br from-brand-50/60 via-gray-50 to-emerald-50/40" />

        {/* Floating pill shapes */}
        <ElegantShape delay={0.3} width={580} height={130} rotate={12}
          gradient="from-brand-300/20"
          className="left-[-8%] top-[18%]" />

        <ElegantShape delay={0.5} width={460} height={110} rotate={-14}
          gradient="from-emerald-300/15"
          className="right-[-4%] top-[62%]" />

        <ElegantShape delay={0.4} width={280} height={70} rotate={-8}
          gradient="from-teal-300/15"
          className="left-[8%] bottom-[8%]" />

        <ElegantShape delay={0.6} width={200} height={55} rotate={22}
          gradient="from-brand-200/20"
          className="right-[18%] top-[8%]" />

        <ElegantShape delay={0.7} width={150} height={40} rotate={-20}
          gradient="from-cyan-300/12"
          className="left-[22%] top-[4%]" />

        {/* Radial ambient glow behind shapes */}
        <div className="absolute top-0 right-0 w-[500px] h-[500px] rounded-full bg-brand-100/30 blur-3xl" />
        <div className="absolute bottom-0 left-0 w-[400px] h-[400px] rounded-full bg-emerald-100/20 blur-3xl" />
      </div>

      <div className="max-w-2xl space-y-5 fade-in-up">

        {/* ── Heading ── */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 tracking-tight">Profile</h1>
            <p className="text-sm text-gray-400 mt-0.5">Manage your account and security settings</p>
          </div>
          {level === 'AES' && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-brand-50 text-brand-700 text-xs font-semibold border border-brand-200">
              <Sparkles className="w-3 h-3" /> Fully Verified
            </span>
          )}
        </div>

        {/* ══════════════════════════════════════════════════════════════
            HERO CARD — clean light version
        ═════════════════════════════════════════════════════════════ */}
        <motion.div {...stagger(0)} className="rounded-2xl overflow-hidden shadow-card border border-gray-100">

          {/* Green gradient header */}
          <div className="relative bg-gradient-to-br from-brand-600 via-brand-600 to-emerald-500 px-6 pt-6 pb-8">
            {/* Subtle radial overlay for depth */}
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(255,255,255,0.12),transparent_60%)]" />

            <div className="relative flex items-start gap-5">
              {/* Avatar */}
              <div className="relative flex-shrink-0">
                <div className="w-20 h-20 rounded-2xl bg-white/15 border-2 border-white/30 flex items-center justify-center text-white text-2xl font-bold shadow-lg backdrop-blur-sm">
                  {initials}
                </div>
                {level === 'AES' && (
                  <div className="absolute -bottom-1.5 -right-1.5 w-6 h-6 rounded-full bg-white border-2 border-brand-500 flex items-center justify-center shadow">
                    <svg className="w-3 h-3 text-brand-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
                  </div>
                )}
              </div>

              {/* Name / email / badges */}
              <div className="flex-1 min-w-0 pt-1">
                <h2 className="text-xl font-bold text-white tracking-tight truncate">{user?.full_name}</h2>
                <p className="text-sm text-white/60 mt-0.5 truncate">{user?.email}</p>
                <div className="flex flex-wrap items-center gap-2 mt-3">
                  <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${lc.badge}`}>
                    <Shield className="w-3 h-3" />
                    {level} · {lc.label}
                  </span>
                  {user?.role === 'admin' && (
                    <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white/15 text-white border border-white/25">
                      Admin
                    </span>
                  )}
                  {user?.phone_verified && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white/10 text-white/70 border border-white/15">
                      <svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"/></svg>
                      Phone
                    </span>
                  )}
                </div>
              </div>

              {/* Upgrade CTA */}
              {level !== 'AES' && (
                <Link to="/verify-identity"
                  className="flex-shrink-0 mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-brand-700 text-sm font-semibold hover:bg-brand-50 active:scale-95 transition-all shadow-sm">
                  <Sparkles className="w-3.5 h-3.5" />
                  Upgrade
                </Link>
              )}
            </div>
          </div>

          {/* Identity progress — white tray that overlaps the header */}
          <div className="bg-white px-6 pt-5 pb-5 -mt-3 rounded-t-2xl relative">
            <div className="flex items-center justify-between mb-4">
              <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-widest">Identity Level</p>
              <p className="text-[11px] text-gray-400">
                {level === 'AES' ? 'Maximum assurance reached' : 'Upgrade for higher trust'}
              </p>
            </div>
            <IdentityProgress level={level} />
          </div>
        </motion.div>

        {/* ── Personal information ── */}
        <motion.div {...stagger(1)}>
          <SectionCard
            title="Personal Information"
            subtitle="Your display name across InfoSign"
            icon={<User className="w-4 h-4" />}
          >
            <form onSubmit={handleNameSave} className="space-y-4">
              <div>
                <label className="label">Full Name</label>
                <IconInput
                  icon={<User className="w-4 h-4" />}
                  value={nameForm.full_name}
                  onChange={e => setNameForm({ full_name: e.target.value })}
                  placeholder="Your full name"
                />
              </div>
              <div>
                <label className="label">Email Address</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none text-gray-300">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/></svg>
                  </div>
                  <input className="input pl-9 pr-16 bg-gray-50 text-gray-400 cursor-not-allowed" value={user?.email || ''} disabled />
                  <div className="absolute inset-y-0 right-3 flex items-center">
                    <span className="text-[10px] font-medium text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded-md border border-gray-200">locked</span>
                  </div>
                </div>
                <p className="text-xs text-gray-400 mt-1.5">Email cannot be changed after registration</p>
              </div>
              <div className="flex items-center gap-3 pt-1">
                <button type="submit" disabled={nameLoading} className="btn-primary text-sm py-2 px-5">
                  {nameLoading
                    ? <span className="flex items-center gap-2"><span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />Saving…</span>
                    : 'Save Changes'}
                </button>
                <AnimatePresence>
                  {nameSaved && (
                    <motion.span
                      initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}
                      className="flex items-center gap-1.5 text-xs text-emerald-600 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Saved
                    </motion.span>
                  )}
                </AnimatePresence>
              </div>
            </form>
          </SectionCard>
        </motion.div>

        {/* ── Security ── */}
        <motion.div {...stagger(2)}>
          <SectionCard
            title="Change Password"
            subtitle="Use 8+ characters with a number and special character"
            icon={<Lock className="w-4 h-4" />}
          >
            <form onSubmit={handlePasswordChange} className="space-y-4">
              {/* Current password */}
              <div>
                <label className="label">Current Password</label>
                <div className="relative mt-1">
                  <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none text-gray-400">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    className="input pl-9 pr-10"
                    type={showCurrent ? 'text' : 'password'}
                    value={pwForm.current}
                    onChange={e => setPwForm(f => ({ ...f, current: e.target.value }))}
                    placeholder="Your current password"
                    autoComplete="current-password"
                  />
                  <EyeBtn show={showCurrent} onToggle={() => setShowCurrent(v => !v)} />
                </div>
              </div>

              {/* New password */}
              <div>
                <label className="label">New Password</label>
                <div className="relative mt-1">
                  <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none text-gray-400">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    className="input pl-9 pr-10"
                    type={showNew ? 'text' : 'password'}
                    value={pwForm.password}
                    onChange={e => setPwForm(f => ({ ...f, password: e.target.value }))}
                    placeholder="Choose a strong password"
                    autoComplete="new-password"
                  />
                  <EyeBtn show={showNew} onToggle={() => setShowNew(v => !v)} />
                </div>
                <PasswordStrengthBar pw={pwForm.password} />
              </div>

              {/* Confirm password */}
              <div>
                <label className="label">Confirm New Password</label>
                <div className="relative mt-1">
                  <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none text-gray-400">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    className={`input pl-9 pr-10 transition-colors ${
                      pwForm.confirm.length > 0
                        ? pwRules.match ? 'border-brand-300 focus:border-brand-500' : 'border-red-300 focus:border-red-400'
                        : ''
                    }`}
                    type={showConfirm ? 'text' : 'password'}
                    value={pwForm.confirm}
                    onChange={e => setPwForm(f => ({ ...f, confirm: e.target.value }))}
                    placeholder="Repeat new password"
                    autoComplete="new-password"
                  />
                  <EyeBtn show={showConfirm} onToggle={() => setShowConfirm(v => !v)} />
                </div>
                <AnimatePresence>
                  {pwForm.confirm.length > 0 && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
                      className={`flex items-center gap-1.5 mt-1.5 text-xs font-medium overflow-hidden ${pwRules.match ? 'text-brand-600' : 'text-red-500'}`}>
                      {pwRules.match
                        ? <><CheckCircle2 className="w-3.5 h-3.5" />Passwords match</>
                        : <><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>Passwords do not match</>}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div className="pt-1">
                <button type="submit" disabled={pwLoading} className="btn-primary text-sm py-2 px-5">
                  {pwLoading
                    ? <span className="flex items-center gap-2"><span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />Updating…</span>
                    : 'Update Password'}
                </button>
              </div>
            </form>
          </SectionCard>
        </motion.div>

        {/* ── Security checklist ── */}
        <motion.div {...stagger(3)}>
          <div className="bg-white rounded-2xl border border-gray-100 shadow-card overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100 flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-brand-50 flex items-center justify-center flex-shrink-0">
                <Shield className="w-4 h-4 text-brand-600" />
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-gray-900">Security Checklist</h2>
                  <span className="text-xs font-medium text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">
                    {checksDone}/{checks.length} complete
                  </span>
                </div>
                {/* Mini progress bar */}
                <div className="mt-2 h-1 bg-gray-100 rounded-full overflow-hidden">
                  <motion.div
                    className="h-full bg-brand-500 rounded-full"
                    initial={{ width: 0 }}
                    animate={{ width: `${(checksDone / checks.length) * 100}%` }}
                    transition={{ duration: 0.8, ease: 'easeOut', delay: 0.3 }}
                  />
                </div>
              </div>
            </div>
            <div className="p-6 space-y-4">
              {checks.map(item => (
                <CheckItem key={item.label} {...item} />
              ))}
            </div>
          </div>
        </motion.div>

      </div>
    </Layout>
  );
}
