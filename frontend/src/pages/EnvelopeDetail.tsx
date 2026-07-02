import React, { useEffect, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Document, Page, pdfjs } from 'react-pdf';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';
import { Layout } from '../components/Layout';
import { StatusBadge } from '../components/StatusBadge';
import { TrustIndicator } from '../components/TrustIndicator';
import { envelopeApi, folderApi, Folder, EnvelopeDetail as EnvDetail } from '../api/envelopes';
import { useSocket } from '../hooks/useSocket';
import { useAuth } from '../hooks/useAuth';
import toast from 'react-hot-toast';
import api from '../api/client';

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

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

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'numeric', day: 'numeric', year: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true,
  });
}

function copyToClipboard(text: string) {
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(() => toast.success('Copied!'));
  } else {
    const el = document.createElement('textarea');
    el.value = text;
    el.style.cssText = 'position:fixed;opacity:0;top:0;left:0;width:1px;height:1px';
    document.body.appendChild(el);
    el.focus(); el.select();
    try { document.execCommand('copy'); toast.success('Copied!'); }
    catch { toast.error('Copy failed'); }
    document.body.removeChild(el);
  }
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function sanitise(str: string) {
  return str.replace(/[^a-zA-Z0-9-_ ]/g, '').trim().replace(/\s+/g, '-').toLowerCase().slice(0, 60);
}

// ── Status banner ──────────────────────────────────────────────────────────────
const bannerConfig: Record<string, { bg: string; border: string; icon: string; text: string; sub: (e: EnvDetail) => string }> = {
  COMPLETED: {
    bg: 'bg-green-50', border: 'border-green-200', icon: 'text-green-600', text: 'text-green-800',
    sub: e => e.completed_at ? `Completed ${relativeTime(e.completed_at)}` : 'All parties have signed',
  },
  SENT: {
    bg: 'bg-blue-50', border: 'border-blue-200', icon: 'text-blue-600', text: 'text-blue-800',
    sub: e => `Sent ${relativeTime(e.created_at)} · waiting for ${e.recipients.filter(r => r.status === 'PENDING' && r.recipient_type !== 'CC').length} signature(s)`,
  },
  DELIVERED: {
    bg: 'bg-blue-50', border: 'border-blue-200', icon: 'text-blue-600', text: 'text-blue-800',
    sub: e => `Delivered · ${e.recipients.filter(r => r.status === 'PENDING' && r.recipient_type !== 'CC').length} signer(s) remaining`,
  },
  VOIDED:   { bg: 'bg-gray-50',  border: 'border-gray-200',  icon: 'text-gray-500',  text: 'text-gray-700',  sub: () => 'This envelope has been voided' },
  DECLINED: { bg: 'bg-red-50',   border: 'border-red-200',   icon: 'text-red-600',   text: 'text-red-800',   sub: () => 'A recipient declined to sign' },
  TAMPERED: { bg: 'bg-red-50',   border: 'border-red-300',   icon: 'text-red-700',   text: 'text-red-900',   sub: () => 'Document integrity check failed — envelope locked' },
  DRAFT:    { bg: 'bg-gray-50',  border: 'border-gray-200',  icon: 'text-gray-400',  text: 'text-gray-600',  sub: () => 'Draft — not yet sent to recipients' },
};

const bannerIcons: Record<string, string> = {
  COMPLETED: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z',
  SENT:      'M12 19l9 2-9-18-9 18 9-2zm0 0v-8',
  DELIVERED: 'M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z',
  VOIDED:    'M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636',
  DECLINED:  'M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z',
  TAMPERED:  'M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z',
  DRAFT:     'M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z',
};

// ── Event type → display ───────────────────────────────────────────────────────
function mapEvent(eventType: string, recipientEmail: string | null, metadata: any) {
  const email = recipientEmail || null;
  switch (eventType) {
    // ── Lifecycle ──
    case 'envelope_created':
      return { action: 'Created',   activity: `Envelope created${metadata?.subject ? ` — "${metadata.subject}"` : ''}`, status: 'Created' };
    case 'envelope_updated':
      return {
        action: 'Renamed',
        activity: metadata?.oldSubject && metadata?.newSubject && metadata.oldSubject !== metadata.newSubject
          ? `Subject changed from "${metadata.oldSubject}" to "${metadata.newSubject}"`
          : `Envelope details updated${email ? ` by ${email}` : ''}`,
        status: 'Updated',
      };
    case 'envelope_sent':
      return { action: 'Sent',      activity: email ? `Signing invitation sent to ${email}` : 'Envelope sent to recipients', status: 'Sent' };
    case 'envelope_completed':
      return { action: 'Completed', activity: 'All parties have signed — envelope completed', status: 'Completed' };
    case 'envelope_voided':
      return { action: 'Voided',    activity: metadata?.reason ? `Voided: ${metadata.reason}` : 'Envelope was voided', status: 'Voided' };
    case 'envelope_declined':
      return { action: 'Declined',  activity: email ? `${email} declined to sign` : 'A recipient declined', status: 'Declined' };
    case 'envelope_deleted':
      return { action: 'Deleted',   activity: email ? `Envelope deleted by ${email}` : 'Envelope deleted', status: 'Deleted' };

    // ── Recipients & fields ──
    case 'recipient_added':
      return {
        action: 'Recipients',
        activity: metadata?.emails?.length
          ? `${metadata.emails.length} recipient${metadata.emails.length !== 1 ? 's' : ''} set: ${metadata.emails.join(', ')}`
          : 'Recipients updated',
        status: 'Updated',
      };
    case 'fields_saved':
      return {
        action: 'Fields',
        activity: metadata?.fieldCount != null
          ? `${metadata.fieldCount} signature field${metadata.fieldCount !== 1 ? 's' : ''} placed on the document`
          : 'Signature fields updated',
        status: 'Updated',
      };

    // ── Signing ceremony ──
    case 'signing_link_opened':
      return { action: 'Opened',    activity: email ? `${email} opened the signing link` : 'Signing link was opened', status: 'Delivered' };
    case 'otp_verified':
      return { action: 'OTP',       activity: email ? `Identity OTP verified by ${email}` : 'OTP verification completed', status: 'Verified' };
    case 'pre_sign_hash':
      return { action: 'Integrity', activity: `Document hash captured before signing${email ? ` (${email})` : ''}`, status: 'Signing' };
    case 'signed':
      return { action: 'Signed',    activity: email ? `${email} signed the document` : 'Document was signed', status: 'Signed' };
    case 'identity_verified':
      return { action: 'Identity',  activity: email ? `Identity verified for ${email}` : 'Identity was verified', status: 'Verified' };
    case 'certificate_generated':
      return { action: 'Certificate Generated', activity: 'Certificate of completion generated', status: 'Completed' };

    // ── Reminders ──
    case 'envelope_reminder_sent':
      return { action: 'Reminder',  activity: email ? `Reminder sent to ${email}` : 'Reminder email sent', status: 'Reminder' };

    // ── Folder ──
    case 'folder_moved':
      return {
        action: 'Moved',
        activity: metadata?.fromFolder && metadata?.toFolder
          ? `Moved from "${metadata.fromFolder}" to "${metadata.toFolder}"`
          : 'Moved to a folder',
        status: 'Organised',
      };

    // ── Downloads ──
    case 'document_downloaded':
      return { action: 'Downloaded', activity: email ? `Document downloaded by ${email}` : 'Document downloaded', status: 'Accessed' };
    case 'certificate_downloaded':
      return { action: 'Downloaded', activity: email ? `Certificate downloaded by ${email}` : 'Certificate downloaded', status: 'Accessed' };

    default:
      return {
        action: eventType.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
        activity: metadata ? Object.entries(metadata).map(([k, v]) => `${k}: ${v}`).join(' · ') : eventType,
        status: '—',
      };
  }
}

// ── Download Modal (same pattern as Inbox) ─────────────────────────────────────
function CheckRow({ checked, indeterminate, label, sub, onChange, muted }: {
  checked: boolean; indeterminate?: boolean; label: string; sub?: string; onChange: () => void; muted?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = !!indeterminate; }, [indeterminate]);
  return (
    <label className="flex items-center gap-3 cursor-pointer">
      <input ref={ref} type="checkbox" checked={checked} onChange={onChange}
        className="w-4 h-4 rounded border-gray-300 cursor-pointer" style={{ accentColor: '#312e81' }} />
      <div className="flex-1">
        <p className={`text-sm font-medium ${muted ? 'text-gray-500' : 'text-gray-800'}`}>{label}</p>
        {sub && <p className="text-xs text-gray-400">{sub}</p>}
      </div>
    </label>
  );
}

function DownloadModal({ subject, envelopeId, onClose }: { subject: string; envelopeId: string; onClose: () => void }) {
  const [includeDoc,  setIncludeDoc]  = useState(true);
  const [includeCert, setIncludeCert] = useState(true);
  const [combine,     setCombine]     = useState(false);
  const [busy, setBusy] = useState(false);
  const overlayRef = useRef<HTMLDivElement>(null);
  const allChecked = includeDoc && includeCert;

  async function handleDownload() {
    if (!includeDoc && !includeCert) { toast.error('Select at least one file'); return; }
    setBusy(true);
    try {
      const fetches: Promise<void>[] = [];
      if (includeDoc)  fetches.push(api.get(`/envelopes/${envelopeId}/download`, { responseType: 'blob' }).then(r => triggerBlobDownload(r.data as Blob, `${sanitise(subject)}-signed.pdf`)));
      if (includeCert) fetches.push(api.get(`/envelopes/${envelopeId}/certificate`, { responseType: 'blob' }).then(r => triggerBlobDownload(r.data as Blob, `${sanitise(subject)}-certificate.pdf`)));
      await Promise.all(fetches);
      onClose();
    } catch { toast.error('Download failed. Please try again.'); }
    finally { setBusy(false); }
  }

  return (
    <div ref={overlayRef} className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: 'rgba(0,0,0,0.35)', backdropFilter: 'blur(2px)' }}
      onClick={e => { if (e.target === overlayRef.current) onClose(); }}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h2 className="text-base font-semibold text-gray-900">Download files</h2>
          <button onClick={onClose} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-400 transition-colors">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </div>
        <div className="px-6 py-5 space-y-3">
          <p className="text-xs text-gray-500 mb-4">Select which files you want to download:</p>
          <CheckRow checked={allChecked} indeterminate={includeDoc !== includeCert} label="All" sub="2 files"
            onChange={() => { const n = !allChecked; setIncludeDoc(n); setIncludeCert(n); }} />
          <div className="border-t border-gray-100" />
          <CheckRow checked={includeDoc}  label="Document"                  sub="1 PDF" onChange={() => setIncludeDoc(v => !v)} />
          <CheckRow checked={includeCert} label="Certificate of Completion" sub="1 PDF" onChange={() => setIncludeCert(v => !v)} />
          <div className="border-t border-gray-100" />
          <CheckRow checked={combine} label="Combine all PDFs into a single file" onChange={() => setCombine(v => !v)} muted />
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-100">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-gray-600 hover:text-gray-800 rounded-lg hover:bg-gray-50 transition-colors">Cancel</button>
          <button onClick={handleDownload} disabled={busy || (!includeDoc && !includeCert)}
            className="px-5 py-2 rounded-lg text-sm font-semibold text-white flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            style={{ background: '#312e81' }}>
            {busy ? <><svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"/></svg>Downloading…</> : 'Download'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── History Modal ──────────────────────────────────────────────────────────────
function HistoryModal({ envelope, events, onClose, onDownloadCert }: {
  envelope: EnvDetail; events: any[]; onClose: () => void; onDownloadCert: () => void;
}) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const signers = envelope.recipients.filter(r => r.recipient_type !== 'CC');
  const originalDoc = envelope.documents.find(d => d.document_type !== 'certificate');

  return (
    <div ref={overlayRef} className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(3px)' }}
      onClick={e => { if (e.target === overlayRef.current) onClose(); }}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl mx-auto flex flex-col overflow-hidden" style={{ maxHeight: '90vh' }}>

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 flex-shrink-0">
          <h2 className="text-lg font-semibold text-gray-900">Envelope History</h2>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-400 transition-colors">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">

          {/* Metadata grid */}
          <div className="grid grid-cols-2 gap-x-8 gap-y-4 pb-5 border-b border-gray-100 mb-6">
            {[
              { label: 'Subject',             value: envelope.subject },
              { label: 'Enclosed Documents',  value: originalDoc?.file_name || '—' },
              { label: 'Envelope ID',         value: envelope.id },
              { label: 'Envelope Recipients', value: signers.map(r => r.full_name || r.user_email).join(', ') || '—' },
              { label: 'Date Sent',           value: envelope.created_at ? fmtDate(envelope.created_at) : '—' },
              { label: 'Status',              value: envelope.status },
              { label: 'Date Created',        value: envelope.created_at ? fmtDate(envelope.created_at) : '—' },
              { label: 'Status Date',         value: envelope.completed_at ? fmtDate(envelope.completed_at) : envelope.created_at ? fmtDate(envelope.created_at) : '—' },
            ].map(item => (
              <div key={item.label}>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-0.5">{item.label}</p>
                <p className="text-sm text-gray-800 break-all">{item.value}</p>
              </div>
            ))}
          </div>

          {/* Activities */}
          <h3 className="text-sm font-semibold text-gray-700 mb-3">Activities</h3>
          <div className="border border-gray-100 rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-100">
                  {['Time', 'User', 'Action', 'Activity', 'Status'].map(col => (
                    <th key={col} className="px-4 py-2.5 text-left text-xs font-semibold text-gray-400 uppercase tracking-wide whitespace-nowrap">{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {events.length === 0 ? (
                  <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-gray-400">No activity recorded yet</td></tr>
                ) : (
                  events.map((ev, i) => {
                    const { action, activity, status } = mapEvent(ev.event_type, ev.recipient_email, ev.metadata);
                    return (
                      <tr key={ev.id || i} className="border-b border-gray-50 last:border-0 hover:bg-gray-50/50 transition-colors">
                        <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap align-top">
                          <p>{new Date(ev.created_at).toLocaleDateString('en-US')}</p>
                          <p className="text-gray-400">{new Date(ev.created_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })}</p>
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-700 align-top max-w-[180px]">
                          <p className="font-medium truncate">{ev.recipient_email || envelope.sender?.full_name || 'System'}</p>
                          {ev.ip_address && (
                            <p className="text-gray-400 truncate font-mono text-[10px] mt-0.5">
                              {ev.ip_address.startsWith('::ffff:') ? ev.ip_address.slice(7) : ev.ip_address}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-gray-800 align-top whitespace-nowrap">{action}</td>
                        <td className="px-4 py-3 text-xs text-gray-600 align-top">{activity}</td>
                        <td className="px-4 py-3 text-xs align-top">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap ${
                            status === 'Completed'  ? 'bg-green-100 text-green-700' :
                            status === 'Signed'     ? 'bg-emerald-100 text-emerald-700' :
                            status === 'Sent'       ? 'bg-blue-100 text-blue-700' :
                            status === 'Delivered'  ? 'bg-indigo-100 text-indigo-700' :
                            status === 'Signing'    ? 'bg-violet-100 text-violet-700' :
                            status === 'Verified'   ? 'bg-teal-100 text-teal-700' :
                            status === 'Created'    ? 'bg-gray-100 text-gray-600' :
                            status === 'Updated'    ? 'bg-slate-100 text-slate-600' :
                            status === 'Voided'     ? 'bg-red-100 text-red-700' :
                            status === 'Declined'   ? 'bg-orange-100 text-orange-700' :
                            status === 'Accessed'   ? 'bg-sky-100 text-sky-700' :
                            status === 'Reminder'   ? 'bg-amber-100 text-amber-700' :
                            'bg-gray-100 text-gray-500'
                          }`}>{status}</span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-100 flex-shrink-0">
          <button onClick={() => window.print()} className="px-4 py-2 text-sm font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors">Print</button>
          {envelope.status === 'COMPLETED' && (
            <button onClick={onDownloadCert}
              className="px-4 py-2 text-sm font-semibold text-white rounded-lg transition-colors"
              style={{ background: '#312e81' }}>
              Download Certificate
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Move to Folder Modal ───────────────────────────────────────────────────────
const COLOR_OPTIONS = [
  { key: 'purple', bg: 'bg-purple-400', ring: 'ring-purple-400' },
  { key: 'blue',   bg: 'bg-blue-400',   ring: 'ring-blue-400'   },
  { key: 'green',  bg: 'bg-green-400',  ring: 'ring-green-400'  },
  { key: 'red',    bg: 'bg-red-400',    ring: 'ring-red-400'    },
  { key: 'orange', bg: 'bg-orange-400', ring: 'ring-orange-400' },
  { key: 'yellow', bg: 'bg-yellow-400', ring: 'ring-yellow-400' },
];

function MoveFolderModal({ envelopeId, currentFolderId, onClose, onMoved }: {
  envelopeId: string; currentFolderId?: string | null; onClose: () => void; onMoved: () => void;
}) {
  const [folders,      setFolders]      = useState<Folder[]>([]);
  const [loading,      setLoading]      = useState(true);
  const [selected,     setSelected]     = useState<string | null>(currentFolderId ?? null);
  const [saving,       setSaving]       = useState(false);
  const [creating,     setCreating]     = useState(false);
  const [newName,      setNewName]      = useState('');
  const [newColor,     setNewColor]     = useState('purple');
  const [createBusy,   setCreateBusy]   = useState(false);
  const overlayRef  = useRef<HTMLDivElement>(null);
  const newNameRef  = useRef<HTMLInputElement>(null);

  useEffect(() => {
    folderApi.list().then(r => { setFolders(r.data); setLoading(false); }).catch(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (creating) setTimeout(() => newNameRef.current?.focus(), 50);
  }, [creating]);

  async function handleMove() {
    setSaving(true);
    try {
      await folderApi.moveEnvelope(envelopeId, selected);
      toast.success(selected ? 'Moved to folder' : 'Removed from folder');
      onMoved(); onClose();
    } catch (err: any) { toast.error(err.response?.data?.error || 'Failed to move'); }
    finally { setSaving(false); }
  }

  async function handleCreateFolder(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreateBusy(true);
    try {
      const res = await folderApi.create(newName.trim(), newColor);
      const folder = res.data;
      setFolders(prev => [...prev, folder]);
      setSelected(folder.id);
      setCreating(false);
      setNewName('');
      setNewColor('purple');
      toast.success(`Folder "${folder.name}" created`);
    } catch (err: any) { toast.error(err.response?.data?.error || 'Failed to create folder'); }
    finally { setCreateBusy(false); }
  }

  const folderColorBg = (color: string) =>
    COLOR_OPTIONS.find(c => c.key === color)?.bg || 'bg-gray-400';

  return (
    <div ref={overlayRef} className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: 'rgba(0,0,0,0.35)', backdropFilter: 'blur(2px)' }}
      onClick={e => { if (e.target === overlayRef.current) onClose(); }}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 overflow-hidden">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h2 className="text-base font-semibold text-gray-900">Move to Folder</h2>
          <button onClick={onClose} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-400 transition-colors">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </div>

        {/* Folder list */}
        <div className="px-3 py-3 space-y-0.5" style={{ maxHeight: 260, overflowY: 'auto' }}>
          {loading ? (
            <div className="flex justify-center py-8"><span className="w-5 h-5 border-2 border-gray-200 border-t-gray-500 rounded-full animate-spin" /></div>
          ) : (
            <>
              {/* No folder */}
              <button onClick={() => setSelected(null)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors text-left ${selected === null ? 'bg-slate-100 text-slate-800 font-medium' : 'hover:bg-gray-50 text-gray-600'}`}>
                <span className="w-4 h-4 rounded border border-gray-300 flex items-center justify-center flex-shrink-0 bg-gray-50">
                  <svg className="w-2.5 h-2.5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636"/></svg>
                </span>
                <span className="flex-1">No folder</span>
                {selected === null && currentFolderId === null && (
                  <span className="text-[10px] font-semibold text-slate-500 bg-slate-200 px-1.5 py-0.5 rounded-full">Current</span>
                )}
                {selected === null && currentFolderId !== null && (
                  <svg className="w-4 h-4 text-slate-500 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
                )}
              </button>

              {/* Existing folders */}
              {folders.map(f => (
                <button key={f.id} onClick={() => setSelected(f.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors text-left ${selected === f.id ? 'bg-slate-100 text-slate-800 font-medium' : 'hover:bg-gray-50 text-gray-700'}`}>
                  <span className={`w-4 h-4 rounded flex-shrink-0 ${folderColorBg(f.color)}`} />
                  <span className="flex-1 truncate">{f.name}</span>
                  {f.id === currentFolderId && selected !== f.id && (
                    <span className="text-[10px] font-semibold text-slate-500 bg-slate-200 px-1.5 py-0.5 rounded-full">Current</span>
                  )}
                  {selected === f.id && (
                    <svg className="w-4 h-4 text-slate-600 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
                  )}
                </button>
              ))}

              {/* Create new folder — inline form */}
              {creating ? (
                <form onSubmit={handleCreateFolder} className="mt-2 px-3 py-3 rounded-xl border border-gray-200 bg-gray-50 space-y-3">
                  <p className="text-xs font-semibold text-gray-600">New folder</p>
                  <input
                    ref={newNameRef}
                    type="text"
                    value={newName}
                    onChange={e => setNewName(e.target.value)}
                    placeholder="Folder name"
                    className="input text-sm py-2"
                    maxLength={50}
                  />
                  {/* Color picker */}
                  <div className="flex items-center gap-2">
                    <p className="text-xs text-gray-400 mr-1">Color:</p>
                    {COLOR_OPTIONS.map(c => (
                      <button key={c.key} type="button" onClick={() => setNewColor(c.key)}
                        className={`w-5 h-5 rounded-full ${c.bg} transition-all ${newColor === c.key ? `ring-2 ring-offset-1 ${c.ring}` : 'opacity-60 hover:opacity-100'}`}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => { setCreating(false); setNewName(''); }}
                      className="flex-1 py-1.5 text-xs font-medium text-gray-500 hover:text-gray-700 rounded-lg border border-gray-200 hover:bg-white transition-colors">
                      Cancel
                    </button>
                    <button type="submit" disabled={!newName.trim() || createBusy}
                      className="flex-1 py-1.5 text-xs font-semibold text-white rounded-lg bg-slate-700 hover:bg-slate-800 disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5">
                      {createBusy ? <><span className="w-3 h-3 border-2 border-white/40 border-t-white rounded-full animate-spin" />Creating…</> : 'Create'}
                    </button>
                  </div>
                </form>
              ) : (
                <button onClick={() => setCreating(true)}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm text-gray-500 hover:bg-gray-50 hover:text-gray-700 transition-colors text-left mt-1">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4"/></svg>
                  New folder
                </button>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-5 py-4 border-t border-gray-100">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-gray-600 hover:text-gray-800 rounded-lg hover:bg-gray-50 transition-colors">Cancel</button>
          <button onClick={handleMove} disabled={saving || loading || creating}
            className="px-5 py-2 rounded-lg text-sm font-semibold text-white bg-slate-700 hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-2">
            {saving ? <><span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />Moving…</> : 'Move'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Three-dot menu ─────────────────────────────────────────────────────────────
function KebabMenu({ onHistory, onVoid, canVoid, onMove, onDelete }: {
  onHistory: () => void; onVoid: () => void; canVoid: boolean; onMove: () => void; onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handler(e: MouseEvent) { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(v => !v)}
        aria-label="More actions"
        aria-haspopup="true"
        aria-expanded={open}
        className="w-9 h-9 flex items-center justify-center rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-500 transition-colors">
        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
          <circle cx="12" cy="5" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="19" r="1.5"/>
        </svg>
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-1 w-48 bg-white border border-gray-100 rounded-xl shadow-lg z-30 py-1 overflow-hidden">
          <button onClick={() => { setOpen(false); onHistory(); }}
            className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 transition-colors text-left">
            <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/>
            </svg>
            History
          </button>

          <button onClick={() => { setOpen(false); onMove(); }}
            className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 transition-colors text-left">
            <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z"/>
            </svg>
            Move to Folder
          </button>

          <div className="my-1 border-t border-gray-100" />

          {canVoid && (
            <button onClick={() => { setOpen(false); onVoid(); }}
              className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 transition-colors text-left">
              <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636"/>
              </svg>
              Void
            </button>
          )}

          <button onClick={() => { setOpen(false); onDelete(); }}
            className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 transition-colors text-left">
            <svg className="w-4 h-4 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/>
            </svg>
            Delete
          </button>
        </div>
      )}
    </div>
  );
}

// ── Recipient card ─────────────────────────────────────────────────────────────
function RecipientCard({ r, idx, isSenderOrAdmin, reminderSending, onRemind }: {
  r: any; idx: number; isSenderOrAdmin: boolean; reminderSending: string | null; onRemind: (id: string) => void;
}) {
  const intCA = 'DocuSign Internal CA';
  const borderColor = r.status === 'SIGNED' ? 'border-l-green-400' : r.status === 'DECLINED' ? 'border-l-red-400' : 'border-l-gray-200';

  return (
    <div className={`rounded-xl border border-gray-100 p-4 border-l-[3px] ${borderColor} hover:border-gray-200 transition-colors`}>
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-full bg-gray-100 border border-gray-200 flex items-center justify-center text-sm font-bold text-gray-600 flex-shrink-0">
          {r.full_name?.charAt(0).toUpperCase() || (idx + 1)}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className="font-medium text-gray-900 text-sm">{r.full_name}</p>
            {r.recipient_type === 'CC' && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">CC</span>
            )}
          </div>
          <p className="text-xs text-gray-500 truncate">{r.user_email}</p>
        </div>
        {r.recipient_type !== 'CC' && <StatusBadge status={r.status} />}
      </div>

      {r.recipient_type !== 'CC' && (
        <div className="grid grid-cols-3 gap-3 mt-3 pt-3 border-t border-gray-50">
          <div>
            <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-0.5">Auth Level</p>
            <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold ${r.auth_required === 'AES' ? 'bg-brand-50 text-brand-700' : 'bg-blue-50 text-blue-700'}`}>
              {r.auth_required}
            </span>
          </div>
          <div>
            <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-0.5">Viewed</p>
            <p className="text-xs text-gray-700">{r.viewed_at ? relativeTime(r.viewed_at) : <span className="text-gray-300">—</span>}</p>
          </div>
          <div>
            <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-0.5">Signed</p>
            <p className={`text-xs font-medium ${r.signed_at ? 'text-gray-800' : 'text-gray-300'}`}>{r.signed_at ? relativeTime(r.signed_at) : '—'}</p>
          </div>
        </div>
      )}

      {r.recipient_type === 'CC' && (
        <div className="mt-3 pt-3 border-t border-gray-50">
          <p className="text-[11px] text-amber-600">Will receive a copy of the completed document by email.</p>
        </div>
      )}

      {r.last_reminded_at && (
        <div className="mt-2 pt-2 border-t border-gray-50 flex items-center gap-1.5">
          <svg className="w-3 h-3 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"/></svg>
          <p className="text-[10px] text-gray-500">Last reminded {relativeTime(r.last_reminded_at)} · <span className="font-semibold">{r.reminder_count}</span> sent</p>
        </div>
      )}

      {r.status === 'PENDING' && r.recipient_type !== 'CC' && isSenderOrAdmin && (
        <div className="mt-3 pt-3 border-t border-gray-50 flex items-center justify-between">
          <p className="text-xs text-amber-600 font-medium flex items-center gap-1">
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
            Awaiting signature
          </p>
          <button onClick={() => onRemind(r.id)} disabled={reminderSending === r.id}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-50 border border-brand-200 text-xs font-semibold text-brand-700 hover:bg-brand-100 transition-all disabled:opacity-50 disabled:cursor-not-allowed">
            {reminderSending === r.id
              ? <><span className="w-3 h-3 border-2 border-brand-400 border-t-brand-600 rounded-full animate-spin"/>Sending…</>
              : <><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"/></svg>Send Reminder</>
            }
          </button>
        </div>
      )}

      {r.status === 'SIGNED' && r.recipient_type !== 'CC' && (
        <div className="mt-3">
          <TrustIndicator signerName={r.full_name} signerEmail={r.user_email} caName={intCA} signedAt={r.signed_at!} identityLevel={r.auth_required} />
        </div>
      )}
    </div>
  );
}

// ── Main ───────────────────────────────────────────────────────────────────────
export function EnvelopeDetail() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { joinEnvelope, on } = useSocket();

  const [envelope,        setEnvelope]        = useState<EnvDetail | null>(null);
  const [events,          setEvents]          = useState<any[]>([]);
  const [loading,         setLoading]         = useState(true);
  const [activeTab,       setActiveTab]       = useState<'recipients' | 'details'>('recipients');
  const [showHistory,     setShowHistory]     = useState(false);
  const [showDownload,    setShowDownload]    = useState(false);
  const [showVoid,        setShowVoid]        = useState(false);
  const [showMove,        setShowMove]        = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting,        setDeleting]        = useState(false);
  const [voidReason,      setVoidReason]      = useState('');
  const [reminderSending, setReminderSending] = useState<string | null>(null);
  const [sending,         setSending]         = useState(false);
  const [pdfBlobUrl,      setPdfBlobUrl]      = useState<string | null>(null);
  const pdfBlobUrlRef = useRef<string | null>(null);

  const fetchData = async () => {
    if (!id) return;
    try {
      const [envRes, histRes] = await Promise.all([envelopeApi.get(id), envelopeApi.history(id)]);
      setEnvelope(envRes.data);
      setEvents(histRes.data);

      // Load PDF preview blob (revoke previous URL to avoid memory leak)
      try {
        const pdfRes = await api.get(`/envelopes/${id}/download`, { responseType: 'blob' });
        const blobUrl = URL.createObjectURL(new Blob([pdfRes.data], { type: 'application/pdf' }));
        if (pdfBlobUrlRef.current) URL.revokeObjectURL(pdfBlobUrlRef.current);
        pdfBlobUrlRef.current = blobUrl;
        setPdfBlobUrl(blobUrl);
      } catch {
        // PDF not available yet (e.g. DRAFT) — silently ignore
      }
    } catch { toast.error('Failed to load envelope'); }
    finally { setLoading(false); }
  };

  // Revoke blob URL on unmount
  useEffect(() => () => { if (pdfBlobUrlRef.current) URL.revokeObjectURL(pdfBlobUrlRef.current); }, []);

  useEffect(() => { fetchData(); }, [id]);

  useEffect(() => {
    if (!id) return;
    joinEnvelope(id);
    const off1 = on('envelope:recipient_signed', () => { fetchData(); toast('A recipient has signed!'); });
    const off2 = on('envelope:completed',        () => { fetchData(); toast.success('Envelope completed!'); });
    return () => { off1(); off2(); };
  }, [id]);

  const handleVoid = async () => {
    if (!id || !voidReason) return;
    try {
      await envelopeApi.void(id, voidReason);
      toast.success('Envelope voided'); fetchData(); setShowVoid(false);
    } catch (err: any) { toast.error(err.response?.data?.error || 'Failed to void'); }
  };

  const handleRemind = async (recipientId: string) => {
    if (!id) return;
    setReminderSending(recipientId);
    try { await envelopeApi.remind(id, recipientId); toast.success('Reminder sent'); fetchData(); }
    catch (err: any) { toast.error(err.response?.data?.error || 'Failed to send reminder'); }
    finally { setReminderSending(null); }
  };

  const handleSend = async () => {
    if (!id) return;
    setSending(true);
    try { await envelopeApi.send(id); toast.success('Signing invitations sent!'); fetchData(); }
    catch (err: any) { toast.error(err.response?.data?.error || 'Failed to send'); }
    finally { setSending(false); }
  };

  const handleDelete = async () => {
    if (!id) return;
    setDeleting(true);
    try {
      await envelopeApi.delete(id);
      toast.success('Envelope deleted');
      window.history.back();
    } catch (err: any) { toast.error(err.response?.data?.error || 'Failed to delete'); }
    finally { setDeleting(false); setShowDeleteConfirm(false); }
  };

  const downloadCert = async () => {
    if (!id || !envelope) return;
    try {
      const res = await api.get(`/envelopes/${id}/certificate`, { responseType: 'blob' });
      triggerBlobDownload(res.data as Blob, `${sanitise(envelope.subject)}-certificate.pdf`);
    } catch { toast.error('Certificate not available yet'); }
  };

  // ── Loading skeleton ─────────────────────────────────────────────────────────
  if (loading) {
    return (
      <Layout>
        <div className="space-y-5 fade-in-up">
          <div className="skeleton h-4 w-24 rounded" />
          <div className="skeleton h-8 w-72 rounded" />
          <div className="skeleton h-12 rounded-2xl" />
          <div className="grid grid-cols-3 gap-6">
            <div className="col-span-2 space-y-4">
              <div className="skeleton h-10 rounded-xl w-64" />
              <div className="skeleton h-48 rounded-2xl" />
            </div>
            <div className="skeleton h-48 rounded-2xl" />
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
          <Link to="/documents" className="btn-secondary mt-4 inline-flex">← Back to Documents</Link>
        </div>
      </Layout>
    );
  }

  const isCompleted     = envelope.status === 'COMPLETED';
  const isDraft         = envelope.status === 'DRAFT';
  const canVoid         = ['DRAFT', 'SENT', 'DELIVERED'].includes(envelope.status);
  const isSenderOrAdmin = user?.id === envelope.sender_id || user?.role === 'admin';
  const hasRecipients   = envelope.recipients.length > 0;
  const signers         = envelope.recipients.filter(r => r.recipient_type !== 'CC');
  const originalDoc     = envelope.documents.find(d => d.document_type !== 'certificate');
  const banner          = bannerConfig[envelope.status];

  return (
    <Layout>
      {showDownload && (
        <DownloadModal subject={envelope.subject} envelopeId={envelope.id} onClose={() => setShowDownload(false)} />
      )}
      {showHistory && (
        <HistoryModal envelope={envelope} events={events} onClose={() => setShowHistory(false)} onDownloadCert={() => { setShowHistory(false); downloadCert(); }} />
      )}
      {showMove && (
        <MoveFolderModal
          envelopeId={envelope.id}
          currentFolderId={envelope.folder_id}
          onClose={() => setShowMove(false)}
          onMoved={fetchData}
        />
      )}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.35)', backdropFilter: 'blur(2px)' }}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-red-50 flex items-center justify-center flex-shrink-0">
                <svg className="w-5 h-5 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
              </div>
              <div>
                <p className="font-semibold text-gray-900">Delete Envelope</p>
                <p className="text-sm text-gray-500 mt-0.5">This action cannot be undone.</p>
              </div>
            </div>
            <p className="text-sm text-gray-600 mb-5">Are you sure you want to permanently delete <span className="font-semibold">"{envelope.subject}"</span>?</p>
            <div className="flex items-center justify-end gap-3">
              <button onClick={() => setShowDeleteConfirm(false)} className="px-4 py-2 text-sm font-medium text-gray-600 hover:text-gray-800 rounded-lg hover:bg-gray-50 transition-colors">Cancel</button>
              <button onClick={handleDelete} disabled={deleting}
                className="px-5 py-2 rounded-lg text-sm font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 transition-colors flex items-center gap-2">
                {deleting ? <><span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />Deleting…</> : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="space-y-5 fade-in-up">

        {/* ── Back link ── */}
        <Link to="/documents" className="inline-flex items-center gap-1.5 text-sm text-gray-400 hover:text-gray-700 transition-colors">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7"/></svg>
          Documents
        </Link>

        {/* ── Header ── */}
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-gray-900 tracking-tight truncate">{envelope.subject}</h1>
            <div className="flex items-center gap-2.5 mt-2 flex-wrap">
              <StatusBadge status={envelope.status} />
              <span className="text-xs text-gray-400">ID:</span>
              <button onClick={() => copyToClipboard(envelope.id)}
                className="inline-flex items-center gap-1 text-xs font-mono text-gray-500 hover:text-gray-800 transition-colors group">
                {envelope.id.slice(0, 8)}…
                <svg className="w-3 h-3 text-gray-300 group-hover:text-gray-500 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"/>
                </svg>
              </button>
              <span className="text-xs text-gray-300">·</span>
              <span className="text-xs text-gray-400">Created {new Date(envelope.created_at).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', year: 'numeric' })}</span>
              {envelope.completed_at && (
                <>
                  <span className="text-xs text-gray-300">·</span>
                  <span className="text-xs text-green-600 font-medium">Completed {new Date(envelope.completed_at).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', year: 'numeric' })}</span>
                </>
              )}
              {envelope.expires_at && !envelope.completed_at && (
                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${new Date() > new Date(envelope.expires_at) ? 'text-red-700 bg-red-50 border-red-200' : 'text-amber-700 bg-amber-50 border-amber-200'}`}>
                  {new Date() > new Date(envelope.expires_at) ? 'Expired' : `Expires ${new Date(envelope.expires_at).toLocaleDateString('en-IN')}`}
                </span>
              )}
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2 flex-shrink-0">
            {isDraft && isSenderOrAdmin && hasRecipients && (
              <button onClick={handleSend} disabled={sending} className="btn-primary text-sm flex items-center gap-1.5">
                {sending
                  ? <><span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin"/>Sending…</>
                  : <><svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"/></svg>Send Envelope</>
                }
              </button>
            )}
            {isCompleted && (
              <button onClick={() => setShowDownload(true)}
                className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold border border-gray-200 rounded-lg hover:bg-gray-50 text-gray-700 transition-colors">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
                Download
              </button>
            )}
            <KebabMenu
              onHistory={() => setShowHistory(true)}
              onMove={() => setShowMove(true)}
              onVoid={() => setShowVoid(true)}
              onDelete={() => setShowDeleteConfirm(true)}
              canVoid={canVoid && !!isSenderOrAdmin}
            />
          </div>
        </div>

        {/* ── Status banner ── */}
        {banner && (
          <div className={`${banner.bg} border ${banner.border} rounded-2xl px-5 py-3.5 flex items-center gap-3`}>
            <svg className={`w-5 h-5 flex-shrink-0 ${banner.icon}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d={bannerIcons[envelope.status]} />
            </svg>
            <p className={`text-sm font-semibold ${banner.text}`}>{banner.sub(envelope)}</p>
          </div>
        )}

        {/* ── Draft prompt ── */}
        {isDraft && isSenderOrAdmin && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl px-5 py-4 flex items-start gap-3">
            <svg className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
            <div>
              <p className="text-sm font-semibold text-amber-800">Ready to send?</p>
              <p className="text-sm text-amber-700 mt-0.5">
                {hasRecipients
                  ? `Click Send Envelope to deliver signing invitations to all ${envelope.recipients.length} recipient${envelope.recipients.length !== 1 ? 's' : ''}.`
                  : 'No recipients have been added yet. Add recipients before sending.'}
              </p>
            </div>
          </div>
        )}

        {/* ── Void form ── */}
        {showVoid && (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-5">
            <h3 className="font-semibold text-red-800 mb-1">Void / Delete Envelope</h3>
            <p className="text-sm text-red-600 mb-3">Provide a reason for voiding this envelope.</p>
            <input className="input mb-3" type="text" placeholder="Reason for voiding…" value={voidReason} onChange={e => setVoidReason(e.target.value)} />
            <div className="flex gap-2">
              <button className="btn-secondary" onClick={() => { setShowVoid(false); setVoidReason(''); }}>Cancel</button>
              <button className="btn-danger" onClick={handleVoid} disabled={!voidReason}>Confirm Void</button>
            </div>
          </div>
        )}

        {/* ── Main grid: left tabs + right docs panel ── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">

          {/* Left: Tabs */}
          <div className="lg:col-span-2">
            {/* Tab bar */}
            <div className="flex items-center gap-0 border-b border-gray-100 mb-5">
              {(['recipients', 'details'] as const).map(tab => (
                <button key={tab} onClick={() => setActiveTab(tab)}
                  className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-all capitalize ${
                    activeTab === tab
                      ? 'border-brand-600 text-brand-700'
                      : 'border-transparent text-gray-500 hover:text-gray-700'
                  }`}>
                  {tab === 'recipients'
                    ? `Recipients (${signers.length})`
                    : 'Details'}
                </button>
              ))}
            </div>

            {/* Recipients tab */}
            {activeTab === 'recipients' && (
              <div className="space-y-3">
                {envelope.recipients.length === 0 ? (
                  <div className="text-center py-12 text-gray-400 text-sm">No recipients added yet</div>
                ) : envelope.recipients.map((r, idx) => (
                  <RecipientCard key={r.id} r={r} idx={idx} isSenderOrAdmin={!!isSenderOrAdmin}
                    reminderSending={reminderSending} onRemind={handleRemind} />
                ))}
              </div>
            )}

            {/* Details tab */}
            {activeTab === 'details' && (
              <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-5">
                  <div>
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Envelope Name</p>
                    <p className="text-sm text-gray-800">{envelope.subject}</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Envelope ID</p>
                    <button onClick={() => copyToClipboard(envelope.id)}
                      className="inline-flex items-center gap-1.5 text-sm font-mono text-gray-700 hover:text-gray-900 group transition-colors">
                      {envelope.id}
                      <svg className="w-3.5 h-3.5 text-gray-300 group-hover:text-gray-500 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"/>
                      </svg>
                    </button>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">From</p>
                    <p className="text-sm text-gray-800 font-medium">{envelope.sender?.full_name}</p>
                    <p className="text-xs text-gray-500">{envelope.sender?.email}</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Status</p>
                    <StatusBadge status={envelope.status} />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Date Sent</p>
                    <p className="text-sm text-gray-800">{fmtDate(envelope.created_at)}</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Last Changed</p>
                    <p className="text-sm text-gray-800">{envelope.updated_at ? fmtDate(envelope.updated_at) : fmtDate(envelope.created_at)}</p>
                  </div>
                  {envelope.completed_at && (
                    <div>
                      <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Completed</p>
                      <p className="text-sm text-green-600 font-medium">{fmtDate(envelope.completed_at)}</p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right: Documents panel */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
            <h2 className="text-sm font-semibold text-gray-700 mb-4">Documents</h2>
            <div className="space-y-4">
              {envelope.documents.filter(d => d.document_type !== 'certificate').map(doc => (
                <div key={doc.id} className="flex flex-col gap-2">
                  {/* PDF preview — click to open */}
                  <div
                    className={`w-full rounded-xl border border-gray-100 bg-gray-50 overflow-hidden flex items-start justify-center transition-all ${pdfBlobUrl ? 'cursor-pointer hover:shadow-md hover:border-gray-300' : ''}`}
                    style={{ maxHeight: 180 }}
                    onClick={() => pdfBlobUrl && window.open(pdfBlobUrl, '_blank')}
                    title={pdfBlobUrl ? 'Click to open document' : undefined}
                  >
                    {pdfBlobUrl ? (
                      <Document
                        file={pdfBlobUrl}
                        loading={
                          <div className="flex items-center justify-center w-full" style={{ height: 130 }}>
                            <span className="w-5 h-5 border-2 border-gray-200 border-t-gray-500 rounded-full animate-spin" />
                          </div>
                        }
                        error={
                          <div className="flex flex-col items-center justify-center gap-2 w-full py-8 text-gray-300">
                            <svg className="w-9 h-9" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.2}><path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z"/></svg>
                            <span className="text-xs text-red-400 font-semibold uppercase tracking-widest">PDF</span>
                          </div>
                        }
                      >
                        <Page pageNumber={1} width={170} renderTextLayer={false} renderAnnotationLayer={false} />
                      </Document>
                    ) : (
                      <div className="flex items-center justify-center w-full" style={{ height: 130 }}>
                        <span className="w-5 h-5 border-2 border-gray-200 border-t-gray-500 rounded-full animate-spin" />
                      </div>
                    )}
                  </div>
                  <p className="text-sm font-medium text-gray-800 truncate">{doc.file_name}</p>
                  {doc.page_count > 0 && <p className="text-xs text-gray-400">{doc.page_count} page{doc.page_count !== 1 ? 's' : ''}</p>}
                </div>
              ))}

              {/* Certificate of completion */}
              {envelope.documents.filter(d => d.document_type === 'certificate').map(doc => (
                <div key={doc.id} className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center flex-shrink-0">
                    <svg className="w-4 h-4 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z"/>
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-700">Certificate of Completion</p>
                    <p className="text-[10px] text-slate-400">1 PDF</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
