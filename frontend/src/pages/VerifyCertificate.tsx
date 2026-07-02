import React, { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { verifyApi } from '../api/envelopes';
import { StatusBadge, IdentityBadge } from '../components/StatusBadge';
import { motion } from 'framer-motion';

// Returns hex hash of file. Uses Web Crypto when available (HTTPS / localhost).
// Falls back to the server-side endpoint when running over plain HTTP (e.g. LAN IP),
// where crypto.subtle is blocked by the browser's secure-context requirement.
async function sha256Hex(
  file: File,
  envelopeId: string,
): Promise<{ hex: string; serverMatch?: boolean }> {
  if (window.isSecureContext && crypto?.subtle) {
    const buf = await file.arrayBuffer();
    const hashBuf = await crypto.subtle.digest('SHA-256', buf);
    const hex = Array.from(new Uint8Array(hashBuf))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
    return { hex };
  }

  // Non-secure context (HTTP over LAN): send raw bytes to server for hashing
  const buf = await file.arrayBuffer();
  const resp = await fetch(`/api/verify/${envelopeId}/check`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: buf,
  });
  if (!resp.ok) throw new Error('Server hash check failed');
  const { computed, match } = await resp.json();
  return { hex: computed, serverMatch: match };
}

// ── Hash cell with copy button ────────────────────────────────────────────────
function HashCell({ hash }: { hash: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(hash).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };
  return (
    <div className="bg-gray-50 rounded-xl p-3 border border-gray-100 group">
      <div className="flex items-center justify-between mb-1.5">
        <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider">SHA-256 Hash</p>
        <button onClick={copy}
          className="flex items-center gap-1 text-[10px] font-medium text-gray-400 hover:text-brand-600 transition-colors opacity-0 group-hover:opacity-100">
          {copied ? (
            <>
              <svg className="w-3 h-3 text-brand-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
              Copied!
            </>
          ) : (
            <>
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3"/></svg>
              Copy
            </>
          )}
        </button>
      </div>
      <p className="text-xs font-mono text-gray-600 break-all leading-relaxed">{hash}</p>
    </div>
  );
}

// ── Main ─────────────────────────────────────────────────────────────────────
export function VerifyCertificate() {
  const { envelopeId } = useParams<{ envelopeId: string }>();
  const [data, setData]     = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]   = useState('');

  // Document verification
  const [dragOver, setDragOver]     = useState(false);
  const [verifyStatus, setVerifyStatus] = useState<'idle'|'hashing'|'match'|'mismatch'|'error'>('idle');
  const isSecure = window.isSecureContext;
  const [computedHash, setComputedHash] = useState('');
  const [fileName, setFileName]     = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Track drag depth so onDragLeave doesn't fire when moving over child elements
  const dragDepth = useRef(0);

  async function handleFile(file: File) {
    if (!file.name.toLowerCase().endsWith('.pdf')) return;
    setFileName(file.name);
    setVerifyStatus('hashing');
    setComputedHash('');
    try {
      const { hex, serverMatch } = await sha256Hex(file, envelopeId!);
      setComputedHash(hex);
      if (serverMatch !== undefined) {
        // Server already compared — trust its result directly
        setVerifyStatus(serverMatch ? 'match' : 'mismatch');
      } else {
        const expected = (data?.document?.sha256Hash ?? '').toLowerCase().trim();
        setVerifyStatus(hex === expected ? 'match' : 'mismatch');
      }
    } catch (e) {
      console.error('Hash computation failed:', e);
      setVerifyStatus('error');
    }
  }

  useEffect(() => {
    if (!envelopeId) return;
    verifyApi.verify(envelopeId)
      .then(res => setData(res.data))
      .catch(() => setError('Envelope not found or verification failed'))
      .finally(() => setLoading(false));
  }, [envelopeId]);

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="w-10 h-10 border-[3px] border-brand-200 border-t-brand-600 rounded-full animate-spin mx-auto mb-3"/>
          <p className="text-sm text-gray-500 font-medium">Verifying certificate…</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-8 max-w-md w-full text-center">
          <div className="w-14 h-14 bg-red-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <svg className="w-7 h-7 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/>
            </svg>
          </div>
          <h2 className="text-lg font-semibold text-gray-900 mb-2">Verification Failed</h2>
          <p className="text-sm text-gray-500">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 py-10 px-4">
      <div className="max-w-2xl mx-auto space-y-4">

        {/* ── Verified banner — animated entrance ── */}
        <motion.div
          initial={{ opacity: 0, y: -16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.25, 0.46, 0.45, 0.94] }}
          className="rounded-2xl p-6 text-white relative overflow-hidden"
          style={{ background: 'linear-gradient(135deg, #15803d 0%, #16a34a 50%, #059669 100%)' }}
        >
          {/* Decorative dot grid */}
          <div className="absolute inset-0 pointer-events-none opacity-10"
            style={{ backgroundImage: 'radial-gradient(circle, white 1px, transparent 1px)', backgroundSize: '18px 18px' }}/>

          <div className="relative flex items-start gap-4">
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.2, type: 'spring', stiffness: 260, damping: 20 }}
              className="w-12 h-12 bg-white/20 rounded-xl flex items-center justify-center flex-shrink-0"
            >
              <svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z"/>
              </svg>
            </motion.div>
            <div className="flex-1">
              <motion.h1
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.25 }}
                className="text-xl font-bold text-white leading-tight"
              >
                Certificate Verified
              </motion.h1>
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.35 }}
                className="text-brand-200 text-xs mt-0.5 mb-2"
              >
                InfoSign Certificate Authority · PKI / PKCS#7 / ISO 32000
              </motion.p>
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.4 }}
                className="text-brand-100 text-sm leading-relaxed"
              >
                This document has been digitally signed using PKI cryptography and verified by the InfoSign CA chain.
              </motion.p>
            </div>

            {/* Print button */}
            <button
              onClick={() => window.print()}
              className="flex-shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-medium transition-colors border border-white/20"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"/></svg>
              Print
            </button>
          </div>
        </motion.div>

        {/* ── Envelope Details ── */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15, duration: 0.4 }}
          className="bg-white rounded-2xl border border-gray-100 shadow-card p-5"
        >
          <h2 className="text-sm font-semibold text-gray-900 mb-4">Envelope Details</h2>
          <div className="grid grid-cols-2 gap-x-6 gap-y-4">
            {[
              { label: 'Envelope ID', value: <span className="font-mono text-xs text-gray-700 break-all leading-relaxed">{data.envelopeId}</span> },
              { label: 'Status',      value: <StatusBadge status={data.status}/> },
              { label: 'Subject',     value: <span className="font-medium text-gray-900 text-sm">{data.subject}</span> },
              { label: 'Completed',   value: <span className="text-sm text-gray-700">{data.completedAt ? new Date(data.completedAt).toLocaleString('en-IN') : '—'}</span> },
            ].map(row => (
              <div key={row.label}>
                <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1">{row.label}</p>
                {row.value}
              </div>
            ))}
          </div>
        </motion.div>

        {/* ── Document Integrity ── */}
        {data.document && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.22, duration: 0.4 }}
            className="bg-white rounded-2xl border border-gray-100 shadow-card p-5"
          >
            <div className="flex items-center gap-2 mb-3">
              <svg className="w-4 h-4 text-brand-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"/></svg>
              <h2 className="text-sm font-semibold text-gray-900">Document Integrity</h2>
              <span className="ml-auto inline-flex items-center gap-1 text-xs text-brand-600 font-semibold bg-brand-50 px-2.5 py-0.5 rounded-full border border-brand-100">
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
                Verified
              </span>
            </div>
            <p className="text-sm font-medium text-gray-800 mb-3">{data.document.name}</p>
            <HashCell hash={data.document.sha256Hash}/>
          </motion.div>
        )}

        {/* ── Verify Your Document ── */}
        {data?.document && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.28, duration: 0.4 }}
            className="bg-white rounded-2xl border border-gray-100 shadow-card p-5"
          >
            <div className="flex items-center gap-2 mb-4">
              <svg className="w-4 h-4 text-brand-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"/>
              </svg>
              <h2 className="text-sm font-semibold text-gray-900">Verify Your Document</h2>
            </div>

            <p className="text-xs text-gray-500 mb-4 leading-relaxed">
              Drop the signed PDF you received below. We'll compute its SHA-256 hash
              {isSecure
                ? ' in your browser and compare it to the hash on record — no file is uploaded to any server.'
                : ' on the InfoSign server and compare it to the hash on record.'}
            </p>

            {/* Drop zone — using <label> so clicking it natively opens the file picker
                without any JS .click() call, avoiding the propagation-loop bug */}
            <input
              ref={fileInputRef}
              id="pdf-verify-input"
              type="file"
              accept=".pdf"
              className="sr-only"
              onChange={e => { const f = e.target.files?.[0]; if (f) { handleFile(f); e.target.value = ''; } }}
            />
            <label
              htmlFor="pdf-verify-input"
              onDragEnter={e => { e.preventDefault(); dragDepth.current++; setDragOver(true); }}
              onDragOver={e => { e.preventDefault(); }}
              onDragLeave={() => { dragDepth.current--; if (dragDepth.current === 0) setDragOver(false); }}
              onDrop={e => {
                e.preventDefault();
                dragDepth.current = 0;
                setDragOver(false);
                const f = e.dataTransfer.files[0];
                if (f) handleFile(f);
              }}
              className={`relative border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all duration-200 block ${
                dragOver
                  ? 'border-brand-400 bg-brand-50'
                  : verifyStatus === 'match'
                  ? 'border-green-300 bg-green-50'
                  : verifyStatus === 'mismatch'
                  ? 'border-red-300 bg-red-50'
                  : 'border-gray-200 hover:border-brand-300 hover:bg-gray-50'
              }`}
            >

              {verifyStatus === 'idle' && (
                <>
                  <svg className="w-8 h-8 text-gray-300 mx-auto mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m6.75 12H9m1.5-12H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z"/>
                  </svg>
                  <p className="text-sm font-medium text-gray-600">Drop signed PDF here</p>
                  <p className="text-xs text-gray-400 mt-1">or click to browse</p>
                </>
              )}

              {verifyStatus === 'hashing' && (
                <div className="flex flex-col items-center gap-2">
                  <div className="w-7 h-7 border-[3px] border-brand-200 border-t-brand-600 rounded-full animate-spin"/>
                  <p className="text-sm text-gray-500">Computing SHA-256…</p>
                </div>
              )}

              {verifyStatus === 'match' && (
                <div className="flex flex-col items-center gap-2">
                  <div className="w-10 h-10 bg-green-100 rounded-full flex items-center justify-center">
                    <svg className="w-5 h-5 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/>
                    </svg>
                  </div>
                  <p className="text-sm font-semibold text-green-700">Document is authentic</p>
                  <p className="text-xs text-green-600">{fileName} · Hash matches exactly</p>
                </div>
              )}

              {verifyStatus === 'mismatch' && (
                <div className="flex flex-col items-center gap-2">
                  <div className="w-10 h-10 bg-red-100 rounded-full flex items-center justify-center">
                    <svg className="w-5 h-5 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/>
                    </svg>
                  </div>
                  <p className="text-sm font-semibold text-red-700">Hash mismatch — document may be tampered</p>
                  <p className="text-xs text-red-500">{fileName}</p>
                </div>
              )}

              {verifyStatus === 'error' && (
                <div className="flex flex-col items-center gap-2">
                  <div className="w-10 h-10 bg-orange-100 rounded-full flex items-center justify-center">
                    <svg className="w-5 h-5 text-orange-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"/>
                    </svg>
                  </div>
                  <p className="text-sm font-semibold text-orange-700">Verification failed</p>
                  <p className="text-xs text-orange-500">Make sure it is a valid PDF and try again</p>
                </div>
              )}
            </label>

            {/* Show computed hash after check */}
            {computedHash && (
              <div className="mt-3 space-y-2">
                <div className={`rounded-lg p-3 border text-xs font-mono break-all ${
                  verifyStatus === 'match'
                    ? 'bg-green-50 border-green-200 text-green-800'
                    : 'bg-red-50 border-red-200 text-red-800'
                }`}>
                  <span className="font-sans font-semibold text-[10px] uppercase tracking-wider block mb-1 opacity-70">
                    Your file's SHA-256
                  </span>
                  {computedHash}
                </div>
                {(verifyStatus === 'match' || verifyStatus === 'mismatch' || verifyStatus === 'error') && (
                  <button
                    onClick={e => { e.stopPropagation(); setVerifyStatus('idle'); setComputedHash(''); setFileName(''); if (fileInputRef.current) fileInputRef.current.value = ''; }}
                    className="text-xs text-gray-400 hover:text-gray-600 transition-colors"
                  >
                    Try another file
                  </button>
                )}
              </div>
            )}
          </motion.div>
        )}

        {/* ── Signers ── */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.35, duration: 0.4 }}
          className="bg-white rounded-2xl border border-gray-100 shadow-card p-5"
        >
          <h2 className="text-sm font-semibold text-gray-900 mb-4">
            Signers <span className="text-gray-400 font-normal">({data.signers?.length ?? 0})</span>
          </h2>
          <div className="space-y-3">
            {data.signers?.map((signer: any, i: number) => (
              <div key={i} className={`rounded-xl border p-4 ${signer.status === 'SIGNED' ? 'border-brand-200 bg-brand-50/30' : 'border-gray-100'}`}>
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-brand-100 flex items-center justify-center text-sm font-bold text-brand-700 flex-shrink-0">
                    {signer.name?.charAt(0).toUpperCase() || (i + 1)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-gray-900 text-sm">{signer.name}</p>
                    <p className="text-xs text-gray-500">{signer.email}</p>
                  </div>
                  <IdentityBadge level={signer.identityLevel}/>
                </div>
                {signer.signedAt && (
                  <div className="flex items-center gap-1.5 mt-2.5 ml-12">
                    <svg className="w-3 h-3 text-brand-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                    <p className="text-xs text-gray-500">
                      Signed {new Date(signer.signedAt).toLocaleString('en-IN')}
                    </p>
                  </div>
                )}
              </div>
            ))}
          </div>
        </motion.div>

        {/* ── Sender ── */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.33, duration: 0.4 }}
          className="bg-white rounded-2xl border border-gray-100 shadow-card p-4 flex items-center gap-3"
        >
          <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-xs font-bold text-gray-600 flex-shrink-0">
            {data.sender?.name?.charAt(0).toUpperCase() || 'S'}
          </div>
          <p className="text-sm text-gray-500">
            Sent by <strong className="text-gray-800">{data.sender?.name}</strong>
            <span className="text-gray-400"> · {data.sender?.email}</span>
          </p>
        </motion.div>

        {/* ── PKI chain note ── */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.4, duration: 0.4 }}
          className="flex items-center gap-2 px-4 py-3 rounded-xl bg-gray-100/80 border border-gray-200"
        >
          <svg className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>
          <p className="text-xs text-gray-500">
            Signed with <strong>SHA-256 · RSA-2048 · PKCS#7</strong> — ISO 32000 compliant digital signature
          </p>
        </motion.div>

      </div>
    </div>
  );
}
