import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useParams } from 'react-router-dom';
import { Document, Page, pdfjs } from 'react-pdf';
import { signingApi } from '../api/envelopes';
import { authApi } from '../api/auth';
import { useAuth } from '../hooks/useAuth';
import { SignatureCaptureModal, AdoptResult } from '../components/SignatureCaptureModal';
import { RequestChangesModal } from '../components/RequestChangesModal';
import toast from 'react-hot-toast';

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

type SigningStep = 'loading' | 'edisclosure' | 'declining' | 'view' | 'done' | 'declined' | 'error' | 'already-signed';

// ── eDisclosure Screen ───────────────────────────────────────────────────────
function EDisclosureScreen({ onAccept, onDecline }: { onAccept: () => void; onDecline: () => void }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-8 max-w-lg w-full">
        {/* Header */}
        <div className="flex items-center gap-3 mb-6">
          <div className="w-11 h-11 bg-brand-50 rounded-xl flex items-center justify-center flex-shrink-0">
            <svg className="w-5.5 h-5.5 text-brand-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
          </div>
          <div>
            <h2 className="text-lg font-bold text-gray-900 tracking-tight">Electronic Signature Consent</h2>
            <p className="text-xs text-gray-500 mt-0.5">Review and accept before signing</p>
          </div>
        </div>

        {/* Summary bullets */}
        <div className="space-y-2.5 mb-4">
          {[
            'Your electronic signature is legally equivalent to a handwritten signature.',
            'This document will be cryptographically signed using PKI (PKCS#7 / ISO 32000).',
            'A Certificate of Completion will be issued upon all parties signing.',
          ].map((point, i) => (
            <div key={i} className="flex items-start gap-2.5">
              <div className="w-4 h-4 rounded-full bg-brand-50 border border-brand-200 flex items-center justify-center flex-shrink-0 mt-0.5">
                <svg className="w-2.5 h-2.5 text-brand-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
              </div>
              <p className="text-sm text-gray-600 leading-relaxed">{point}</p>
            </div>
          ))}
        </div>

        {/* Full text expand */}
        <div className="border border-gray-100 rounded-xl overflow-hidden mb-5">
          <button
            onClick={() => setExpanded(v => !v)}
            className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors"
          >
            <span>Electronic Records & Signatures Disclosure</span>
            <svg className={`w-4 h-4 text-gray-400 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7"/></svg>
          </button>
          {expanded && (
            <div className="px-4 pb-4 text-sm text-gray-500 leading-relaxed border-t border-gray-50 pt-3 bg-gray-50">
              <p>You are about to electronically sign a legally binding document. By clicking "Accept &amp; Continue", you consent to the use of electronic signatures and records in place of traditional paper documents and handwritten signatures. Your electronic signature has the same legal effect, validity, and enforceability as a handwritten signature to the extent permitted by law.</p>
              <p className="mt-2">You confirm that you have reviewed the document, understand its contents, and agree to sign it electronically using the InfoSign platform. You acknowledge that a complete audit trail, including timestamps and IP addresses, will be recorded.</p>
            </div>
          )}
        </div>

        <div className="flex gap-3">
          <button className="btn-secondary flex-shrink-0" onClick={onDecline}>Decline</button>
          <button className="btn-primary flex-1 justify-center" onClick={onAccept}>
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
            Accept &amp; Continue
          </button>
        </div>
      </div>
    </div>
  );
}


export function SigningCeremony() {
  const { token } = useParams<{ token: string }>();
  const [step, setStep] = useState<SigningStep>('loading');
  const [context, setContext] = useState<any>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [signatureData, setSignatureData] = useState<Record<string, string>>({});
  const [showAdoptModal, setShowAdoptModal] = useState(false);
  const [declineMode, setDeclineMode] = useState(false);
  const [declineReason, setDeclineReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [activePage, setActivePage] = useState(1);
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [pdfLoadError, setPdfLoadError] = useState(false);
  const pageRef = useRef<HTMLDivElement>(null);
  const [pdfPageWidth, setPdfPageWidth] = useState(680);
  const [savedSignature, setSavedSignature] = useState<string | undefined>();
  const [savedInitials, setSavedInitials] = useState<string | undefined>();
  const [showRequestChanges, setShowRequestChanges] = useState(false);
  const [changeRequestSubmitted, setChangeRequestSubmitted] = useState(false);

  const { user } = useAuth();

  // Load saved signatures for logged-in users
  useEffect(() => {
    if (!user) return;
    authApi.getSavedSignatures().then(res => {
      if (res.data.saved_signature_png) setSavedSignature(res.data.saved_signature_png);
      if (res.data.saved_initials_png) setSavedInitials(res.data.saved_initials_png);
    }).catch(() => {});
  }, [user]);

  useEffect(() => {
    if (!token) return;
    signingApi.getContext(token)
      .then(res => {
        setContext(res.data);
        const dateFields: any[] = (res.data.fields || []).filter((f: any) => f.field_type === 'date');
        const autoFillFields: any[] = (res.data.fields || []).filter(
          (f: any) => (f.field_type === 'name' || f.field_type === 'email') && f.preview_data
        );
        if (dateFields.length > 0 || autoFillFields.length > 0) {
          const d = new Date();
          const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
          const today = `${String(d.getDate()).padStart(2, '0')} ${months[d.getMonth()]} ${d.getFullYear()}`;
          setSignatureData(prev => {
            const updates: Record<string, string> = {};
            dateFields.forEach((f: any) => { if (!prev[f.id]) updates[f.id] = today; });
            autoFillFields.forEach((f: any) => { if (!prev[f.id]) updates[f.id] = f.preview_data; });
            return { ...prev, ...updates };
          });
        }
        if (res.data.pendingChangeRequest) {
          setChangeRequestSubmitted(true);
        }
        if (res.data.recipient?.status === 'SIGNED') {
          setStep('already-signed');
        } else if (!res.data.identityGate?.canSign) {
          // Registered user who doesn't yet have the required identity level
          const current: string = res.data.identityGate?.current || 'NONE';
          const required: string = res.data.identityGate?.required || 'AES';
          setErrorMsg(
            `This document requires ${required} identity verification. Your current level is ${current}. Please log in to your InfoSign account and complete the verification steps, then return to this link.`
          );
          setStep('error');
        } else if (res.data.identityGate?.isExternalSigner || !res.data.userRecord?.edisclosure_accepted) {
          // External signers always see eDisclosure (no DB record).
          // Registered users see it only if they haven't accepted yet.
          setStep('edisclosure');
        } else {
          setStep('view');
        }
        // Fetch PDF blob for react-pdf rendering
        const docUrl = signingApi.getDocumentUrl(token!);
        fetch(docUrl, { credentials: 'include' })
          .then(r => r.blob())
          .then(blob => setPdfBlobUrl(URL.createObjectURL(blob)))
          .catch(() => setPdfLoadError(true));
      })
      .catch(err => {
        setStep('error');
        const status = err.response?.status;
        const msg = err.response?.data?.error;
        if (status === 410 || status === 401) {
          setErrorMsg('This signing link is invalid or has expired. Please ask the sender for a new link.');
        } else if (status === 409) {
          setStep('already-signed');
        } else {
          setErrorMsg(msg || 'Failed to load signing session. Please try again.');
        }
      });
  }, [token]);

  const needsCapture = (field: any) => field.field_type === 'signature' || field.field_type === 'initials' || field.field_type === 'drawing';

  const handleAdopt = useCallback(({ signatureBase64, initialsBase64 }: AdoptResult) => {
    // Fill ALL signature/drawing fields and ALL initials fields at once
    const fields: any[] = context?.fields ?? [];
    setSignatureData(prev => {
      const next = { ...prev };
      for (const f of fields) {
        if (f.field_type === 'signature' || f.field_type === 'drawing') next[f.id] = signatureBase64;
        else if (f.field_type === 'initials') next[f.id] = initialsBase64;
      }
      return next;
    });
    // Persist both for logged-in users
    if (user) {
      authApi.saveSignature('signature', signatureBase64).then(() => setSavedSignature(signatureBase64)).catch(() => {});
      authApi.saveSignature('initials', initialsBase64).then(() => setSavedInitials(initialsBase64)).catch(() => {});
    }
    toast.success('Signature adopted');
    setShowAdoptModal(false);
  }, [context, user]);

  const handleComplete = async () => {
    if (!token) return;
    const fields: any[] = context?.fields || [];
    const sigFields = fields.filter(needsCapture);
    const missing = sigFields.filter((f: any) => !signatureData[f.id]);
    if (missing.length > 0) { toast.error(`Please sign all ${missing.length} required field(s)`); return; }
    setSubmitting(true);
    try {
      await signingApi.complete(token, signatureData);
      setStep('done');
    } catch (err: any) {
      const status = err.response?.status;
      const msg = err.response?.data?.error || 'Signing failed';
      if (status === 410 || status === 401) {
        setStep('error');
        setErrorMsg('This signing link is invalid or has expired.');
      } else {
        toast.error(msg);
      }
    } finally { setSubmitting(false); }
  };

  const handleDecline = async () => {
    if (!token || !declineReason.trim()) return;
    setSubmitting(true);
    try {
      await signingApi.decline(token, declineReason);
      setStep('declined');
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to decline');
    } finally {
      setSubmitting(false);
    }
  };

  // ── PDF page width measurement — must be BEFORE any conditional returns ─
  useEffect(() => {
    const measure = () => { if (pageRef.current) setPdfPageWidth(pageRef.current.clientWidth - 4); };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  // ── Loading ──────────────────────────────────────────────────────────────
  if (step === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="w-12 h-12 border-[3px] border-brand-200 border-t-brand-600 rounded-full animate-spin mx-auto mb-4" />
          <p className="text-sm text-gray-500 font-medium">Loading signing session…</p>
        </div>
      </div>
    );
  }

  // ── Error ────────────────────────────────────────────────────────────────
  if (step === 'error') {
    const isIdentityError = errorMsg.includes('AES') || errorMsg.includes('phone verification') || errorMsg.includes('InfoSign account');
    const needsRegister = errorMsg.includes('create an InfoSign account');
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
        <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-8 max-w-md w-full text-center">
          <div className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-4 ${isIdentityError ? 'bg-amber-50' : 'bg-red-50'}`}>
            {isIdentityError ? (
              <svg className="w-7 h-7 text-amber-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/>
              </svg>
            ) : (
              <svg className="w-7 h-7 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/>
              </svg>
            )}
          </div>
          <h2 className="text-lg font-semibold text-gray-900 mb-2">
            {isIdentityError ? 'Identity Verification Required' : 'Cannot Sign'}
          </h2>
          <p className="text-sm text-gray-500 mb-6 leading-relaxed">{errorMsg}</p>
          {needsRegister ? (
            <div className="flex flex-col gap-3">
              <a href="/register" className="btn-primary justify-center">Create an Account</a>
              <a href="/login" className="btn-secondary justify-center">Already have an account? Log in</a>
            </div>
          ) : isIdentityError ? (
            <a href="/verify-identity" className="btn-primary">Complete Phone Verification →</a>
          ) : null}
        </div>
      </div>
    );
  }

  // ── Already Signed ───────────────────────────────────────────────────────
  if (step === 'already-signed') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
        <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-8 max-w-md w-full text-center">
          <div className="w-14 h-14 bg-brand-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <svg className="w-7 h-7 text-brand-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/>
            </svg>
          </div>
          <h2 className="text-lg font-semibold text-gray-900 mb-2">Already Signed</h2>
          <p className="text-sm text-gray-500">You have already signed this document. Thank you!</p>
        </div>
      </div>
    );
  }

  // ── Done ─────────────────────────────────────────────────────────────────
  if (step === 'done') {
    const isExternal = context?.identityGate?.isExternalSigner;
    const recipientEmail = context?.recipient?.user_email || '';

    return (
      <div className="min-h-screen flex flex-col items-center bg-[#eef7ee] pt-14 px-4">

        {/* Success header */}
        <div className="text-center mb-8">
          <div className="w-16 h-16 bg-brand-500 rounded-full flex items-center justify-center mx-auto mb-4 shadow-md relative">
            <div className="absolute inset-0 rounded-full bg-brand-400 animate-ping opacity-25" />
            <svg className="w-8 h-8 text-white relative z-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/>
            </svg>
          </div>
          <h2 className="text-xl font-bold text-gray-900 mb-1">Great! You have signed this document</h2>
          <p className="text-sm text-gray-500">You will receive an email containing the signed document soon.</p>
        </div>

        {isExternal ? (
          /* ── Non-registered recipient: show InfoSign sign-up prompt ── */
          <div className="bg-white rounded-2xl border border-gray-200 shadow-xl p-8 max-w-md w-full text-center">

            {/* InfoSign logo */}
            <div className="flex items-center justify-center gap-2.5 mb-1">
              <div className="w-9 h-9 bg-brand-600 rounded-xl flex items-center justify-center shadow-sm">
                <svg className="w-5 h-5 text-white" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd"/>
                </svg>
              </div>
              <span className="text-2xl font-extrabold text-gray-900 tracking-tight">InfoSign</span>
            </div>
            <p className="text-xs text-gray-400 mb-5">Secure Digital Signing Platform</p>

            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-5">
              LEGALLY BINDING · CRYPTOGRAPHICALLY SECURED
            </p>

            <h3 className="text-[17px] font-bold text-gray-900 leading-snug mb-2">
              Get continued access to this document by signing up for a{' '}
              <span className="text-brand-600">free InfoSign account.</span>
            </h3>
            <p className="text-xs text-gray-400 mb-6">
              View, download, and manage all your signed documents from one place.
            </p>

            {/* Email + CTA row */}
            <div className="flex items-center gap-2 mb-3">
              <div className="flex-1 flex items-center gap-2 border border-gray-200 rounded-xl px-3 py-2.5 bg-gray-50 min-w-0">
                <svg className="w-4 h-4 text-gray-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/>
                </svg>
                <span className="text-sm text-gray-500 truncate">{recipientEmail}</span>
              </div>
              <a
                href={`/register${recipientEmail ? `?email=${encodeURIComponent(recipientEmail)}` : ''}`}
                className="flex-shrink-0 bg-brand-600 hover:bg-brand-700 text-white font-semibold text-sm px-5 py-2.5 rounded-xl transition-colors whitespace-nowrap"
              >
                Create account
              </a>
            </div>

            <p className="text-xs text-gray-400">
              By creating an account, you agree to InfoSign's{' '}
              <span className="text-brand-600 font-medium cursor-pointer hover:underline">Privacy Policy</span>
              {' '}and{' '}
              <span className="text-brand-600 font-medium cursor-pointer hover:underline">Terms of Use</span>
            </p>

            <div className="mt-5 pt-5 border-t border-gray-100">
              <p className="text-xs text-gray-400">
                Already have an account?{' '}
                <a href="/login" className="text-brand-600 hover:underline font-semibold">Log in</a>
              </p>
            </div>
          </div>
        ) : (
          /* ── Registered user: existing crypto success card ── */
          <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-8 max-w-md w-full">
            <div className="bg-brand-50 border border-brand-100 rounded-xl p-4 mb-6 text-left">
              <div className="flex items-center gap-2 mb-2">
                <svg className="w-4 h-4 text-brand-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"/>
                </svg>
                <span className="text-xs font-semibold text-brand-700">Cryptographic Signature Applied</span>
              </div>
              <p className="text-xs text-brand-600">Algorithm: SHA-256 + RSA-2048 · Standard: PKCS#7 / ISO 32000</p>
              <p className="text-xs text-gray-400 mt-1">Verified by InfoSign Internal CA</p>
            </div>
            <a href="/dashboard" className="btn-primary w-full justify-center">View Dashboard</a>
          </div>
        )}
      </div>
    );
  }

  // ── Declined terminal screen ─────────────────────────────────────────────
  if (step === 'declined') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
        <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-8 max-w-md w-full text-center">
          <div className="w-14 h-14 bg-gray-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <svg className="w-7 h-7 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/>
            </svg>
          </div>
          <h2 className="text-lg font-semibold text-gray-900 mb-2">Signing Declined</h2>
          <p className="text-sm text-gray-500 leading-relaxed">
            You have declined to sign this document. The sender has been notified.
          </p>
        </div>
      </div>
    );
  }

  // ── Declining — shown when user clicks Decline on the eDisclosure gate.
  // The PDF is never rendered here so document content is never exposed to
  // a signer who withheld consent.
  if (step === 'declining') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
        <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-8 max-w-md w-full">
          <div className="w-12 h-12 bg-red-50 rounded-xl flex items-center justify-center mb-5">
            <svg className="w-6 h-6 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636"/>
            </svg>
          </div>
          <h2 className="text-lg font-bold text-gray-900 mb-1">Decline to Sign</h2>
          <p className="text-sm text-gray-500 mb-5">
            You have chosen not to accept the Electronic Signature Disclosure. Please provide a reason — the sender will be notified.
          </p>
          <label className="label block mb-1.5">Reason for declining <span className="text-red-500">*</span></label>
          <input
            className="input w-full mb-4"
            type="text"
            placeholder="e.g. I need more time to review the document"
            value={declineReason}
            onChange={e => setDeclineReason(e.target.value)}
            autoFocus
          />
          <div className="flex gap-3">
            <button className="btn-secondary flex-1" onClick={() => { setSubmitting(false); setStep('edisclosure'); }}>
              Go back
            </button>
            <button
              className="btn-danger flex-1"
              disabled={!declineReason.trim() || submitting}
              onClick={handleDecline}
            >
              {submitting ? 'Submitting…' : 'Confirm Decline'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── eDisclosure ──────────────────────────────────────────────────────────
  if (step === 'edisclosure') {
    return (
      <EDisclosureScreen onAccept={async () => {
        // External signers have no InfoSign account — just proceed locally.
        // Registered users whose edisclosure_accepted is still false record it in the DB.
        const isExternal = context?.identityGate?.isExternalSigner;
        if (isExternal) {
          setStep('view');
          toast.success('eDisclosure accepted');
          return;
        }
        try {
          const api = await import('../api/client');
          await api.default.post('/auth/edisclosure');
          setStep('view');
          toast.success('eDisclosure accepted');
        } catch { toast.error('Failed to accept eDisclosure'); }
      }} onDecline={() => setStep('declining')} />
    );
  }

  // ── Main signing view ────────────────────────────────────────────────────
  const fields: any[] = context?.fields || [];
  const pageCount: number = context?.documents?.[0]?.page_count || 1;
  const captureFields = fields.filter(needsCapture);
  const signedCount = captureFields.filter((f: any) => signatureData[f.id]).length;
  // allSigned: either no capture fields (date/text only envelope) OR all capture fields are signed
  const allSigned = captureFields.length === 0 || signedCount === captureFields.length;
  const remaining = captureFields.length - signedCount;

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">

      {/* ── Top bar ── */}
      <div className="bg-white border-b border-gray-100 shadow-card sticky top-0 z-20">
        {/* PKI trust strip */}
        <div className="bg-brand-600/[.04] border-b border-brand-100 py-1.5">
          <div className="max-w-6xl mx-auto px-4 flex items-center gap-2">
            <svg className="w-3 h-3 text-brand-600 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>
            <span className="text-[11px] font-semibold text-brand-700">Secured by InfoSign PKI</span>
            <span className="text-gray-300 text-xs">·</span>
            <span className="text-[11px] text-gray-500">SHA-256 + RSA-2048</span>
            <span className="text-gray-300 text-xs">·</span>
            <span className="text-[11px] text-gray-500">PKCS#7 / ISO 32000</span>
          </div>
        </div>

        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 bg-brand-600 rounded flex items-center justify-center flex-shrink-0">
                <svg className="w-3.5 h-3.5 text-white" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd"/></svg>
              </div>
              <h1 className="font-semibold text-gray-900 text-sm truncate">{context?.envelope?.subject}</h1>
            </div>
            <p className="text-xs text-gray-400 mt-0.5 ml-8">{context?.recipient?.user_email}</p>
          </div>

          {/* Progress indicator — "Step X of Y" */}
          {captureFields.length > 0 && (
            <div className="hidden sm:flex items-center gap-2.5">
              <div className="flex items-center gap-1">
                {captureFields.map((_: any, i: number) => (
                  <div key={i} className={`rounded-full transition-all duration-200 ${
                    i < signedCount ? 'w-2 h-2 bg-brand-500' : 'w-2 h-2 bg-gray-200'
                  }`} />
                ))}
              </div>
              <span className="text-xs font-semibold text-gray-600">
                {signedCount} / {captureFields.length}
              </span>
              {remaining > 0 && (
                <span className="badge badge-amber">{remaining} remaining</span>
              )}
            </div>
          )}

          <div className="flex items-center gap-2 flex-shrink-0">
            <button className="btn-secondary text-sm py-2" onClick={() => setDeclineMode(!declineMode)}>Decline</button>

            {/* Request Changes button */}
            {changeRequestSubmitted ? (
              <div className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-700">
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"/>
                </svg>
                Change Requested
              </div>
            ) : (
              <button
                className="btn-secondary text-sm py-2 text-amber-700 border-amber-200 hover:bg-amber-50"
                onClick={() => setShowRequestChanges(true)}
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/>
                </svg>
                Request Changes
              </button>
            )}

            <button
              className="btn-primary text-sm py-2"
              onClick={handleComplete}
              disabled={!allSigned || submitting}
            >
              {submitting ? (
                <><span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin"/>Submitting…</>
              ) : allSigned ? (
                <>
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
                  {changeRequestSubmitted ? 'Sign Anyway' : 'Finish Signing'}
                </>
              ) : remaining === 1 ? 'Sign 1 more field' : `Sign ${remaining} more fields`}
            </button>
          </div>
        </div>
      </div>

      {/* ── Decline form ── */}
      {declineMode && (
        <div className="max-w-6xl mx-auto px-4 pt-4 w-full">
          <div className="bg-red-50 border border-red-200 rounded-2xl p-5">
            <h3 className="font-semibold text-red-800 mb-1">Decline to Sign</h3>
            <p className="text-sm text-red-600 mb-3">Please provide a reason for declining.</p>
            <input className="input mb-3" type="text" placeholder="Reason for declining..."
              value={declineReason} onChange={e => setDeclineReason(e.target.value)} />
            <div className="flex gap-2">
              <button className="btn-secondary" onClick={() => setDeclineMode(false)}>Cancel</button>
              <button className="btn-danger" onClick={handleDecline} disabled={!declineReason.trim() || submitting}>Confirm Decline</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Body ── */}
      <div className="flex-1 max-w-6xl mx-auto px-4 py-5 w-full grid grid-cols-1 lg:grid-cols-3 gap-5">

        {/* PDF viewer with field overlays */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-gray-100 shadow-card overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
            <h2 className="font-semibold text-gray-900 text-sm flex items-center gap-2">
              <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z"/></svg>
              Document
            </h2>
            <div className="flex items-center gap-2">
              {pageCount > 1 && Array.from({ length: pageCount }, (_, i) => (
                <button key={i + 1} onClick={() => setActivePage(i + 1)}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors ${activePage === i + 1 ? 'bg-brand-50 border-brand-300 text-brand-700' : 'bg-white border-gray-100 text-gray-400 hover:border-gray-200'}`}>
                  p.{i + 1}
                </button>
              ))}
              <span className="text-[10px] font-mono text-gray-400 truncate max-w-[180px]">
                SHA: {context?.documents?.[0]?.sha256_hash?.slice(0, 12) || '…'}
              </span>
            </div>
          </div>
          <div className="bg-gray-100 overflow-auto flex justify-center py-4" style={{ minHeight: '600px' }}>
            <div ref={pageRef} className="relative bg-white shadow-sm" style={{ width: '100%', maxWidth: '720px', minHeight: '600px' }}>
              {pdfBlobUrl ? (
                <Document file={pdfBlobUrl}
                  loading={<div className="flex items-center justify-center" style={{ height: '600px' }}><div className="w-8 h-8 border-[3px] border-brand-200 border-t-brand-600 rounded-full animate-spin"/></div>}
                  error={<div className="flex items-center justify-center text-red-400 text-sm" style={{ height: '600px' }}>Failed to load document</div>}>
                  <Page pageNumber={activePage} width={pdfPageWidth} renderTextLayer={false} renderAnnotationLayer={false}/>
                </Document>
              ) : pdfLoadError ? (
                <div className="flex flex-col items-center justify-center gap-3 text-center" style={{ height: '600px' }}>
                  <p className="text-sm text-gray-500">Couldn't load the document preview.</p>
                  <button
                    className="btn-secondary text-sm py-1.5 px-4"
                    onClick={() => {
                      setPdfLoadError(false);
                      const docUrl = signingApi.getDocumentUrl(token!);
                      fetch(docUrl, { credentials: 'include' })
                        .then(r => r.blob())
                        .then(blob => setPdfBlobUrl(URL.createObjectURL(blob)))
                        .catch(() => setPdfLoadError(true));
                    }}
                  >
                    Try again
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-center" style={{ height: '600px' }}>
                  <div className="w-8 h-8 border-[3px] border-brand-200 border-t-brand-600 rounded-full animate-spin"/>
                </div>
              )}

              {/* Field placeholders overlay — same style as sender view */}
              <div className="absolute inset-0 pointer-events-none">
                {fields.filter((f: any) => (f.page_number || 1) === activePage).map((field: any) => {
                  const isSigned = !!signatureData[field.id];
                  const isCapture = needsCapture(field);
                  const isSig = field.field_type === 'signature';
                  const isInitial = field.field_type === 'initials';
                  const isDate = field.field_type === 'date' || field.field_type === 'timestamp';
                  const left = `${field.x}%`;
                  const top = `${field.y}%`;
                  const width = `${field.width}%`;
                  const height = `${field.height}%`;

                  return (
                    <div key={field.id}
                      className={`absolute pointer-events-auto rounded-sm transition-all duration-200 overflow-hidden ${isCapture ? 'cursor-pointer' : 'cursor-default'}`}
                      style={{
                        left, top, width, height,
                        minWidth: isSig ? '80px' : isInitial ? '60px' : '56px',
                        minHeight: isSig ? '32px' : '22px',
                        ...(isCapture
                          ? isSigned
                            ? { background: 'rgba(22,163,74,0.06)', border: '1.5px solid #16a34a' }
                            : { background: 'rgba(245,158,11,0.10)', border: '1.5px dashed #d97706', animation: 'pulse 2s infinite' }
                          : { background: 'rgba(22,163,74,0.06)', border: '1.5px solid #16a34a' }
                        ),
                      }}
                      onClick={() => { if (isCapture) setShowAdoptModal(true); }}
                    >
                      <div className="w-full h-full flex flex-col items-center justify-center px-1.5 overflow-hidden">

                        {/* Signature — signed: show image; unsigned: show "Sign Here" */}
                        {isSig && (
                          isSigned ? (
                            <img src={signatureData[field.id]} alt="signature" className="w-full h-full object-contain p-0.5"/>
                          ) : (
                            <>
                              <svg className="w-3.5 h-3.5 text-amber-600 mb-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"/></svg>
                              <span className="font-semibold text-amber-700 text-center leading-none" style={{ fontSize: '8px' }}>Sign Here</span>
                            </>
                          )
                        )}

                        {/* Initials — signed: show image; unsigned: show "Initial Here" */}
                        {isInitial && (
                          isSigned ? (
                            <img src={signatureData[field.id]} alt="initials" className="w-full h-full object-contain p-0.5"/>
                          ) : (
                            <>
                              <svg className="w-3 h-3 text-amber-600 mb-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129"/></svg>
                              <span className="font-semibold text-amber-700 text-center leading-none" style={{ fontSize: '8px' }}>Initial Here</span>
                            </>
                          )
                        )}

                        {/* Date / Timestamp */}
                        {isDate && (
                          <span className="text-center font-medium text-green-700 leading-tight px-0.5" style={{ fontSize: '9px' }}>
                            {signatureData[field.id] || new Date().toLocaleDateString('en-IN')}
                          </span>
                        )}

                        {/* Contact info / text / input fields — show current value */}
                        {!isSig && !isInitial && !isDate && field.field_type !== 'drawing' && (
                          <span className="text-center font-medium text-green-700 truncate w-full" style={{ fontSize: '9px' }}>
                            {signatureData[field.id] || field.preview_data || field.field_type}
                          </span>
                        )}

                        {/* Drawing overlay — show thumbnail if captured */}
                        {field.field_type === 'drawing' && (
                          signatureData[field.id] ? (
                            <img src={signatureData[field.id]} alt="drawing" className="w-full h-full object-contain p-0.5"/>
                          ) : (
                            <>
                              <svg className="w-3 h-3 text-amber-600 mb-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"/></svg>
                              <span className="font-semibold text-amber-700 text-center leading-none" style={{ fontSize: '8px' }}>Draw Here</span>
                            </>
                          )
                        )}

                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Signature fields panel */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-card overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-gray-100">
            <h2 className="font-semibold text-gray-900 text-sm">Your Fields</h2>
            <p className="text-xs text-gray-400 mt-0.5">{fields.length} field{fields.length !== 1 ? 's' : ''} to complete</p>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {fields.map((field: any) => {
              const isSigInitials = field.field_type === 'signature' || field.field_type === 'initials';
              const confirmed = signatureData[field.id];
              const hasPrefill = field.preview_data && !confirmed;

              return (
                <div
                  key={field.id}
                  className={`rounded-xl border-2 p-3 transition-all duration-200 ${
                    confirmed ? 'border-brand-300 bg-brand-50/50' : 'border-gray-200 bg-white hover:border-gray-300'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      {confirmed ? (
                        <div className="w-5 h-5 bg-brand-500 rounded-full flex items-center justify-center">
                          <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
                        </div>
                      ) : (
                        <div className="w-5 h-5 bg-gray-100 rounded-full border-2 border-gray-300" />
                      )}
                      <span className="text-xs font-semibold text-gray-700 capitalize">{field.field_type}</span>
                    </div>
                    <span className="text-[10px] text-gray-400 bg-gray-50 px-1.5 py-0.5 rounded">Page {field.page_number}</span>
                  </div>

                  {isSigInitials && confirmed && (
                    <div>
                      <img src={confirmed} alt={field.field_type} className="h-10 w-full object-contain mb-2 rounded" />
                      <div className="flex gap-2">
                        <button className="text-xs text-red-400 hover:text-red-600 font-medium transition-colors"
                          onClick={() => setSignatureData(p => { const n = { ...p }; delete n[field.id]; return n; })}>Clear</button>
                        <button className="text-xs text-brand-600 hover:text-brand-700 font-medium transition-colors"
                          onClick={() => setShowAdoptModal(true)}>Change</button>
                      </div>
                    </div>
                  )}

                  {isSigInitials && hasPrefill && (
                    <div>
                      <img src={field.preview_data} alt="pre-filled" className="h-10 w-full object-contain mb-2 opacity-60 rounded" />
                      <div className="flex gap-2">
                        <button className="btn-primary text-xs py-1 px-2 flex-1"
                          onClick={() => setSignatureData(p => ({ ...p, [field.id]: field.preview_data }))}>
                          Use this
                        </button>
                        <button className="btn-secondary text-xs py-1 px-2"
                          onClick={() => setShowAdoptModal(true)}>Change</button>
                      </div>
                    </div>
                  )}

                  {isSigInitials && !confirmed && !hasPrefill && (
                    <button
                      className="w-full text-center py-2 text-xs font-semibold text-brand-600 hover:text-brand-700 bg-brand-50 hover:bg-brand-100 rounded-lg transition-colors"
                      onClick={() => setShowAdoptModal(true)}
                    >
                      Click to sign
                    </button>
                  )}

                  {field.field_type === 'date' && (
                    <p className="text-sm text-gray-700 font-medium">{signatureData[field.id] || new Date().toLocaleDateString('en-IN')}</p>
                  )}

                  {/* Auto-filled contact info: name, email */}
                  {(field.field_type === 'name' || field.field_type === 'email') && (
                    <div className="bg-gray-50 rounded-lg px-2.5 py-1.5">
                      <p className="text-xs text-gray-700 font-medium truncate">{signatureData[field.id] || field.preview_data || '—'}</p>
                      <p className="text-[10px] text-gray-400 mt-0.5">Auto-filled</p>
                    </div>
                  )}

                  {/* Signer-fillable text inputs: company, title, text, number, dropdown, radio */}
                  {(['company','title','text','number','dropdown','radio'] as string[]).includes(field.field_type) && (
                    <input
                      type={field.field_type === 'number' ? 'number' : 'text'}
                      className="w-full text-xs border border-gray-200 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-brand-200 focus:border-brand-400 text-gray-700 bg-white"
                      placeholder={`Enter ${field.field_type}…`}
                      value={signatureData[field.id] || ''}
                      onChange={e => setSignatureData(p => ({ ...p, [field.id]: e.target.value }))}
                    />
                  )}

                  {/* Note — textarea */}
                  {field.field_type === 'note' && (
                    <textarea
                      className="w-full text-xs border border-gray-200 rounded-lg px-2 py-1.5 resize-none focus:outline-none focus:ring-2 focus:ring-brand-200 focus:border-brand-400 text-gray-700 bg-white"
                      rows={2}
                      placeholder="Enter note…"
                      value={signatureData[field.id] || ''}
                      onChange={e => setSignatureData(p => ({ ...p, [field.id]: e.target.value }))}
                    />
                  )}

                  {/* Checkbox toggle */}
                  {field.field_type === 'checkbox' && (
                    <button
                      className={`flex items-center gap-2 text-xs font-medium px-3 py-2 rounded-lg border transition-all w-full ${
                        signatureData[field.id] === '✓ Checked'
                          ? 'bg-brand-50 border-brand-300 text-brand-700'
                          : 'bg-white border-gray-200 text-gray-600 hover:border-gray-300'
                      }`}
                      onClick={() => setSignatureData(p => ({
                        ...p,
                        [field.id]: p[field.id] === '✓ Checked' ? '' : '✓ Checked',
                      }))}
                    >
                      <div className={`w-4 h-4 rounded border-2 flex-shrink-0 flex items-center justify-center ${
                        signatureData[field.id] === '✓ Checked' ? 'bg-brand-600 border-brand-600' : 'border-gray-300'
                      }`}>
                        {signatureData[field.id] === '✓ Checked' && (
                          <svg className="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/>
                          </svg>
                        )}
                      </div>
                      {signatureData[field.id] === '✓ Checked' ? 'Checked' : 'Click to check'}
                    </button>
                  )}

                  {/* Drawing — capture modal (same UX as signature) */}
                  {field.field_type === 'drawing' && confirmed && (
                    <div>
                      <img src={confirmed} alt="drawing" className="h-10 w-full object-contain mb-2 rounded" />
                      <div className="flex gap-2">
                        <button className="text-xs text-red-400 hover:text-red-600 font-medium transition-colors"
                          onClick={() => setSignatureData(p => { const n = { ...p }; delete n[field.id]; return n; })}>Clear</button>
                        <button className="text-xs text-brand-600 hover:text-brand-700 font-medium transition-colors"
                          onClick={() => setShowAdoptModal(true)}>Change</button>
                      </div>
                    </div>
                  )}
                  {field.field_type === 'drawing' && !confirmed && (
                    <button
                      className="w-full text-center py-2 text-xs font-semibold text-brand-600 hover:text-brand-700 bg-brand-50 hover:bg-brand-100 rounded-lg transition-colors"
                      onClick={() => setShowAdoptModal(true)}
                    >
                      Click to draw
                    </button>
                  )}
                </div>
              );
            })}
            {fields.length === 0 && (
              <div className="text-center py-8 text-gray-400">
                <p className="text-sm">No fields assigned to you</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Adopt Your Signature Modal ── */}
      {showAdoptModal && (
        <SignatureCaptureModal
          fullName={context?.recipient?.full_name || user?.full_name || ''}
          onAdopt={handleAdopt}
          onCancel={() => setShowAdoptModal(false)}
          savedSignature={savedSignature}
          savedInitials={savedInitials}
        />
      )}

      {/* ── Request Changes Modal ── */}
      {showRequestChanges && token && (
        <RequestChangesModal
          token={token}
          envelopeSubject={context?.envelope?.subject || 'Document'}
          senderName={context?.senderName}
          onClose={() => setShowRequestChanges(false)}
          onSubmitted={() => {
            setChangeRequestSubmitted(true);
            setShowRequestChanges(false);
          }}
        />
      )}
    </div>
  );
}