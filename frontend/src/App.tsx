import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Spinner } from './components/ui/Spinner';
import { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from './hooks/useAuth';

// LandingPage loads eagerly — it's the entry point for non-authenticated users
import { LandingPage } from './pages/LandingPage';

// All app pages lazy-loaded — they don't affect landing page performance
const Register         = lazy(() => import('./pages/Register').then(m => ({ default: m.Register })));
const Login            = lazy(() => import('./pages/Login').then(m => ({ default: m.Login })));
const Dashboard        = lazy(() => import('./pages/Dashboard').then(m => ({ default: m.Dashboard })));
const NewEnvelope      = lazy(() => import('./pages/NewEnvelope').then(m => ({ default: m.NewEnvelope })));
const EnvelopeDetail   = lazy(() => import('./pages/EnvelopeDetail').then(m => ({ default: m.EnvelopeDetail })));
const SigningCeremony  = lazy(() => import('./pages/SigningCeremony').then(m => ({ default: m.SigningCeremony })));
const VerifyIdentity   = lazy(() => import('./pages/VerifyIdentity').then(m => ({ default: m.VerifyIdentity })));
const AdminIDReview    = lazy(() => import('./pages/AdminIDReview').then(m => ({ default: m.AdminIDReview })));
const VerifyCertificate= lazy(() => import('./pages/VerifyCertificate').then(m => ({ default: m.VerifyCertificate })));
const ForgotPassword   = lazy(() => import('./pages/ForgotPassword').then(m => ({ default: m.ForgotPassword })));
const Profile          = lazy(() => import('./pages/Profile').then(m => ({ default: m.Profile })));
const ResetPassword    = lazy(() => import('./pages/ResetPassword').then(m => ({ default: m.ResetPassword })));
const HomePage         = lazy(() => import('./pages/HomePage'));
const SignDocument     = lazy(() => import('./pages/SignDocument'));
const AdminUsers       = lazy(() => import('./pages/AdminUsers').then(m => ({ default: m.AdminUsers })));

function ProtectedRoute({ children, adminOnly = false }: { children: React.ReactNode; adminOnly?: boolean }) {
  const { user, loading } = useAuth();
  if (loading) return (
    <div className="min-h-screen flex items-center justify-center">
      <Spinner />
    </div>
  );
  if (!user) return <Navigate to="/login" replace />;
  if (adminOnly && user.role !== 'admin') return <Navigate to="/home" replace />;
  return <>{children}</>;
}

// Redirect logged-in users from landing/login/register to dashboard
function PublicRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return (
    <div className="min-h-screen flex items-center justify-center">
      <Spinner />
    </div>
  );
  if (user) return <Navigate to="/home" replace />;
  return <>{children}</>;
}

function AppRoutes() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <Spinner size={8} />
      </div>
    }>
    <Routes>
      {/* Public landing page */}
      <Route path="/" element={<PublicRoute><LandingPage /></PublicRoute>} />
      <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
      <Route path="/register" element={<PublicRoute><Register /></PublicRoute>} />

      <Route path="/forgot-password" element={<PublicRoute><ForgotPassword /></PublicRoute>} />
      <Route path="/reset-password" element={<ResetPassword />} />

      {/* Public signing routes — no auth needed */}
      <Route path="/sign/:token" element={<SigningCeremony />} />
      <Route path="/verify/:envelopeId" element={<VerifyCertificate />} />

      {/* Protected routes */}
      <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
      <Route path="/envelopes" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
      <Route path="/envelopes/new" element={<ProtectedRoute><NewEnvelope /></ProtectedRoute>} />
      <Route path="/envelopes/:id" element={<ProtectedRoute><EnvelopeDetail /></ProtectedRoute>} />
      <Route path="/verify-identity" element={<ProtectedRoute><VerifyIdentity /></ProtectedRoute>} />
      <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
      <Route path="/admin/id-review" element={<ProtectedRoute adminOnly><AdminIDReview /></ProtectedRoute>} />
      <Route path="/admin/users" element={<ProtectedRoute adminOnly><AdminUsers /></ProtectedRoute>} />
      <Route path="/home" element={<ProtectedRoute><HomePage /></ProtectedRoute>} />
      <Route path="/sign-document" element={<ProtectedRoute><SignDocument /></ProtectedRoute>} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
        <Toaster
          position="top-right"
          toastOptions={{
            duration: 4000,
            style: { background: '#fff', color: '#111', border: '1px solid #e5e7eb', borderRadius: '10px' },
            success: { iconTheme: { primary: '#16a34a', secondary: '#fff' } },
            error: { iconTheme: { primary: '#dc2626', secondary: '#fff' } },
          }}
        />
      </AuthProvider>
    </BrowserRouter>
  );
}