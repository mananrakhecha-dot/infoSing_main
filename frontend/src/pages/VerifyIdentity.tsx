import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { authApi } from '../api/auth';
import toast from 'react-hot-toast';
import { Layout } from '../components/Layout';
import { IdentityBadge } from '../components/StatusBadge';
import { motion } from 'framer-motion';

type Step = 'overview' | 'phone' | 'otp' | 'done';

const STEP_LABELS = ['Phone', 'Verify'];

// ── 6-box OTP input ─────────────────────────────────────────────────────────
function OtpBoxes({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const refs = useRef<(HTMLInputElement | null)[]>(Array(6).fill(null));
  // Build a stable 6-element array regardless of value length
  const digits = Array(6).fill('').map((_, i) => value[i] ?? '');

  const handleKey = (i: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      if (digits[i]) {
        const next = [...digits]; next[i] = '';
        onChange(next.join(''));
      } else if (i > 0) {
        refs.current[i - 1]?.focus();
        const next = [...digits]; next[i - 1] = '';
        onChange(next.join(''));
      }
    } else if (e.key === 'ArrowLeft' && i > 0) { refs.current[i - 1]?.focus(); }
    else if (e.key === 'ArrowRight' && i < 5) { refs.current[i + 1]?.focus(); }
  };

  const handleChange = (i: number, raw: string) => {
    const ch = raw.replace(/\D/g, '').slice(-1);
    if (!ch) return;
    const next = [...digits]; next[i] = ch;
    onChange(next.join(''));
    if (i < 5) setTimeout(() => refs.current[i + 1]?.focus(), 0);
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (pasted) { onChange(pasted); setTimeout(() => refs.current[Math.min(pasted.length, 5)]?.focus(), 0); }
    e.preventDefault();
  };

  return (
    <div className="flex gap-2.5 justify-center">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={el => { refs.current[i] = el; }}
          type="text" inputMode="numeric" maxLength={1}
          value={d}
          onChange={e => handleChange(i, e.target.value)}
          onKeyDown={e => handleKey(i, e)}
          onPaste={handlePaste}
          onFocus={e => e.target.select()}
          autoComplete="one-time-code"
          className={`w-11 h-14 text-center text-xl font-bold rounded-xl border-2 outline-none transition-all duration-150 ${
            d
              ? 'border-brand-500 bg-brand-50 text-brand-700'
              : 'border-gray-200 bg-white text-gray-900 focus:border-brand-400 focus:bg-brand-50/40'
          }`}
        />
      ))}
    </div>
  );
}

// ── Comparison feature row ────────────────────────────────────────────────────
function FeatureRow({ label, ses, aes }: { label: string; ses: boolean; aes: boolean }) {
  const Check = () => (
    <svg className="w-4 h-4 text-brand-500 mx-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
  );
  const Cross = () => (
    <span className="w-4 h-4 flex items-center justify-center mx-auto">
      <span className="w-1.5 h-0.5 bg-gray-300 rounded-full block"/>
    </span>
  );
  return (
    <div className="grid grid-cols-[1fr_80px_80px] items-center gap-3 py-2.5 border-b border-gray-50 last:border-0">
      <span className="text-sm text-gray-600">{label}</span>
      <div className="text-center">{ses ? <Check/> : <Cross/>}</div>
      <div className="text-center">{aes ? <Check/> : <Cross/>}</div>
    </div>
  );
}

// ── Main ─────────────────────────────────────────────────────────────────────
export function VerifyIdentity() {
  const { user, refreshUser } = useAuth();
  const [step, setStep]       = useState<Step>('overview');
  const [phone, setPhone]     = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [otp, setOtp]         = useState('');
  const [otpChannel, setOtpChannel] = useState<'sms' | 'email'>('sms');
  const [loading, setLoading] = useState(false);

  const stepIndex = step === 'phone' ? 0 : step === 'otp' ? 1 : -1;

  const PHONE_RE = /^\+[1-9]\d{6,14}$/;

  const validatePhone = (value: string): string => {
    if (!value.trim()) return 'Phone number is required.';
    if (!value.startsWith('+')) return 'Must start with country code, e.g. +91XXXXXXXXXX';
    if (!PHONE_RE.test(value)) return 'Invalid format. Use international format: +91XXXXXXXXXX';
    return '';
  };

  const sendOTP = async () => {
    const err = validatePhone(phone);
    if (err) { setPhoneError(err); return; }
    setPhoneError('');
    setLoading(true);
    try {
      const res = await authApi.sendOTP(phone);
      const ch = res.data.channel ?? 'sms';
      setOtpChannel(ch);
      toast.success(ch === 'email'
        ? `OTP sent to your registered email (${user?.email})`
        : 'OTP sent! Check your phone.'
      );
      setStep('otp');
    } catch (err: any) { toast.error(err.response?.data?.error || 'Failed to send OTP'); }
    finally { setLoading(false); }
  };

  const verifyOTP = async () => {
    setLoading(true);
    try {
      await authApi.verifyOTP(otp);
      toast.success('Phone verified! Your account is now AES.');
      await refreshUser();
      setStep('done');
    } catch (err: any) { toast.error(err.response?.data?.error || 'Invalid OTP'); }
    finally { setLoading(false); }
  };

  return (
    <Layout>
      <div className="max-w-lg fade-in-up">

        {/* ── Header ── */}
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight">Identity Verification</h1>
          <p className="text-sm text-gray-500 mt-0.5">Upgrade to AES for high-assurance signing</p>
        </div>

        {/* ── User badge ── */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-4 mb-5 flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-brand-600 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
            {user?.full_name?.charAt(0).toUpperCase() || 'U'}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-gray-900 truncate">{user?.full_name}</p>
            <p className="text-xs text-gray-500 truncate">{user?.email}</p>
          </div>
          <IdentityBadge level={user?.identity_level || 'NONE'}/>
        </div>

        {/* ── Step progress ── */}
        {stepIndex >= 0 && (
          <div className="flex items-center mb-6">
            {STEP_LABELS.map((s, i) => (
              <React.Fragment key={s}>
                <div className="flex flex-col items-center">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                    i < stepIndex ? 'bg-brand-600 text-white' :
                    i === stepIndex ? 'bg-brand-600 text-white shadow-lg shadow-brand-200' :
                    'bg-gray-100 text-gray-400'
                  }`}>
                    {i < stepIndex ? (
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
                    ) : i + 1}
                  </div>
                  <span className={`text-[10px] mt-1 font-medium ${i === stepIndex ? 'text-brand-600' : 'text-gray-400'}`}>{s}</span>
                </div>
                {i < STEP_LABELS.length - 1 && (
                  <div className={`flex-1 h-0.5 mx-2 mb-4 transition-colors ${i < stepIndex ? 'bg-brand-500' : 'bg-gray-200'}`}/>
                )}
              </React.Fragment>
            ))}
          </div>
        )}

        {/* ── Overview ── */}
        {step === 'overview' && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
            <div className="bg-white rounded-2xl border border-gray-100 shadow-card overflow-hidden">
              {/* Comparison header */}
              <div className="grid grid-cols-[1fr_80px_80px] items-center gap-3 px-5 py-3 bg-gray-50 border-b border-gray-100">
                <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Feature</span>
                <div className="text-center">
                  <span className="text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full">SES</span>
                </div>
                <div className="text-center">
                  <span className="text-xs font-bold text-brand-700 bg-brand-50 border border-brand-200 px-2 py-0.5 rounded-full">AES</span>
                </div>
              </div>
              <div className="px-5">
                <FeatureRow label="Sign documents" ses={true} aes={true}/>
                <FeatureRow label="Self-sign workflow" ses={true} aes={true}/>
                <FeatureRow label="Multi-party envelopes" ses={true} aes={true}/>
                <FeatureRow label="Phone OTP authentication" ses={false} aes={true}/>
                <FeatureRow label="High-assurance legal compliance" ses={false} aes={true}/>
              </div>

              {/* Level status + CTA */}
              <div className="px-5 py-4 bg-gray-50 border-t border-gray-100 flex items-center gap-3">
                {user?.identity_level === 'AES' ? (
                  <div className="flex items-center gap-2 text-brand-700">
                    <svg className="w-5 h-5 text-brand-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                    <span className="text-sm font-semibold">AES achieved — maximum assurance</span>
                  </div>
                ) : (
                  <>
                    <div className="flex-1">
                      <p className="text-xs text-gray-500">
                        {user?.identity_level === 'SES' ? 'You have SES. Upgrade to AES for high-assurance signing.' : 'Verify your email first, then upgrade to AES.'}
                      </p>
                    </div>
                    <button className="btn-primary text-sm py-2" onClick={() => setStep('phone')}
                      disabled={user?.identity_level !== 'SES'}>
                      Start AES Verification →
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* SES status card */}
            <div className={`mt-4 rounded-2xl border p-4 flex items-center gap-3 ${
              user?.identity_level === 'SES' || user?.identity_level === 'AES'
                ? 'bg-brand-50 border-brand-200'
                : 'bg-gray-50 border-gray-200'
            }`}>
              <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${
                user?.identity_level === 'SES' || user?.identity_level === 'AES'
                  ? 'bg-brand-100'
                  : 'bg-gray-200'
              }`}>
                {user?.identity_level === 'SES' || user?.identity_level === 'AES' ? (
                  <svg className="w-4 h-4 text-brand-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
                ) : (
                  <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/></svg>
                )}
              </div>
              <div>
                <p className="text-sm font-semibold text-gray-900">SES — Simple Electronic Signature</p>
                <p className="text-xs text-gray-500 mt-0.5">
                  {user?.identity_level === 'SES' || user?.identity_level === 'AES'
                    ? 'Email verified ✓'
                    : 'Verify your email to activate SES'}
                </p>
              </div>
            </div>
          </motion.div>
        )}

        {/* ── Phone step ── */}
        {step === 'phone' && (
          <motion.div initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3 }}
            className="bg-white rounded-2xl border border-gray-100 shadow-card p-6">
            <div className="flex items-center gap-3 mb-5">
              <div className="w-10 h-10 rounded-xl bg-brand-50 border border-brand-100 flex items-center justify-center flex-shrink-0">
                <svg className="w-5 h-5 text-brand-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"/></svg>
              </div>
              <div>
                <h3 className="font-semibold text-gray-900">Phone Verification</h3>
                <p className="text-xs text-gray-500">Enter your number in international format</p>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label className="label">Phone Number</label>
                <input
                  className={`input mt-1 transition-colors ${phoneError ? 'border-red-400 bg-red-50 focus:ring-red-200' : ''}`}
                  type="tel" placeholder="+91XXXXXXXXXX"
                  value={phone}
                  onChange={e => { setPhone(e.target.value); if (phoneError) setPhoneError(validatePhone(e.target.value)); }}
                  onBlur={() => setPhoneError(validatePhone(phone))}
                  autoComplete="tel"
                />
                {phoneError ? (
                  <p className="flex items-center gap-1 text-xs text-red-600 mt-1.5 font-medium">
                    <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"/></svg>
                    {phoneError}
                  </p>
                ) : (
                  <p className="text-[11px] text-gray-400 mt-1">Example: +919876543210 · +447911123456 · +12025551234</p>
                )}
              </div>
              <div className="flex gap-3 pt-1">
                <button className="btn-secondary" onClick={() => setStep('overview')}>← Back</button>
                <button className="btn-primary flex-1" onClick={sendOTP} disabled={loading}>
                  {loading ? (
                    <span className="flex items-center justify-center gap-2"><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"/>Sending…</span>
                  ) : 'Send OTP →'}
                </button>
              </div>
            </div>
          </motion.div>
        )}

        {/* ── OTP step ── */}
        {step === 'otp' && (
          <motion.div initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3 }}
            className="bg-white rounded-2xl border border-gray-100 shadow-card p-6">
            <div className="text-center mb-6">
              <div className="w-12 h-12 rounded-2xl bg-brand-50 border border-brand-100 flex items-center justify-center mx-auto mb-3">
                <svg className="w-6 h-6 text-brand-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z"/></svg>
              </div>
              <h3 className="font-semibold text-gray-900 mb-1">Enter verification code</h3>
              <p className="text-xs text-gray-500">
                6-digit code sent to{' '}
                <strong className="text-gray-700">
                  {otpChannel === 'email' ? user?.email : phone}
                </strong>
              </p>
              {otpChannel === 'email' && (
                <p className="text-[11px] text-amber-600 mt-1">Check your inbox (and spam folder)</p>
              )}
            </div>

            <OtpBoxes value={otp} onChange={setOtp}/>

            <div className="flex gap-3 mt-6">
              <button className="btn-secondary" onClick={() => setStep('phone')}>← Back</button>
              <button className="btn-primary fle x-1" onClick={verifyOTP} disabled={loading || otp.length !== 6}>
                {loading ? (
                  <span className="flex items-center justify-center gap-2"><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"/>Verifying…</span>
                ) : 'Verify Code →'}
              </button>
            </div>
            <button className="w-full text-center text-xs text-brand-600 hover:text-brand-700 font-medium transition-colors mt-3" onClick={sendOTP}>
              Didn't receive it? Resend OTP
            </button>
          </motion.div>
        )}
        

        {/* ── Done ── */}
        {step === 'done' && (
          <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.35 }}
            className="bg-white rounded-2xl border border-gray-100 shadow-card p-8 text-center">
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.15, type: 'spring', stiffness: 220, damping: 18 }}
              className="w-16 h-16 bg-brand-50 rounded-2xl flex items-center justify-center mx-auto mb-5 relative">
              <div className="absolute inset-0 rounded-2xl bg-brand-100 animate-ping opacity-25"/>
              <svg className="w-8 h-8 text-brand-600 relative z-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>
              </svg>
            </motion.div>
            <h2 className="text-lg font-semibold text-gray-900 mb-2">AES Verified!</h2>
            <p className="text-sm text-gray-500 leading-relaxed mb-1">
              Your account now has Advanced Electronic Signature capability.
            </p>
            <p className="text-sm text-gray-500 mb-6">
              You can now sign documents and send envelopes for signature.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <Link to="/dashboard" className="btn-secondary text-sm">
                Go to Dashboard
              </Link>
              <Link to="/sign-document" className="btn-primary text-sm">
                Sign a Document →
              </Link>
            </div>
          </motion.div>
        )}

      </div>
    </Layout>
  );
}


