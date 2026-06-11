import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { authApi } from '../api/auth';
import toast from 'react-hot-toast';
import { motion, easeOut } from 'framer-motion';
import { Eye, EyeOff, UserPlus } from 'lucide-react';

const container = { hidden: {}, show: { transition: { staggerChildren: 0.07 } } };
const item = { hidden: { opacity: 0, y: 16 }, show: { opacity: 1, y: 0, transition: { duration: 0.42, ease: easeOut } } };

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
          <div className={`h-full ${s.bar} rounded-full transition-all duration-300 ${barWidths[met - 1]}`} />
        </div>
        <span className={`text-xs font-semibold w-12 text-right tabular-nums ${s.text}`}>{s.label}</span>
      </div>
      <p className="text-xs text-gray-400">{s.hint}</p>
    </div>
  );
}

// ── Left panel feature card ──────────────────────────────────────────────────
function FeatureCard({ icon, label, sub, delay }: { icon: string; label: string; sub: string; delay: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, x: -16 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay, duration: 0.45, ease: easeOut }}
      className="flex items-center gap-4 bg-white/10 backdrop-blur-sm border border-white/20 rounded-2xl px-5 py-4"
    >
      <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center flex-shrink-0">
        <svg className="w-4.5 h-4.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d={icon}/>
        </svg>
      </div>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-white leading-tight">{label}</p>
        <p className="text-xs mt-0.5 leading-snug" style={{ color: 'rgba(255,255,255,0.65)' }}>{sub}</p>
      </div>
    </motion.div>
  );
}

// ── Focused input wrapper ────────────────────────────────────────────────────
function InputField({
  label, type = 'text', placeholder, value, onChange, required, autoComplete,
  icon, rightSlot, focused, onFocus, onBlur, minLength,
}: {
  label: string; type?: string; placeholder: string; value: string;
  onChange: (v: string) => void; required?: boolean; autoComplete?: string;
  icon: string; rightSlot?: React.ReactNode; focused: boolean;
  onFocus: () => void; onBlur: () => void; minLength?: number;
}) {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1.5">
        {label} {required && <span className="text-red-400 ml-0.5">*</span>}
      </label>
      <div className={`relative rounded-xl border transition-all duration-200 ${
        focused
          ? 'border-brand-500 ring-2 ring-brand-100 bg-white shadow-sm'
          : 'border-gray-200 hover:border-gray-300 bg-gray-50/60'
      }`}>
        <svg className={`absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 flex-shrink-0 transition-colors pointer-events-none ${
          focused ? 'text-brand-500' : 'text-gray-400'
        }`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
          <path strokeLinecap="round" strokeLinejoin="round" d={icon}/>
        </svg>
        <input
          type={type}
          placeholder={placeholder}
          value={value}
          onChange={e => onChange(e.target.value)}
          onFocus={onFocus}
          onBlur={onBlur}
          required={required}
          autoComplete={autoComplete}
          minLength={minLength}
          className="block w-full pl-10 pr-10 py-3 text-sm text-gray-900 placeholder-gray-400 bg-transparent focus:outline-none rounded-xl"
        />
        {rightSlot && (
          <div className="absolute inset-y-0 right-3 flex items-center">
            {rightSlot}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Main Register component ──────────────────────────────────────────────────
export function Register() {
  const [form, setForm] = useState({ email: '', password: '', full_name: '' });
  const [edisclosure, setEdisclosure] = useState(false);
  const [discExpanded, setDiscExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [focused, setFocused] = useState<'name' | 'email' | 'password' | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!edisclosure) { toast.error('Please accept the eDisclosure to continue'); return; }
    setLoading(true);
    try {
      await authApi.register(form.email, form.password, form.full_name, edisclosure);
      setDone(true);
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Registration failed');
    } finally { setLoading(false); }
  };

  // ── Success screen ─────────────────────────────────────────────────────────
  if (done) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-brand-50 via-white to-emerald-50 p-4">
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.45 }}
          className="bg-white rounded-3xl border border-gray-100 shadow-modal p-10 max-w-sm w-full text-center"
        >
          {/* Animated envelope icon */}
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ delay: 0.1, type: 'spring', stiffness: 220, damping: 18 }}
            className="w-20 h-20 bg-brand-50 rounded-full flex items-center justify-center mx-auto mb-6 relative"
          >
            <div className="absolute inset-0 rounded-full bg-brand-100 animate-ping opacity-30" />
            <svg className="w-9 h-9 text-brand-600 relative z-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/>
            </svg>
          </motion.div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2 tracking-tight">Check your inbox</h2>
          <p className="text-sm text-gray-500 leading-relaxed mb-1">
            We sent a verification link to
          </p>
          <p className="text-sm font-semibold text-brand-700 mb-6 break-all">{form.email}</p>
          <div className="bg-brand-50 border border-brand-100 rounded-xl p-3 mb-6 text-xs text-brand-700 flex items-start gap-2 text-left">
            <svg className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-brand-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
            Click the link in the email to verify your account and unlock signing.
          </div>
          <Link to="/login" className="btn-primary w-full justify-center py-3">Back to Sign In</Link>
        </motion.div>
      </div>
    );
  }

  // ── Registration form ──────────────────────────────────────────────────────
  return (
    <div className="min-h-screen w-full flex bg-white overflow-hidden">

      {/* ── Left panel — rich brand panel ── */}
      <div className="hidden lg:flex w-[46%] relative flex-col items-center justify-center overflow-hidden flex-shrink-0"
        style={{ background: 'linear-gradient(145deg, #14532d 0%, #15803d 35%, #16a34a 65%, #059669 100%)' }}>

        {/* Dot grid overlay */}
        <div className="absolute inset-0 pointer-events-none" style={{
          backgroundImage: 'radial-gradient(circle, rgba(255,255,255,0.10) 1px, transparent 1px)',
          backgroundSize: '22px 22px',
        }} />

        {/* Decorative blobs */}
        <motion.div
          animate={{ scale: [1, 1.15, 1], opacity: [0.15, 0.25, 0.15] }}
          transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -top-24 -right-20 w-80 h-80 rounded-full pointer-events-none"
          style={{ background: 'radial-gradient(circle, rgba(255,255,255,0.2) 0%, transparent 70%)' }}
        />
        <motion.div
          animate={{ scale: [1, 1.1, 1], opacity: [0.10, 0.18, 0.10] }}
          transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut', delay: 3 }}
          className="absolute -bottom-16 left-1/4 w-60 h-60 rounded-full pointer-events-none"
          style={{ background: 'radial-gradient(circle, rgba(255,255,255,0.18) 0%, transparent 70%)' }}
        />

        {/* Content */}
        <div className="relative z-10 flex flex-col px-12 max-w-md w-full">
          {/* Logo */}
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="flex items-center gap-3 mb-14"
          >
            <div className="w-10 h-10 rounded-xl bg-white/20 border border-white/30 flex items-center justify-center backdrop-blur-sm">
              <svg className="w-5 h-5 text-white" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
              </svg>
            </div>
            <span className="text-lg font-bold text-white tracking-tight">InfoSign</span>
          </motion.div>

          {/* Headline */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15, duration: 0.55 }}
            className="mb-10"
          >
            <h1 className="text-4xl font-bold text-white tracking-tight leading-tight mb-4">
              Sign documents<br />the secure way.
            </h1>
            <p className="text-base leading-relaxed" style={{ color: 'rgba(255,255,255,0.72)' }}>
              PKI cryptography, full audit trails, and real-time collaboration — enterprise-grade signing for everyone.
            </p>
          </motion.div>

          {/* Feature cards */}
          <div className="flex flex-col gap-3">
            <FeatureCard delay={0.3} icon="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z"
              label="PKI-backed signatures" sub="SHA-256 · RSA-2048 · PKCS#7 / ISO 32000" />
            <FeatureCard delay={0.4} icon="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"
              label="Immutable audit trail" sub="Every action timestamped and cryptographically sealed" />
            <FeatureCard delay={0.5} icon="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
              label="AES-256 encryption" sub="Files encrypted at rest and in transit" />
          </div>

          {/* Trust footer */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.65, duration: 0.4 }}
            className="mt-10 flex items-center gap-2"
          >
            <svg className="w-3.5 h-3.5 text-brand-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
            <span className="text-xs font-medium" style={{ color: 'rgba(255,255,255,0.55)' }}>Free to start · No credit card required</span>
          </motion.div>
        </div>
      </div>

      {/* ── Right panel — form ── */}
      <div className="flex-1 flex items-center justify-center p-6 lg:p-10 bg-white overflow-y-auto">
        <motion.div
          variants={container}
          initial="hidden"
          animate="show"
          className="w-full max-w-[420px] py-8"
        >

          {/* Mobile logo */}
          <motion.div variants={item} className="flex items-center gap-2.5 mb-10 lg:hidden">
            <div className="w-9 h-9 bg-brand-600 rounded-xl flex items-center justify-center shadow-sm">
              <svg className="w-5 h-5 text-white" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd"/></svg>
            </div>
            <span className="text-lg font-bold text-gray-900">InfoSign</span>
          </motion.div>

          {/* Heading */}
          <motion.div variants={item} className="mb-8">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-brand-50 border border-brand-100 mb-4">
              <span className="w-1.5 h-1.5 rounded-full bg-brand-500" />
              <span className="text-xs font-semibold text-brand-700">Free account — no card needed</span>
            </div>
            <h2 className="text-3xl font-bold text-gray-900 tracking-tight leading-tight">Create your account</h2>
            <p className="text-sm text-gray-500 mt-2">Start signing documents securely in minutes.</p>
          </motion.div>

          {/* Form */}
          <form onSubmit={handleSubmit}>
            <div className="space-y-5">

              {/* Full Name */}
              <motion.div variants={item}>
                <InputField
                  label="Full Name"
                  placeholder="Jane Doe"
                  value={form.full_name}
                  onChange={v => setForm(f => ({ ...f, full_name: v }))}
                  required
                  autoComplete="name"
                  icon="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
                  focused={focused === 'name'}
                  onFocus={() => setFocused('name')}
                  onBlur={() => setFocused(null)}
                />
              </motion.div>

              {/* Email */}
              <motion.div variants={item}>
                <InputField
                  label="Email Address"
                  type="email"
                  placeholder="you@company.com"
                  value={form.email}
                  onChange={v => setForm(f => ({ ...f, email: v }))}
                  required
                  autoComplete="email"
                  icon="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
                  focused={focused === 'email'}
                  onFocus={() => setFocused('email')}
                  onBlur={() => setFocused(null)}
                />
              </motion.div>

              {/* Password */}
              <motion.div variants={item}>
                <InputField
                  label="Password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Minimum 8 characters"
                  value={form.password}
                  onChange={v => setForm(f => ({ ...f, password: v }))}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  icon="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                  focused={focused === 'password'}
                  onFocus={() => setFocused('password')}
                  onBlur={() => setFocused(null)}
                  rightSlot={
                    <button
                      type="button"
                      onClick={() => setShowPassword(v => !v)}
                      className="text-gray-400 hover:text-gray-600 transition-colors p-0.5"
                    >
                      {showPassword
                        ? <EyeOff className="w-4 h-4" />
                        : <Eye className="w-4 h-4" />}
                    </button>
                  }
                />
                <PasswordStrengthBar pw={form.password} />
              </motion.div>

              {/* eDisclosure */}
              <motion.div variants={item}>
                <div className="rounded-xl border border-gray-200 overflow-hidden bg-gray-50/40">
                  <button
                    type="button"
                    onClick={() => setDiscExpanded(v => !v)}
                    className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-gray-50 transition-colors"
                  >
                    <div className="w-7 h-7 rounded-lg bg-amber-50 border border-amber-100 flex items-center justify-center flex-shrink-0">
                      <svg className="w-3.5 h-3.5 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
                    </div>
                    <span className="flex-1 text-sm font-medium text-gray-700">eDisclosure — Electronic Records &amp; Signatures</span>
                    <svg className={`w-4 h-4 text-gray-400 flex-shrink-0 transition-transform duration-200 ${discExpanded ? 'rotate-180' : ''}`}
                      fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7"/>
                    </svg>
                  </button>
                  {discExpanded && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.2 }}
                      className="px-4 pb-4 border-t border-gray-100 pt-3"
                    >
                      <p className="text-xs text-gray-500 leading-relaxed">
                        By creating an account, you consent to use electronic signatures and records in place of traditional paper documents. Your electronic signature has the same legal effect as your handwritten signature. Documents signed electronically are legally binding. You have the right to request paper copies and can withdraw consent at any time by contacting support.
                      </p>
                    </motion.div>
                  )}
                </div>

                {/* Checkbox */}
                <label className={`flex items-start gap-3 mt-3 p-3 rounded-xl border cursor-pointer transition-all duration-150 ${
                  edisclosure
                    ? 'bg-brand-50 border-brand-200'
                    : 'bg-white border-gray-200 hover:border-gray-300'
                }`}>
                  <div className={`mt-0.5 w-4 h-4 rounded border-2 flex items-center justify-center flex-shrink-0 transition-all duration-150 ${
                    edisclosure ? 'bg-brand-600 border-brand-600' : 'border-gray-300 bg-white'
                  }`}>
                    {edisclosure && (
                      <svg className="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/>
                      </svg>
                    )}
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={edisclosure}
                      onChange={e => setEdisclosure(e.target.checked)}
                    />
                  </div>
                  <span className={`text-sm leading-relaxed transition-colors ${edisclosure ? 'text-brand-800 font-medium' : 'text-gray-600'}`}>
                    I have read and agree to the Electronic Records and Signature Disclosure.
                    <span className="text-red-400 ml-0.5">*</span>
                  </span>
                </label>
              </motion.div>

              {/* Submit */}
              <motion.div variants={item}>
                <motion.button
                  type="submit"
                  disabled={loading || !edisclosure}
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.99 }}
                  className="btn-primary w-full py-3.5 text-base relative overflow-hidden group shadow-md shadow-brand-200/60 hover:shadow-lg hover:shadow-brand-200/80 transition-shadow disabled:shadow-none"
                >
                  {/* Shimmer effect */}
                  <span className="absolute inset-0 bg-white/10 translate-x-[-100%] group-hover:translate-x-[100%] transition-transform duration-700 skew-x-12 pointer-events-none" />
                  <span className="relative flex items-center justify-center gap-2">
                    {loading ? (
                      <>
                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"/>
                        Creating account…
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-4 h-4" />
                        Create Account
                      </>
                    )}
                  </span>
                </motion.button>
              </motion.div>

            </div>
          </form>

          {/* Divider + sign-in link */}
          <motion.div variants={item} className="flex items-center gap-3 my-6">
            <div className="flex-1 h-px bg-gray-100"/>
            <span className="text-xs text-gray-400 font-medium">Already have an account?</span>
            <div className="flex-1 h-px bg-gray-100"/>
          </motion.div>

          <motion.div variants={item}>
            <Link to="/login"
              className="block w-full py-3 rounded-xl border-2 border-gray-200 hover:border-brand-300 bg-white hover:bg-brand-50/60 text-center text-sm font-semibold text-gray-600 hover:text-brand-700 transition-all duration-200"
            >
              Sign in instead
            </Link>
          </motion.div>

          {/* Legal */}
          <motion.p variants={item} className="text-[11px] text-center text-gray-400 mt-6 leading-relaxed">
            By creating an account you agree to our{' '}
            <span className="text-gray-500 underline underline-offset-2 cursor-pointer hover:text-gray-700">Terms of Service</span>
            {' '}and{' '}
            <span className="text-gray-500 underline underline-offset-2 cursor-pointer hover:text-gray-700">Privacy Policy</span>.
          </motion.p>

        </motion.div>
      </div>
    </div>
  );
}
