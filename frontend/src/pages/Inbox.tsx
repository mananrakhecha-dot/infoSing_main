import React, { useEffect, useState, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Layout } from '../components/Layout';
import { inboxApi, InboxEnvelope, envelopeApi } from '../api/envelopes';

const PAGE_SIZE = 8;
type MyStatusFilter = 'all' | 'PENDING' | 'SIGNED' | 'DECLINED';

function formatDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

// ── Download modal ─────────────────────────────────────────────────────────────
interface DownloadTarget {
  envelopeId: string;
  subject: string;
}

function DownloadModal({ target, onClose }: { target: DownloadTarget; onClose: () => void }) {
  const [includeDoc, setIncludeDoc] = useState(true);
  const [includeCert, setIncludeCert] = useState(true);
  const [combine, setCombine] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const overlayRef = useRef<HTMLDivElement>(null);

  const allChecked = includeDoc && includeCert;
  const selectedCount = (includeDoc ? 1 : 0) + (includeCert ? 1 : 0);

  // Reset combine if the user deselects a file — combining 1 PDF makes no sense
  useEffect(() => {
    if (!includeDoc || !includeCert) setCombine(false);
  }, [includeDoc, includeCert]);

  function toggleAll() {
    const next = !allChecked;
    setIncludeDoc(next);
    setIncludeCert(next);
  }

  async function handleDownload() {
    if (!includeDoc && !includeCert) {
      toast.error('Select at least one file to download');
      return;
    }
    setDownloading(true);
    try {
      if (combine && includeDoc && includeCert) {
        // Fetch both blobs concurrently then merge into one PDF
        const [docRes, certRes] = await Promise.all([
          envelopeApi.downloadPdf(target.envelopeId),
          import('../api/client').then(({ default: api }) =>
            api.get(`/envelopes/${target.envelopeId}/certificate`, { responseType: 'blob' })
          ),
        ]);

        const { PDFDocument } = await import('pdf-lib');
        const merged = await PDFDocument.create();

        const docPdf  = await PDFDocument.load(await (docRes.data as Blob).arrayBuffer());
        const certPdf = await PDFDocument.load(await (certRes.data as Blob).arrayBuffer());

        for (const page of await merged.copyPages(docPdf,  docPdf.getPageIndices()))  merged.addPage(page);
        for (const page of await merged.copyPages(certPdf, certPdf.getPageIndices())) merged.addPage(page);

        const bytes = await merged.save();
        triggerBlobDownload(
          new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }),
          `${sanitise(target.subject)}-complete.pdf`,
        );
      } else {
        const fetches: Promise<void>[] = [];

        if (includeDoc) {
          fetches.push(
            envelopeApi.downloadPdf(target.envelopeId).then(res => {
              triggerBlobDownload(res.data as Blob, `${sanitise(target.subject)}-signed.pdf`);
            }),
          );
        }
        if (includeCert) {
          fetches.push(
            import('../api/client').then(({ default: api }) =>
              api.get(`/envelopes/${target.envelopeId}/certificate`, { responseType: 'blob' })
            ).then(res => {
              triggerBlobDownload(res.data as Blob, `${sanitise(target.subject)}-certificate.pdf`);
            }),
          );
        }

        await Promise.all(fetches);
      }
      onClose();
    } catch {
      toast.error('Download failed. Please try again.');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div
      ref={overlayRef}
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: 'rgba(0,0,0,0.35)', backdropFilter: 'blur(2px)' }}
      onClick={e => { if (e.target === overlayRef.current) onClose(); }}
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h2 className="text-base font-semibold text-gray-900">Download files</h2>
          <button
            onClick={onClose}
            className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/>
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-3">
          <p className="text-xs text-gray-500 mb-4">Select which files you want to download:</p>

          {/* All */}
          <CheckRow
            checked={allChecked}
            indeterminate={includeDoc !== includeCert}
            label="All"
            sub={selectedCount === 2 ? '2 files' : selectedCount === 1 ? '1 of 2 files' : '0 files'}
            onChange={toggleAll}
          />

          <div className="border-t border-gray-100 my-1" />

          {/* Document */}
          <CheckRow
            checked={includeDoc}
            label="Document"
            sub="1 PDF"
            onChange={() => setIncludeDoc(v => !v)}
          />

          {/* Certificate */}
          <CheckRow
            checked={includeCert}
            label="Certificate of Completion"
            sub="1 PDF"
            onChange={() => setIncludeCert(v => !v)}
          />

          {selectedCount === 2 && (
            <>
              <div className="border-t border-gray-100 my-1" />
              {/* Combine */}
              <CheckRow
                checked={combine}
                label="Combine all PDFs into a single file"
                onChange={() => setCombine(v => !v)}
                muted
              />
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-100">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-gray-600 hover:text-gray-800 rounded-lg hover:bg-gray-50 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleDownload}
            disabled={downloading || (!includeDoc && !includeCert)}
            className="px-5 py-2 rounded-lg text-sm font-semibold text-white transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
            style={{ background: '#312e81' }}
          >
            {downloading ? (
              <>
                <svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"/>
                </svg>
                Downloading…
              </>
            ) : 'Download'}
          </button>
        </div>
      </div>
    </div>
  );
}

function CheckRow({
  checked, indeterminate, label, sub, onChange, muted,
}: {
  checked: boolean;
  indeterminate?: boolean;
  label: string;
  sub?: string;
  onChange: () => void;
  muted?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = !!indeterminate;
  }, [indeterminate]);

  return (
    <label className="flex items-center gap-3 cursor-pointer group">
      <input
        ref={ref}
        type="checkbox"
        checked={checked}
        onChange={onChange}
        className="w-4 h-4 rounded border-gray-300 cursor-pointer accent-indigo-800"
        style={{ accentColor: '#312e81' }}
      />
      <div className="flex-1">
        <p className={`text-sm font-medium ${muted ? 'text-gray-500' : 'text-gray-800'}`}>{label}</p>
        {sub && <p className="text-xs text-gray-400">{sub}</p>}
      </div>
    </label>
  );
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function sanitise(str: string) {
  return str.replace(/[^a-zA-Z0-9-_ ]/g, '').trim().replace(/\s+/g, '-').toLowerCase().slice(0, 60);
}

// ── Status badges ──────────────────────────────────────────────────────────────
function MyStatusBadge({ status }: { status: string }) {
  if (status === 'PENDING') return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
      <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
      Needs Signature
    </span>
  );
  if (status === 'SIGNED') return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-green-50 text-green-700 border border-green-200">
      <span className="w-1.5 h-1.5 rounded-full bg-green-500" />
      Signed
    </span>
  );
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200">
      <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
      Declined
    </span>
  );
}

// ── Action cell ────────────────────────────────────────────────────────────────
function ActionCell({
  env,
  navigate,
  onDownload,
}: {
  env: InboxEnvelope;
  navigate: (to: string) => void;
  onDownload: (target: DownloadTarget) => void;
}) {
  if (env.my_status === 'PENDING' && env.my_signing_token) {
    return (
      <button
        className="btn-primary text-xs py-1.5 px-3 flex items-center gap-1.5"
        onClick={() => navigate(`/sign/${env.my_signing_token}`)}
      >
        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
          <path d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"/>
        </svg>
        Sign Now
      </button>
    );
  }

  if (env.my_status === 'SIGNED' && env.status === 'COMPLETED') {
    return (
      <button
        className="text-xs py-1.5 px-3 flex items-center gap-1.5 rounded-lg border font-semibold transition-colors hover:bg-indigo-50"
        style={{ borderColor: '#312e81', color: '#312e81' }}
        onClick={() => onDownload({ envelopeId: env.id, subject: env.subject })}
      >
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/>
        </svg>
        Download
      </button>
    );
  }

  if (env.my_status === 'SIGNED') {
    // Signed but envelope not yet completed (waiting for other signers)
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-600 border border-blue-100">
        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/>
        </svg>
        Awaiting others
      </span>
    );
  }

  // DECLINED
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-50 text-red-600 border border-red-100">
      <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/>
      </svg>
      Declined
    </span>
  );
}

// ── Row ────────────────────────────────────────────────────────────────────────
function InboxRow({
  env,
  navigate,
  onDownload,
}: {
  env: InboxEnvelope;
  navigate: (to: string) => void;
  onDownload: (target: DownloadTarget) => void;
}) {
  function handleRowClick() {
    if (env.my_status === 'PENDING' && env.my_signing_token) {
      navigate(`/sign/${env.my_signing_token}`);
    } else if (env.my_status === 'SIGNED' && env.status === 'COMPLETED') {
      onDownload({ envelopeId: env.id, subject: env.subject });
    }
    // DECLINED and SIGNED-but-not-completed: no navigation
  }

  const clickable = (env.my_status === 'PENDING' && !!env.my_signing_token)
    || (env.my_status === 'SIGNED' && env.status === 'COMPLETED');

  return (
    <tr
      className={`table-row ${clickable ? 'cursor-pointer' : 'cursor-default'}`}
      onClick={handleRowClick}
    >
      <td className="table-cell">
        <p className="text-sm font-semibold text-gray-900 truncate max-w-xs">{env.subject}</p>
      </td>
      <td className="table-cell">
        <p className="text-sm text-gray-700">{env.sender_name}</p>
        <p className="text-xs text-gray-400">{env.sender_email}</p>
      </td>
      <td className="table-cell">
        <MyStatusBadge status={env.my_status} />
      </td>
      <td className="table-cell">
        <p className="text-sm text-gray-600">{formatDate(env.created_at)}</p>
        {env.my_signed_at && (
          <p className="text-xs text-gray-400">Signed {formatDate(env.my_signed_at)}</p>
        )}
      </td>
      <td className="table-cell" onClick={e => e.stopPropagation()}>
        <div className="flex justify-end items-center">
          <ActionCell env={env} navigate={navigate} onDownload={onDownload} />
        </div>
      </td>
    </tr>
  );
}

// ── Main ───────────────────────────────────────────────────────────────────────
export default function Inbox() {
  const navigate = useNavigate();
  const [envelopes, setEnvelopes]           = useState<InboxEnvelope[]>([]);
  const [loading, setLoading]               = useState(true);
  const [search, setSearch]                 = useState('');
  const [statusFilter, setStatusFilter]     = useState<MyStatusFilter>('all');
  const [page, setPage]                     = useState(1);
  const [downloadTarget, setDownloadTarget] = useState<DownloadTarget | null>(null);

  useEffect(() => {
    inboxApi.list()
      .then(res => setEnvelopes(res.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { setPage(1); }, [search, statusFilter]);

  const filtered = useMemo(() => {
    let list = envelopes;
    if (statusFilter !== 'all') list = list.filter(e => e.my_status === statusFilter);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(e =>
        e.subject.toLowerCase().includes(q) ||
        e.sender_name.toLowerCase().includes(q) ||
        e.sender_email.toLowerCase().includes(q),
      );
    }
    return list;
  }, [envelopes, statusFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated  = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const pending  = envelopes.filter(e => e.my_status === 'PENDING').length;
  const signed   = envelopes.filter(e => e.my_status === 'SIGNED').length;
  const declined = envelopes.filter(e => e.my_status === 'DECLINED').length;

  const tabs: { key: MyStatusFilter; label: string; count: number }[] = [
    { key: 'all',      label: 'All',             count: envelopes.length },
    { key: 'PENDING',  label: 'Needs Signature', count: pending          },
    { key: 'SIGNED',   label: 'Signed',          count: signed           },
    { key: 'DECLINED', label: 'Declined',        count: declined         },
  ];

  return (
    <Layout>
      {downloadTarget && (
        <DownloadModal
          target={downloadTarget}
          onClose={() => setDownloadTarget(null)}
        />
      )}

      {/* ── Header ── */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Inbox</h1>
        <p className="text-sm text-gray-500 mt-1">Documents others have sent to you for signing</p>
      </div>

      {/* ── Stat cards ── */}
      <div className="grid grid-cols-3 gap-4 mb-6">
        {[
          { label: 'Needs Signature', value: pending,  bg: 'bg-amber-50',  border: 'border-amber-100', text: 'text-amber-700', dot: 'bg-amber-500' },
          { label: 'Signed',          value: signed,   bg: 'bg-green-50',  border: 'border-green-100', text: 'text-green-700', dot: 'bg-green-500' },
          { label: 'Declined',        value: declined, bg: 'bg-red-50',    border: 'border-red-100',   text: 'text-red-700',   dot: 'bg-red-500'   },
        ].map(card => (
          <div key={card.label} className={`${card.bg} border ${card.border} rounded-2xl p-5`}>
            {loading ? (
              <div className="skeleton h-8 w-12 rounded mb-1" />
            ) : (
              <p className={`text-3xl font-bold ${card.text}`}>{card.value}</p>
            )}
            <div className="flex items-center gap-1.5 mt-1">
              <span className={`w-2 h-2 rounded-full ${card.dot}`} />
              <p className="text-xs font-medium text-gray-500">{card.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* ── Table card ── */}
      <div className="bg-white border border-gray-100 rounded-2xl shadow-sm">

        {/* Toolbar */}
        <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3 border-b border-gray-100">
          <div className="relative flex-1 max-w-xs">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
            </svg>
            <input
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-gray-200 rounded-lg outline-none focus:border-brand-400 focus:ring-1 focus:ring-brand-200 bg-gray-50 transition-all"
              placeholder="Search by subject or sender…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>

          <div className="flex items-center gap-1">
            {tabs.map(tab => (
              <button
                key={tab.key}
                onClick={() => setStatusFilter(tab.key)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  statusFilter === tab.key
                    ? 'bg-gray-100 text-gray-900'
                    : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                }`}
              >
                {tab.label}
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold ${statusFilter === tab.key ? 'bg-gray-200 text-gray-700' : 'bg-gray-100 text-gray-500'}`}>
                  {tab.count}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-100">
                <th className="table-header-cell">Subject</th>
                <th className="table-header-cell">From</th>
                <th className="table-header-cell">My Status</th>
                <th className="table-header-cell">Received</th>
                <th className="table-header-cell" style={{ textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: PAGE_SIZE }).map((_, i) => (
                  <tr key={i} className="border-b border-gray-50">
                    <td className="table-cell"><div className="skeleton h-4 w-48 rounded" /></td>
                    <td className="table-cell"><div className="skeleton h-4 w-32 rounded" /></td>
                    <td className="table-cell"><div className="skeleton h-5 w-24 rounded-full" /></td>
                    <td className="table-cell"><div className="skeleton h-4 w-24 rounded" /></td>
                    <td className="table-cell"><div className="skeleton h-7 w-16 rounded ml-auto" /></td>
                  </tr>
                ))
              ) : paginated.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-16 text-center">
                    <div className="w-12 h-12 bg-gray-50 rounded-2xl flex items-center justify-center mx-auto mb-3 border border-gray-100">
                      <svg className="w-6 h-6 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"/>
                      </svg>
                    </div>
                    <p className="text-sm font-medium text-gray-500">
                      {search || statusFilter !== 'all' ? 'No documents match your filters' : 'No documents in your inbox yet'}
                    </p>
                    <p className="text-xs text-gray-400 mt-1">
                      {search || statusFilter !== 'all' ? 'Try clearing your filters' : 'Documents sent to you for signing will appear here'}
                    </p>
                  </td>
                </tr>
              ) : (
                paginated.map(env => (
                  <InboxRow
                    key={env.id}
                    env={env}
                    navigate={navigate}
                    onDownload={setDownloadTarget}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {!loading && filtered.length > 0 && (
          <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-gray-100">
            <span className="text-xs text-gray-500">
              Page <span className="font-semibold text-gray-800">{page}</span> of{' '}
              <span className="font-semibold text-gray-800">{totalPages}</span>
            </span>
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page === 1}
              className="w-7 h-7 flex items-center justify-center rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7"/>
              </svg>
            </button>
            <button
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              className="w-7 h-7 flex items-center justify-center rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7"/>
              </svg>
            </button>
          </div>
        )}
      </div>
    </Layout>
  );
}
