import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { StatusBadge } from '../components/StatusBadge';
import { AuditTimeline } from '../components/AuditTimeline';
import { TrustIndicator } from '../components/TrustIndicator';
import { envelopeApi, EnvelopeDetail as EnvDetail } from '../api/envelopes';
import { useSocket } from '../hooks/useSocket';
import { useAuth } from '../hooks/useAuth';
import toast from 'react-hot-toast';
import api from '../api/client';

// ── Helpers ────────────────────────────────────────────────────────────────────
function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins  = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days  = Math.floor(diff / 86400000);
  if (mins  < 1)   return 'just now';
  if (mins  < 60)  return `${mins}m ago`;
  if (hours < 24)  return `${hours}h ago`;
  if (days  < 7)   return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-IN');
}

// ── Status banner config ───────────────────────────────────────────────────────
const bannerConfig: Record<string, { bg: string; border: string; icon: string; text: string; sub: (e: EnvDetail) => string }> = {
  COMPLETED: {
    bg: 'bg-brand-50', border: 'border-brand-200', icon: 'text-brand-600', text: 'text-brand-800',
    sub: e => e.completed_at ? `Completed ${relativeTime(e.completed_at)}` : 'All parties have signed',
  },
  SENT: {
    bg: 'bg-blue-50', border: 'border-blue-200', icon: 'text-blue-600', text: 'text-blue-800',
    sub: e => `Sent ${relativeTime(e.created_at)} · waiting for ${e.recipients.filter(r => r.status === 'PENDING').length} signature(s)`,
  },
  DELIVERED: {
    bg: 'bg-blue-50', border: 'border-blue-200', icon: 'text-blue-600', text: 'text-blue-800',
    sub: e => `Delivered · ${e.recipients.filter(r => r.status === 'PENDING').length} signer(s) remaining`,
  },
  VOIDED: {
    bg: 'bg-gray-50', border: 'border-gray-200', icon: 'text-gray-500', text: 'text-gray-700',
    sub: () => 'This envelope has been voided',
  },
  DECLINED: {
    bg: 'bg-red-50', border: 'border-red-200', icon: 'text-red-600', text: 'text-red-800',
    sub: () => 'A recipient declined to sign',
  },
  TAMPERED: {
    bg: 'bg-red-50', border: 'border-red-300', icon: 'text-red-700', text: 'text-red-900',
    sub: () => 'Document integrity check failed — envelope locked',
  },
  DRAFT: {
    bg: 'bg-gray-50', border: 'border-gray-200', icon: 'text-gray-400', text: 'text-gray-600',
    sub: () => 'Draft — not yet sent to recipients',
  },
};

export function EnvelopeDetail() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { joinEnvelope, on } = useSocket();
  const [envelope, setEnvelope] = useState<EnvDetail | null>(null);
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [voidReason, setVoidReason] = useState('');
  const [showVoid, setShowVoid] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadingCert, setDownloadingCert] = useState(false);
  const [reminderSending, setReminderSending] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const fetchData = async () => {
    if (!id) return;
    try {
      const [envRes, histRes] = await Promise.all([
        envelopeApi.get(id),
        envelopeApi.history(id),
      ]);
      setEnvelope(envRes.data);
      setEvents(histRes.data);
    } catch { toast.error('Failed to load envelope'); }
    finally { setLoading(false); }
  };

  useEffect(() => { fetchData(); }, [id]);

  useEffect(() => {
    if (!id) return;
    joinEnvelope(id);
    const off1 = on('envelope:recipient_signed', () => { fetchData(); toast('A recipient has signed!'); });
    const off2 = on('envelope:completed', () => { fetchData(); toast.success('All parties have signed! Envelope completed.'); });
    return () => { off1(); off2(); };
  }, [id]);

  const downloadFile = async (type: 'pdf' | 'certificate') => {
    if (!id) return;
    const isCert = type === 'certificate';
    if (isCert) setDownloadingCert(true); else setDownloading(true);
    try {
      const url = isCert ? `/envelopes/${id}/certificate` : `/envelopes/${id}/download`;
      const res = await api.get(url, { responseType: 'blob' });
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = isCert ? `certificate-${id}.pdf` : `${envelope?.subject || 'document'}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(objectUrl);
      toast.success(isCert ? 'Certificate downloaded' : 'PDF downloaded');
    } catch (err: any) {
      const msg = err.response?.status === 404
        ? (isCert ? 'Certificate not available yet' : 'Document not found')
        : 'Download failed';
      toast.error(msg);
    } finally {
      if (isCert) setDownloadingCert(false); else setDownloading(false);
    }
  };

  const handleVoid = async () => {
    if (!id || !voidReason) return;
    try {
      await envelopeApi.void(id, voidReason);
      toast.success('Envelope voided');
      fetchData();
      setShowVoid(false);
    } catch (err: any) { toast.error(err.response?.data?.error || 'Failed to void'); }
  };

  const handleRemind = async (recipientId: string) => {
    if (!id) return;
    setReminderSending(recipientId);
    try {
      await envelopeApi.remind(id, recipientId);
      toast.success('Reminder sent');
      fetchData();
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to send reminder');
    } finally {
      setReminderSending(null);
    }
  };

  const handleSend = async () => {
    if (!id) return;
    setSending(true);
    try {
      await envelopeApi.send(id);
      toast.success('Signing invitations sent to all recipients!');
      fetchData();
    } catch (err: any) {
      const msg = err.response?.data?.error || 'Failed to send envelope';
      toast.error(msg);
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <Layout>
        <div className="space-y-6 fade-in-up">
          <div className="flex items-center gap-3">
            <div className="skeleton h-4 w-24 rounded" />
          </div>
          <div className="skeleton h-8 w-64 rounded" />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-4">
              {[1,2].map(i => <div key={i} className="skeleton h-40 rounded-2xl" />)}
            </div>
            <div className="skeleton h-96 rounded-2xl" />
          </div>
        </div>
      </Layout>
    );
  }

  if (!envelope) {
    return (
      <Layout>
        <div className="text-center py-20">
          <p className="text-gray-400 text-lg">Envelope not found</p>
          <Link to="/dashboard" className="btn-secondary mt-4 inline-flex">← Back to Dashboard</Link>
        </div>
      </Layout>
    );
  }

  const intCA = 'DocuSign Internal CA';
  const isCompleted = envelope.status === 'COMPLETED';
  const isDraft = envelope.status === 'DRAFT';
  const canVoid = ['DRAFT', 'SENT', 'DELIVERED'].includes(envelope.status);
  const isSenderOrAdmin = user?.id === envelope.sender_id || user?.role === 'admin';
  const hasRecipients = envelope.recipients.length > 0;
  const signedCount = envelope.recipients.filter(r => r.status === 'SIGNED').length;

  return (
    <Layout>
      <div className="space-y-6 fade-in-up">

        {/* ── Back + Header ── */}
        <div>
          <Link to="/dashboard" className="inline-flex items-center gap-1.5 text-sm text-gray-400 hover:text-gray-700 transition-colors mb-3">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7"/></svg>
            Dashboard
          </Link>

          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-gray-900 tracking-tight">{envelope.subject}</h1>
              <div className="flex items-center gap-2.5 mt-2 flex-wrap">
                <StatusBadge status={envelope.status} />
                <span className="text-xs text-gray-400 font-mono">ID: {envelope.id.slice(0, 8)}…</span>
                <span className="text-xs text-gray-400">
                  Created {new Date(envelope.created_at).toLocaleDateString('en-IN')}
                </span>
                {envelope.completed_at && (
                  <span className="text-xs text-brand-600 font-medium">
                    Completed {new Date(envelope.completed_at).toLocaleDateString('en-IN')}
                  </span>
                )}
              </div>
            </div>

            <div className="flex gap-2 flex-shrink-0">
              {isDraft && isSenderOrAdmin && hasRecipients && (
                <button
                  onClick={handleSend}
                  disabled={sending}
                  className="btn-primary text-sm flex items-center gap-1.5"
                >
                  {sending ? (
                    <>
                      <span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                      Sending…
                    </>
                  ) : (
                    <>
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                      </svg>
                      Send Envelope
                    </>
                  )}
                </button>
              )}
              {isCompleted && (
                <>
                  <button onClick={() => downloadFile('pdf')} disabled={downloading} className="btn-secondary text-sm">
                    {downloading ? (
                      <span className="flex items-center gap-1.5"><span className="w-3.5 h-3.5 border-2 border-gray-400 border-t-transparent rounded-full animate-spin"/>Downloading…</span>
                    ) : (
                      <span className="flex items-center gap-1.5">
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
                        Download PDF
                      </span>
                    )}
                  </button>
                  <button onClick={() => downloadFile('certificate')} disabled={downloadingCert} className="btn-primary text-sm">
                    {downloadingCert ? (
                      <span className="flex items-center gap-1.5"><span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin"/>Downloading…</span>
                    ) : (
                      <span className="flex items-center gap-1.5">
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z"/></svg>
                        Certificate
                      </span>
                    )}
                  </button>
                </>
              )}
              {canVoid && (
                <button className="btn-danger text-sm" onClick={() => setShowVoid(!showVoid)}>
                  Void
                </button>
              )}
            </div>
          </div>
        </div>

        {/* ── Status banner ── */}
        {(() => {
          const b = bannerConfig[envelope.status];
          if (!b) return null;
          const icons: Record<string, React.ReactNode> = {
            COMPLETED: <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/>,
            SENT:      <path strokeLinecap="round" strokeLinejoin="round" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"/>,
            DELIVERED: <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/>,
            VOIDED:    <path strokeLinecap="round" strokeLinejoin="round" d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636"/>,
            DECLINED:  <path strokeLinecap="round" strokeLinejoin="round" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z"/>,
            TAMPERED:  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/>,
            DRAFT:     <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/>,
          };
          return (
            <div className={`${b.bg} border ${b.border} rounded-2xl px-5 py-3.5 flex items-center gap-3`}>
              <svg className={`w-5 h-5 flex-shrink-0 ${b.icon}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                {icons[envelope.status]}
              </svg>
              <div className="min-w-0">
                <p className={`text-sm font-semibold ${b.text}`}>{b.sub(envelope)}</p>
              </div>
            </div>
          );
        })()}

        {/* ── DRAFT action prompt ── */}
        {isDraft && isSenderOrAdmin && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl px-5 py-4 flex items-start gap-3">
            <svg className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-amber-800">Ready to send?</p>
              {hasRecipients ? (
                <p className="text-sm text-amber-700 mt-0.5">
                  Click <span className="font-semibold">Send Envelope</span> to deliver signing invitations to all {envelope.recipients.length} recipient{envelope.recipients.length !== 1 ? 's' : ''}.
                </p>
              ) : (
                <p className="text-sm text-amber-700 mt-0.5">
                  No recipients have been added yet. Add recipients before sending.
                </p>
              )}
            </div>
          </div>
        )}

        {/* ── Void form ── */}
        {showVoid && (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-5">
            <h3 className="font-semibold text-red-800 mb-1">Void Envelope</h3>
            <p className="text-sm text-red-600 mb-3">Provide a reason for voiding this envelope.</p>
            <input className="input mb-3" type="text" placeholder="Reason for voiding..."
              value={voidReason} onChange={e => setVoidReason(e.target.value)} />
            <div className="flex gap-2">
              <button className="btn-secondary" onClick={() => setShowVoid(false)}>Cancel</button>
              <button className="btn-danger" onClick={handleVoid} disabled={!voidReason}>Confirm Void</button>
            </div>
          </div>
        )}

        {/* ── Recipient step timeline ── */}
        {envelope.recipients.length > 0 && !['DRAFT', 'VOIDED', 'DECLINED'].includes(envelope.status) && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-card px-5 py-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-semibold text-gray-700">Signing Progress</span>
              <span className="text-xs font-medium text-gray-400">
                {signedCount} / {envelope.recipients.length} signed
              </span>
            </div>
            {/* Step strip */}
            <div className="flex items-center gap-0">
              {envelope.recipients.map((r, idx) => {
                const isSigned   = r.status === 'SIGNED';
                const isDeclined = r.status === 'DECLINED';
                return (
                  <React.Fragment key={r.id}>
                    {idx > 0 && (
                      <div className={`flex-1 h-0.5 mx-1 ${isSigned ? 'bg-brand-400' : 'bg-gray-200'}`} />
                    )}
                    <div className="flex flex-col items-center gap-1 flex-shrink-0">
                      <div className={`w-8 h-8 rounded-full border-2 flex items-center justify-center text-xs font-bold transition-all ${
                        isSigned   ? 'bg-brand-500 border-brand-500 text-white' :
                        isDeclined ? 'bg-red-100 border-red-400 text-red-600' :
                                     'bg-white border-gray-300 text-gray-400'
                      }`}>
                        {isSigned ? (
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
                        ) : isDeclined ? '✕' : (
                          r.full_name?.charAt(0).toUpperCase() || String(idx + 1)
                        )}
                      </div>
                      <span className="text-[10px] font-medium text-gray-500 max-w-[72px] truncate text-center leading-tight">
                        {r.full_name?.split(' ')[0] || r.user_email.split('@')[0]}
                      </span>
                      <span className={`text-[9px] font-semibold uppercase tracking-wide ${
                        isSigned ? 'text-brand-600' : isDeclined ? 'text-red-500' : 'text-gray-400'
                      }`}>
                        {isSigned && r.signed_at ? relativeTime(r.signed_at) : r.status}
                      </span>
                    </div>
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        )}

        {/* ── Main grid ── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* Left: Recipients + Documents */}
          <div className="lg:col-span-2 space-y-5">

            {/* Recipients */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-5">
              <h2 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
                Recipients
                <span className="ml-auto text-xs font-normal text-gray-400">{envelope.recipients.length} total</span>
              </h2>
              <div className="space-y-3">
                {envelope.recipients.map((r, idx) => {
                  const borderAccent =
                    r.status === 'SIGNED'   ? 'border-l-[3px] border-l-brand-400' :
                    r.status === 'DECLINED' ? 'border-l-[3px] border-l-red-400'   :
                                              'border-l-[3px] border-l-gray-200';
                  return (
                  <div key={r.id} className={`rounded-xl border border-gray-100 p-4 hover:border-gray-200 transition-colors overflow-hidden ${borderAccent}`}>
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-brand-50 border border-brand-100 flex items-center justify-center text-sm font-bold text-brand-700 flex-shrink-0">
                        {r.full_name?.charAt(0).toUpperCase() || (idx + 1)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-gray-900 text-sm">{r.full_name}</p>
                        <p className="text-xs text-gray-500 truncate">{r.user_email}</p>
                      </div>
                      <StatusBadge status={r.status} />
                    </div>

                    <div className="grid grid-cols-3 gap-3 mt-3 pt-3 border-t border-gray-50">
                      <div>
                        <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-0.5">Auth Level</p>
                        <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold
                          ${r.auth_required === 'AES' ? 'bg-brand-50 text-brand-700' : 'bg-blue-50 text-blue-700'}`}>
                          {r.auth_required}
                        </span>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-0.5">Viewed</p>
                        <p className="text-xs text-gray-700">{r.viewed_at ? relativeTime(r.viewed_at) : <span className="text-gray-300">—</span>}</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-0.5">Signed</p>
                        <p className={`text-xs font-medium ${r.signed_at ? 'text-brand-600' : 'text-gray-300'}`}>
                          {r.signed_at ? relativeTime(r.signed_at) : '—'}
                        </p>
                      </div>
                    </div>

                    {r.last_reminded_at && (
                      <div className="mt-2 pt-2 border-t border-gray-50 flex items-center gap-1.5">
                        <svg className="w-3 h-3 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"/></svg>
                        <p className="text-[10px] text-gray-500">Last reminded {relativeTime(r.last_reminded_at)} · <span className="font-semibold">{r.reminder_count}</span> sent</p>
                      </div>
                    )}

                    {r.status === 'PENDING' && isSenderOrAdmin && (
                      <div className="mt-3 pt-3 border-t border-gray-50 flex items-center justify-between">
                        <p className="text-xs text-amber-600 font-medium flex items-center gap-1">
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                          Awaiting signature
                        </p>
                        <button
                          onClick={() => handleRemind(r.id)}
                          disabled={reminderSending === r.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-50 border border-brand-200 text-xs font-semibold text-brand-700 hover:bg-brand-100 hover:border-brand-300 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {reminderSending === r.id ? (
                            <>
                              <span className="w-3 h-3 border-2 border-brand-400 border-t-brand-600 rounded-full animate-spin"/>
                              Sending…
                            </>
                          ) : (
                            <>
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"/></svg>
                              Send Reminder
                            </>
                          )}
                        </button>
                      </div>
                    )}

                    {r.status === 'SIGNED' && (
                      <div className="mt-3">
                        <TrustIndicator
                          signerName={r.full_name}
                          signerEmail={r.user_email}
                          caName={intCA}
                          signedAt={r.signed_at!}
                          identityLevel={r.auth_required}
                        />
                      </div>
                    )}
                  </div>
                  );
                })}
              </div>
            </div>

            {/* Documents */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-5">
              <h2 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
                Documents
              </h2>
              <div className="space-y-2">
                {envelope.documents.map(doc => {
                  const isCert = doc.document_type === 'certificate';
                  return (
                    <div key={doc.id} className={`flex items-start gap-3 p-3 rounded-xl border transition-colors ${
                      isCert ? 'bg-brand-50/50 border-brand-100' : 'bg-gray-50 border-gray-100'
                    }`}>
                      <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${
                        isCert ? 'bg-brand-100' : 'bg-red-50'
                      }`}>
                        {isCert ? (
                          <svg className="w-4 h-4 text-brand-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z"/></svg>
                        ) : (
                          <svg className="w-4 h-4 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z"/></svg>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="font-medium text-gray-900 text-sm truncate">{doc.file_name}</p>
                          {isCert && <span className="badge badge-green text-[9px] px-1.5 py-0.5">CoC</span>}
                        </div>
                        <p className="text-[10px] font-mono text-gray-400 mt-0.5 truncate">SHA-256: {doc.sha256_hash?.slice(0, 20)}…</p>
                        {doc.page_count > 0 && (
                          <p className="text-xs text-gray-400 mt-0.5">{doc.page_count} page{doc.page_count !== 1 ? 's' : ''}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-1 flex-shrink-0">
                        <svg className="w-3.5 h-3.5 text-brand-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"/></svg>
                        <span className="text-[10px] text-brand-600 font-medium">Verified</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right: Audit Trail — AuditTimeline carries its own container + header */}
          <div>
            <AuditTimeline events={events} loading={false} />
          </div>
        </div>

      </div>
    </Layout>
  );
}


