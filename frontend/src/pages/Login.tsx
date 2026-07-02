import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import toast from 'react-hot-toast';
import { motion } from 'framer-motion';
import { Eye, EyeOff, ArrowRight, FileText, Mail, Lock } from 'lucide-react';

// ── Animated dot-map background ─────────────────────────────────────────────
function DotMap() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [dims, setDims] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const obs = new ResizeObserver(entries => {
      const { width, height } = entries[0].contentRect;
      canvas.width = width;
      canvas.height = height;
      setDims({ w: width, h: height });
    });
    obs.observe(canvas.parentElement as Element);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!dims.w || !dims.h) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { w, h } = dims;
    const gap = 14;

    const dots: { x: number; y: number; o: number }[] = [];
    for (let x = 0; x < w; x += gap) {
      for (let y = 0; y < h; y += gap) {
        const xr = x / w, yr = y / h;
        const land =
          (xr > 0.05 && xr < 0.25 && yr > 0.1 && yr < 0.42) ||
          (xr > 0.14 && xr < 0.26 && yr > 0.42 && yr < 0.78) ||
          (xr > 0.29 && xr < 0.46 && yr > 0.13 && yr < 0.37) ||
          (xr > 0.34 && xr < 0.51 && yr > 0.35 && yr < 0.68) ||
          (xr > 0.44 && xr < 0.72 && yr > 0.08 && yr < 0.52) ||
          (xr > 0.63 && xr < 0.82 && yr > 0.58 && yr < 0.82);
        if (land && Math.random() > 0.28)
          dots.push({ x, y, o: Math.random() * 0.45 + 0.15 });
      }
    }

    const routes = [
      { sx: w * 0.12, sy: h * 0.22, ex: w * 0.38, ey: h * 0.18, delay: 0 },
      { sx: w * 0.38, sy: h * 0.18, ex: w * 0.58, ey: h * 0.25, delay: 2 },
      { sx: w * 0.08, sy: h * 0.15, ex: w * 0.20, ey: h * 0.55, delay: 1 },
      { sx: w * 0.62, sy: h * 0.15, ex: w * 0.45, ey: h * 0.38, delay: 1.5 },
    ];

    let start = Date.now();
    let raf: number;

    function draw() {
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);
      dots.forEach(d => {
        ctx.beginPath();
        ctx.arc(d.x, d.y, 1.1, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(99,102,241,${d.o})`;
        ctx.fill();
      });

      const t = (Date.now() - start) / 1000;
      if (t > 12) start = Date.now();

      routes.forEach(r => {
        const el = t - r.delay;
        if (el <= 0) return;
        const p = Math.min(el / 3.5, 1);
        const cx = r.sx + (r.ex - r.sx) * p;
        const cy = r.sy + (r.ey - r.sy) * p;

        ctx.beginPath();
        ctx.moveTo(r.sx, r.sy);
        ctx.lineTo(cx, cy);
        ctx.strokeStyle = 'rgba(99,102,241,0.5)';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.beginPath(); ctx.arc(r.sx, r.sy, 3, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(99,102,241,0.8)'; ctx.fill();

        ctx.beginPath(); ctx.arc(cx, cy, 3, 0, Math.PI * 2);
        ctx.fillStyle = '#6366f1'; ctx.fill();

        ctx.beginPath(); ctx.arc(cx, cy, 7, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(99,102,241,0.2)'; ctx.fill();

        if (p === 1) {
          ctx.beginPath(); ctx.arc(r.ex, r.ey, 3, 0, Math.PI * 2);
          ctx.fillStyle = '#6366f1'; ctx.fill();
        }
      });

      raf = requestAnimationFrame(draw);
    }
    draw();
    return () => cancelAnimationFrame(raf);
  }, [dims]);

  return <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />;
}

// ── Login page ───────────────────────────────────────────────────────────────
export function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [form, setForm] = useState({ email: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [focused, setFocused] = useState<'email' | 'password' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resendState, setResendState] = useState<'idle' | 'sending' | 'sent'>('idle');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    try {
      await login(form.email, form.password);
      toast.success('Welcome back!');
      const returnTo = searchParams.get('returnTo');
      const safePath = returnTo?.startsWith('/') ? returnTo : '/home';
      navigate(safePath);
    } catch (err: any) {
      const msg = err.response?.data?.error || 'Login failed. Please check your credentials.';
      setErrorMsg(msg);
      setResendState('idle');
      toast.error(msg, { duration: 5000 });
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!form.email || resendState !== 'idle') return;
    setResendState('sending');
    try {
      await fetch('/api/auth/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: form.email }),
      });
      setResendState('sent');
      toast.success('Verification email sent! Check your inbox.');
    } catch {
      setResendState('idle');
      toast.error('Failed to resend. Please try again.');
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-gradient-to-br from-indigo-50 via-white to-blue-50 p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.45 }}
        className="w-full max-w-4xl overflow-hidden rounded-3xl flex bg-white shadow-[0_32px_80px_-12px_rgba(99,102,241,0.18),0_8px_24px_-4px_rgba(0,0,0,0.08)]"
      >

        {/* ── Left panel — animated dot map ── */}
        <div className="hidden md:block w-1/2 relative overflow-hidden border-r border-gray-100">
          <div className="absolute inset-0 bg-gradient-to-br from-indigo-100 via-indigo-50 to-blue-100">
            <DotMap />
          </div>

          {/* Overlay */}
          <div className="relative z-10 flex flex-col items-center justify-center h-full p-10 text-center">
            <motion.div
              initial={{ opacity: 0, y: -16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.4, duration: 0.5 }}
              className="w-16 h-16 bg-brand-600 rounded-2xl flex items-center justify-center shadow-xl shadow-brand-300/50 mb-6"
            >
              <FileText className="w-7 h-7 text-white" />
            </motion.div>

            <motion.h2
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5, duration: 0.5 }}
              className="text-3xl font-bold text-brand-700 mb-3 tracking-tight"
            >
              InfoSign
            </motion.h2>

            <motion.p
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.6, duration: 0.5 }}
              className="text-sm text-gray-500 max-w-xs leading-relaxed"
            >
              Sign in to access your digital signing dashboard and manage your documents securely.
            </motion.p>

            {/* Trust bullets */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.75, duration: 0.5 }}
              className="flex flex-col gap-3 mt-10 w-full max-w-xs"
            >
              {[
                { icon: 'M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z', label: 'PKI-backed digital signatures', sub: 'Legally binding · PKCS#7 / ISO 32000' },
                { icon: 'M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z', label: 'AES-256 encryption at rest', sub: 'All files encrypted on disk' },
                { icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2', label: 'Immutable audit trail', sub: 'Every action timestamped' },
              ].map((f, i) => (
                <motion.div
                  key={f.label}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.8 + i * 0.08, duration: 0.35 }}
                  className="flex items-center gap-3 bg-white/75 backdrop-blur-sm border border-white/80 rounded-xl px-4 py-3 shadow-sm"
                >
                  <div className="w-7 h-7 bg-brand-600/10 rounded-lg flex items-center justify-center flex-shrink-0">
                    <svg className="w-3.5 h-3.5 text-brand-700" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d={f.icon}/>
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-gray-800 leading-tight">{f.label}</p>
                    <p className="text-[10px] text-gray-500 mt-0.5">{f.sub}</p>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </div>
        </div>

        {/* ── Right panel — login form ── */}
        <div className="w-full md:w-1/2 p-8 md:p-12 flex flex-col justify-center bg-white/98">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.1 }}
          >
            {/* Mobile logo */}
            <div className="flex items-center gap-2 mb-8 md:hidden">
              <div className="w-8 h-8 bg-brand-600 rounded-lg flex items-center justify-center">
                <FileText className="w-4 h-4 text-white" />
              </div>
              <span className="font-bold text-gray-900">InfoSign</span>
            </div>

            <h1 className="text-2xl font-bold text-gray-900 mb-1 tracking-tight">Welcome back</h1>
            <p className="text-gray-400 text-sm mb-8">Sign in to your account to continue</p>

            {/* Email verified banner */}
            {searchParams.get('verified') === '1' && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                className="mb-6 bg-green-50 border border-green-200 rounded-xl px-4 py-3 text-sm text-green-700 flex items-center gap-2"
              >
                <svg className="w-4 h-4 text-green-500 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                Email verified! You can now sign in.
              </motion.div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">

              {/* Email */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  Email <span className="text-brand-500">*</span>
                </label>
                <div className={`relative rounded-lg border transition-all duration-200 ${
                  focused === 'email'
                    ? 'border-brand-500 ring-2 ring-brand-100 bg-brand-50/30'
                    : 'border-gray-200 hover:border-gray-300 bg-gray-50/60'
                }`}>
                  <Mail className={`absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 transition-colors ${
                    focused === 'email' ? 'text-brand-500' : 'text-gray-400'
                  }`} />
                  <input
                    type="email"
                    placeholder="you@example.com"
                    value={form.email}
                    onChange={e => { setForm(f => ({ ...f, email: e.target.value })); setErrorMsg(null); }}
                    onFocus={() => setFocused('email')}
                    onBlur={() => setFocused(null)}
                    required
                    autoComplete="email"
                    className="block w-full pl-10 pr-4 py-2.5 text-sm text-gray-900 placeholder-gray-400 bg-transparent focus:outline-none rounded-lg"
                  />
                </div>
              </div>

              {/* Password */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-sm font-medium text-gray-700">
                    Password <span className="text-brand-500">*</span>
                  </label>
                  <Link to="/forgot-password"
                    className="text-xs text-brand-600 hover:text-brand-700 font-medium transition-colors">
                    Forgot password?
                  </Link>
                </div>
                <div className={`relative rounded-lg border transition-all duration-200 ${
                  focused === 'password'
                    ? 'border-brand-500 ring-2 ring-brand-100 bg-brand-50/30'
                    : 'border-gray-200 hover:border-gray-300 bg-gray-50/60'
                }`}>
                  <Lock className={`absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 transition-colors ${
                    focused === 'password' ? 'text-brand-500' : 'text-gray-400'
                  }`} />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Your password"
                    value={form.password}
                    onChange={e => { setForm(f => ({ ...f, password: e.target.value })); setErrorMsg(null); }}
                    onFocus={() => setFocused('password')}
                    onBlur={() => setFocused(null)}
                    required
                    autoComplete="current-password"
                    className="block w-full pl-10 pr-10 py-2.5 text-sm text-gray-900 placeholder-gray-400 bg-transparent focus:outline-none rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(v => !v)}
                    className="absolute inset-y-0 right-3 flex items-center text-gray-400 hover:text-gray-600 transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Inline error */}
              {errorMsg && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700"
                >
                  <div className="flex items-start gap-2">
                    <svg className="w-4 h-4 mt-0.5 flex-shrink-0 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"/>
                    </svg>
                    <span>{errorMsg}</span>
                  </div>
                  {errorMsg.toLowerCase().includes('verify your email') && (
                    <div className="mt-2.5 pl-6">
                      {resendState === 'sent' ? (
                        <span className="text-green-700 font-medium text-xs flex items-center gap-1">
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                          Verification email sent — check your inbox
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={handleResendVerification}
                          disabled={resendState === 'sending' || !form.email}
                          className="text-xs font-medium text-red-700 underline underline-offset-2 hover:text-red-900 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                        >
                          {resendState === 'sending' ? 'Sending…' : 'Resend verification email'}
                        </button>
                      )}
                    </div>
                  )}
                </motion.div>
              )}

              {/* Submit */}
              <motion.button
                type="submit"
                disabled={loading}
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.99 }}
                className="btn-primary w-full py-3 mt-1 relative overflow-hidden group shadow-md shadow-brand-200/60 hover:shadow-lg hover:shadow-brand-200/80 transition-shadow"
              >
                <span className="absolute inset-0 bg-white/10 translate-x-[-100%] group-hover:translate-x-[100%] transition-transform duration-700 skew-x-12 pointer-events-none" />
                <span className="relative flex items-center justify-center gap-2">
                  {loading ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      Signing in...
                    </>
                  ) : (
                    <>
                      Sign In
                      <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                    </>
                  )}
                </span>
              </motion.button>
            </form>

            {/* Divider */}
            <div className="relative my-6">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-gray-100" />
              </div>
              <div className="relative flex justify-center">
                <span className="px-3 bg-white text-xs text-gray-400">Don't have an account?</span>
              </div>
            </div>

            <Link to="/register">
              <motion.button
                type="button"
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.99 }}
                className="w-full py-3 rounded-lg border border-gray-200 text-sm font-medium text-gray-600 hover:bg-gray-50 hover:border-gray-300 hover:text-gray-800 transition-all"
              >
                Create a free account
              </motion.button>
            </Link>
          </motion.div>
        </div>

      </motion.div>
    </div>
  );
}
