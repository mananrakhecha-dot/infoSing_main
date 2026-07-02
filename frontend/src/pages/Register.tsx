import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { authApi } from '../api/auth';
import toast from 'react-hot-toast';
import { Eye, EyeOff } from 'lucide-react';

// ── Password strength ────────────────────────────────────────────────────────
function PasswordStrengthBar({ pw }: { pw: string }) {
  if (!pw.length) return null;
  const length  = pw.length >= 8;
  const number  = /[0-9]/.test(pw);
  const special = /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(pw);
  const met = [length, number, special].filter(Boolean).length;
  const colors = ['bg-red-400', 'bg-amber-400', 'bg-brand-500'];
  const labels = ['Weak', 'Fair', 'Strong'];
  const hints  = [
    !length ? '8+ characters needed' : !number ? 'Add a number' : 'Add a special character',
    !number ? 'Add a number' : 'Add a special character',
    'All requirements met ✓',
  ];
  return (
    <div className="mt-2 space-y-1">
      <div className="flex gap-1.5">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className={`h-1 flex-1 rounded-full transition-all duration-300 ${i < met ? colors[met - 1] : 'bg-gray-200'}`} />
        ))}
      </div>
      <p className="text-[11px] text-gray-400">{hints[met - 1] ?? hints[0]}&nbsp;·&nbsp;{labels[met - 1] ?? labels[0]}</p>
    </div>
  );
}

// ── Google icon ──────────────────────────────────────────────────────────────
function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/>
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
    </svg>
  );
}

// ── Field wrapper ────────────────────────────────────────────────────────────
function Field({
  label, type = 'text', placeholder, value, onChange,
  required, autoComplete, rightSlot, minLength,
}: {
  label: string; type?: string; placeholder: string; value: string;
  onChange: (v: string) => void; required?: boolean; autoComplete?: string;
  rightSlot?: React.ReactNode; minLength?: number;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <div>
      <label className="block text-[13px] font-medium text-gray-600 mb-1.5">
        {label}{required && <span className="text-red-400 ml-0.5">*</span>}
      </label>
      <div className={`relative rounded-xl border transition-all duration-150 ${
        focused ? 'border-brand-500 ring-2 ring-brand-100 bg-white' : 'border-gray-200 bg-gray-50 hover:border-gray-300'
      }`}>
        <input
          type={type}
          placeholder={placeholder}
          value={value}
          onChange={e => onChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          required={required}
          autoComplete={autoComplete}
          minLength={minLength}
          className="block w-full px-3.5 py-2.5 text-sm text-gray-900 placeholder-gray-400 bg-transparent focus:outline-none rounded-xl pr-10"
        />
        {rightSlot && (
          <div className="absolute inset-y-0 right-3 flex items-center">{rightSlot}</div>
        )}
      </div>
    </div>
  );
}

// ── Main ────────────────────────────────────────────────────────────────────
export function Register() {
  const [searchParams] = useSearchParams();
  const returnTo = searchParams.get('returnTo');
  const [form, setForm]               = useState({ email: '', password: '', full_name: '' });
  const [edisclosure, setEdisclosure] = useState(false);
  const [discOpen, setDiscOpen]       = useState(false);
  const [loading, setLoading]         = useState(false);
  const [done, setDone]               = useState(false);
  const [showPw, setShowPw]           = useState(false);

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

  // ── Success ────────────────────────────────────────────────────────────────
  if (done) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-10 max-w-sm w-full text-center">
          <div className="w-16 h-16 bg-brand-50 rounded-full flex items-center justify-center mx-auto mb-5 relative">
            <div className="absolute inset-0 rounded-full bg-brand-100 animate-ping opacity-30" />
            <svg className="w-8 h-8 text-brand-600 relative z-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/>
            </svg>
          </div>
          <h2 className="text-xl font-semibold text-gray-900 mb-1">Check your inbox</h2>
          <p className="text-sm text-gray-500 mb-1">We sent a verification link to</p>
          <p className="text-sm font-semibold text-brand-700 mb-6 break-all">{form.email}</p>
          <div className="bg-brand-50 border border-brand-100 rounded-xl p-3 mb-6 text-xs text-brand-700 flex items-start gap-2 text-left">
            <svg className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
            Click the link in the email to verify your account and unlock signing.
            {returnTo && ' After verifying, sign in and you\'ll be taken straight to your invitation.'}
          </div>
          <Link
            to={returnTo ? `/login?returnTo=${encodeURIComponent(returnTo)}` : '/login'}
            className="btn-primary w-full justify-center py-3"
          >
            Back to sign in
          </Link>
        </div>
      </div>
    );
  }

  // ── Form ──────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center px-4 py-10 relative overflow-hidden">

      {/* Subtle grid lines */}
      <div className="absolute inset-0 pointer-events-none" style={{
        backgroundImage: 'linear-gradient(to right, rgba(0,0,0,0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(0,0,0,0.04) 1px, transparent 1px)',
        backgroundSize: '48px 48px',
      }} />

      {/* Soft accent blobs */}
      <div className="absolute top-[-120px] right-[-80px] w-[400px] h-[400px] rounded-full pointer-events-none"
        style={{ background: 'radial-gradient(circle, rgba(22,163,74,0.07) 0%, transparent 70%)' }} />
      <div className="absolute bottom-[-100px] left-[-60px] w-[320px] h-[320px] rounded-full pointer-events-none"
        style={{ background: 'radial-gradient(circle, rgba(16,185,129,0.06) 0%, transparent 70%)' }} />

      {/* Brand header */}
      <div className="relative z-10 mb-6 flex items-center gap-2.5">
        <div className="w-8 h-8 bg-brand-600 rounded-lg flex items-center justify-center shadow-sm">
          <svg className="w-4 h-4 text-white" viewBox="0 0 20 20" fill="currentColor">
            <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd"/>
          </svg>
        </div>
        <span className="text-base font-bold text-gray-900 tracking-tight">InfoSign</span>
      </div>

      {/* Card */}
      <div className="relative z-10 w-full max-w-[400px] bg-white border border-gray-200 rounded-2xl shadow-sm p-7">

        <h1 className="text-xl font-semibold text-gray-900 mb-0.5">Create your account</h1>
        <p className="text-[13px] text-gray-500 mb-6">Start signing documents securely in minutes.</p>

        <form onSubmit={handleSubmit} className="space-y-4">

          {/* Google */}
          <button
            type="button"
            onClick={() => {
              if (!edisclosure) {
                toast.error('Please accept the eDisclosure before continuing with Google');
                return;
              }
              window.location.href = '/api/auth/google?edisclosure=1';
            }}
            className="w-full flex items-center justify-center gap-2.5 bg-white border border-gray-200 rounded-xl px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 hover:border-gray-300 transition-all duration-150"
          >
            <GoogleIcon />
            Continue with Google
          </button>

          {/* Divider */}
          <div className="flex items-center gap-3">
            <div className="flex-1 h-px bg-gray-100" />
            <span className="text-[11px] text-gray-400 uppercase tracking-widest">or</span>
            <div className="flex-1 h-px bg-gray-100" />
          </div>

          {/* Fields */}
          <Field
            label="Full name" placeholder="Jane Doe" value={form.full_name}
            onChange={v => setForm(f => ({ ...f, full_name: v }))}
            required autoComplete="name"
          />
          <Field
            label="Email" type="email" placeholder="you@company.com" value={form.email}
            onChange={v => setForm(f => ({ ...f, email: v }))}
            required autoComplete="email"
          />
          <div>
            <Field
              label="Password" type={showPw ? 'text' : 'password'} placeholder="Min 8 characters"
              value={form.password} onChange={v => setForm(f => ({ ...f, password: v }))}
              required autoComplete="new-password" minLength={8}
              rightSlot={
                <button type="button" onClick={() => setShowPw(v => !v)}
                  className="text-gray-400 hover:text-gray-600 transition-colors">
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              }
            />
            <PasswordStrengthBar pw={form.password} />
          </div>

          {/* eDisclosure */}
          <div className="rounded-xl border border-gray-200 overflow-hidden">
            <button
              type="button" onClick={() => setDiscOpen(v => !v)}
              className="w-full flex items-center gap-3 px-4 py-3 text-left bg-gray-50 hover:bg-gray-100 transition-colors"
            >
              <svg className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
              </svg>
              <span className="flex-1 text-[13px] font-medium text-gray-700">Electronic records &amp; signature disclosure</span>
              <svg className={`w-3.5 h-3.5 text-gray-400 flex-shrink-0 transition-transform duration-200 ${discOpen ? 'rotate-180' : ''}`}
                fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7"/>
              </svg>
            </button>
            {discOpen && (
              <div className="px-4 py-3 border-t border-gray-100 text-[12px] text-gray-500 leading-relaxed max-h-28 overflow-y-auto">
                By creating an account, you consent to the use of electronic signatures and records in place of traditional paper documents. Your electronic signature has the same legal effect as your handwritten signature. Documents signed electronically are legally binding under applicable law. A complete audit trail including timestamps and IP addresses is maintained for all signing events. You may request paper copies or withdraw consent at any time by contacting support.
              </div>
            )}
          </div>

          {/* eDisclosure checkbox */}
          <label className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all duration-150 ${
            edisclosure ? 'bg-brand-50 border-brand-200' : 'bg-white border-gray-200 hover:border-gray-300'
          }`}>
            <div className={`mt-0.5 w-4 h-4 rounded border-2 flex items-center justify-center flex-shrink-0 transition-all duration-150 ${
              edisclosure ? 'bg-brand-600 border-brand-600' : 'border-gray-300 bg-white'
            }`}>
              {edisclosure && (
                <svg className="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/>
                </svg>
              )}
              <input type="checkbox" className="sr-only" checked={edisclosure}
                onChange={e => setEdisclosure(e.target.checked)} />
            </div>
            <span className={`text-[13px] leading-relaxed transition-colors ${edisclosure ? 'text-brand-800 font-medium' : 'text-gray-600'}`}>
              I have read and agree to the electronic records and signature disclosure.
              <span className="text-red-400 ml-0.5">*</span>
            </span>
          </label>

          {/* Submit */}
          <button
            type="submit"
            disabled={loading || !edisclosure}
            className="btn-primary w-full py-3 text-sm font-medium disabled:shadow-none"
          >
            {loading ? (
              <span className="flex items-center justify-center gap-2">
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"/>
                Creating account…
              </span>
            ) : 'Create account'}
          </button>

        </form>

        {/* Footer */}
        <p className="mt-5 text-center text-[13px] text-gray-500">
          Already have an account?{' '}
          <Link to="/login" className="text-brand-600 font-medium hover:text-brand-700 transition-colors">Log in</Link>
        </p>
        <p className="mt-3 text-center text-[11px] text-gray-400 leading-relaxed">
          By creating an account you agree to our{' '}
          <span className="underline underline-offset-2 cursor-pointer hover:text-gray-600">Terms of Service</span>
          {' '}and{' '}
          <span className="underline underline-offset-2 cursor-pointer hover:text-gray-600">Privacy Policy</span>.
        </p>

      </div>
    </div>
  );
}
