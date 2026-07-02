import { useEffect, useState, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { bulkSendApi, BulkJobDetail, BulkRecipient } from '../api/envelopes';
import { Layout } from '../components/Layout';
import { useSocket } from '../hooks/useSocket';
import toast from 'react-hot-toast';

const STATUS_CONFIG: Record<string, { label: string; dot: string; text: string; bg: string }> = {
  QUEUED:   { label: 'Queued',   dot: 'bg-gray-300',   text: 'text-gray-500',   bg: 'bg-gray-50' },
  SENT:     { label: 'Awaiting', dot: 'bg-blue-400',   text: 'text-blue-600',   bg: 'bg-blue-50' },
  SIGNED:   { label: 'Signed',   dot: 'bg-green-400',  text: 'text-green-600',  bg: 'bg-green-50' },
  DECLINED: { label: 'Declined', dot: 'bg-red-400',    text: 'text-red-600',    bg: 'bg-red-50' },
  FAILED:   { label: 'Failed',   dot: 'bg-orange-400', text: 'text-orange-600', bg: 'bg-orange-50' },
};

const JOB_STATUS_CONFIG: Record<string, { label: string; bg: string; text: string }> = {
  DRAFT:      { label: 'Draft',       bg: 'bg-gray-100',   text: 'text-gray-600' },
  PROCESSING: { label: 'Processing',  bg: 'bg-blue-100',   text: 'text-blue-700' },
  SENT:       { label: 'In Progress', bg: 'bg-brand-100',  text: 'text-brand-700' },
  COMPLETED:  { label: 'Completed',   bg: 'bg-green-100',  text: 'text-green-700' },
  FAILED:     { label: 'Failed',      bg: 'bg-red-100',    text: 'text-red-700' },
  CANCELLED:  { label: 'Cancelled',   bg: 'bg-gray-100',   text: 'text-gray-500' },
};

function RecipientStatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.QUEUED;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ${cfg.bg} ${cfg.text}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
}

function CopyLinkButton({ token }: { token: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    const base = window.location.origin;
    navigator.clipboard.writeText(`${base}/sign/${token}`).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <button
      onClick={handleCopy}
      title="Copy signing link"
      className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition-colors ${
        copied ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
      }`}
    >
      {copied ? (
        <>
          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
          Copied
        </>
      ) : (
        <>
          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"/></svg>
          Link
        </>
      )}
    </button>
  );
}

export default function BulkSendDetail() {
  const { id } = useParams<{ id: string }>();
  const [job, setJob] = useState<BulkJobDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>('ALL');
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [remindingAll, setRemindingAll] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const { joinBulkJob, on } = useSocket();

  const fetchJob = useCallback(async () => {
    if (!id) return;
    try {
      const res = await bulkSendApi.get(id);
      setJob(res.data);
    } catch {
      toast.error('Failed to load bulk send job');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { fetchJob(); }, [fetchJob]);

  useEffect(() => {
    if (!id) return;
    joinBulkJob(id);

    const cleanupSigned  = on('bulk:recipient_signed', () => fetchJob());
    const cleanupDone    = on('bulk:job_completed', () => { fetchJob(); toast.success('All recipients have signed!'); });
    const cleanupSent    = on('bulk:recipient_sent', () => fetchJob());

    return () => { cleanupSigned(); cleanupDone(); cleanupSent(); };
  }, [id, joinBulkJob, on, fetchJob]);

  const handleResend = async (r: BulkRecipient) => {
    if (!id) return;
    setResendingId(r.id);
    try {
      await bulkSendApi.resendRecipient(id, r.id);
      toast.success(`Signing link resent to ${r.email}`);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to resend');
    } finally {
      setResendingId(null);
    }
  };

  const handleRemindAll = async () => {
    if (!id) return;
    setRemindingAll(true);
    try {
      const res = await bulkSendApi.remindAll(id);
      if (res.data.count === 0) toast('No pending recipients to remind', { icon: 'ℹ️' });
      else toast.success(`Reminder sent to ${res.data.count} recipient${res.data.count !== 1 ? 's' : ''}`);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to send reminders');
    } finally {
      setRemindingAll(false);
    }
  };

  const handleCancel = async () => {
    if (!id || !window.confirm('Cancel this bulk send? Recipients who have not yet signed will lose their links.')) return;
    setCancelling(true);
    try {
      await bulkSendApi.cancel(id);
      toast.success('Bulk send cancelled');
      fetchJob();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to cancel');
    } finally {
      setCancelling(false);
    }
  };

  const filteredRecipients: BulkRecipient[] = job?.recipients.filter(r =>
    filter === 'ALL' || r.status === filter
  ) ?? [];

  const pct = job && job.total_count > 0
    ? Math.round((job.signed_count / job.total_count) * 100)
    : 0;

  const jobStatusCfg = JOB_STATUS_CONFIG[job?.status ?? 'DRAFT'];
  const isActive = job?.status === 'SENT' || job?.status === 'PROCESSING';
  const pendingCount = job?.recipients.filter(r => r.status === 'SENT').length ?? 0;
  const declinedCount = job?.recipients.filter(r => r.status === 'DECLINED').length ?? 0;

  if (loading) {
    return (
      <Layout>
        <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
          <div className="skeleton h-7 w-64 rounded-lg" />
          <div className="skeleton h-4 w-40 rounded" />
          <div className="grid grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="card"><div className="skeleton h-6 w-16 rounded mb-2" /><div className="skeleton h-4 w-12 rounded" /></div>
            ))}
          </div>
          <div className="card space-y-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4">
                <div className="skeleton h-4 flex-1 rounded" />
                <div className="skeleton h-4 w-32 rounded" />
                <div className="skeleton h-5 w-16 rounded-full" />
              </div>
            ))}
          </div>
        </div>
      </Layout>
    );
  }

  if (!job) {
    return (
      <Layout>
        <div className="max-w-5xl mx-auto px-4 py-16 text-center">
          <p className="text-gray-500">Bulk send job not found.</p>
          <Link to="/documents" className="mt-4 inline-block text-brand-600 hover:underline text-sm">← Back to Documents</Link>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-5xl mx-auto px-4 py-8 space-y-6 fade-in-up">

        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <Link to="/documents" className="text-gray-400 hover:text-gray-600 transition-colors">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7"/></svg>
              </Link>
              <h1 className="text-xl font-bold text-gray-900 truncate max-w-lg">{job.subject_template}</h1>
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${jobStatusCfg.bg} ${jobStatusCfg.text}`}>
                {jobStatusCfg.label}
              </span>
            </div>
            <div className="flex items-center gap-4 text-xs text-gray-400 ml-8">
              <span>Bulk Send · {job.document_file_name}</span>
              {job.sent_at && (
                <span>Sent {new Date(job.sent_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
              )}
              <span>{job.auth_required} authentication</span>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2 flex-shrink-0">
            {/* Export CSV */}
            <button
              onClick={() => {
                const q = (s: string) => `"${(s ?? '').replace(/"/g, '""')}"`;
                const header = ['Name', 'Email', 'Status', 'Signed At', 'Viewed At', 'Error'];
                const rows = job!.recipients.map(r => [
                  q(r.full_name),
                  q(r.email),
                  q(STATUS_CONFIG[r.status]?.label ?? r.status),
                  q(r.signed_at ? new Date(r.signed_at).toLocaleString() : ''),
                  q(r.viewed_at ? new Date(r.viewed_at).toLocaleString() : ''),
                  q(r.error_message ?? ''),
                ]);
                const csv = [header.join(','), ...rows.map(r => r.join(','))].join('\n');
                const blob = new Blob([csv], { type: 'text/csv' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${job!.subject_template.replace(/[^a-z0-9]/gi, '-').toLowerCase().slice(0, 50)}-recipients.csv`;
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium bg-gray-50 text-gray-600 border border-gray-200 hover:bg-gray-100 transition-colors"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
              Export CSV
            </button>

            {isActive && pendingCount > 0 && (
              <button
                onClick={handleRemindAll}
                disabled={remindingAll}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium bg-brand-50 text-brand-700 hover:bg-brand-100 transition-colors disabled:opacity-50"
              >
                {remindingAll ? (
                  <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg>
                ) : (
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"/></svg>
                )}
                Remind all ({pendingCount})
              </button>
            )}
            {isActive && (
              <button
                onClick={handleCancel}
                disabled={cancelling}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium bg-red-50 text-red-600 hover:bg-red-100 transition-colors disabled:opacity-50"
              >
                {cancelling ? 'Cancelling…' : 'Cancel send'}
              </button>
            )}
          </div>
        </div>

        {/* Progress bar */}
        <div className="card">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-semibold text-gray-700">Signing progress</span>
            <span className="text-sm font-bold text-brand-600">{pct}% signed</span>
          </div>
          <div className="w-full h-3 bg-gray-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-brand-500 rounded-full transition-all duration-700"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="flex items-center justify-between mt-2 text-xs text-gray-400">
            <span>{job.signed_count} signed · {pendingCount} awaiting · {declinedCount} declined</span>
            <span>{job.total_count} total</span>
          </div>
        </div>

        {/* Stats grid */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
          {[
            { label: 'Total',    value: job.total_count,  color: 'text-gray-900' },
            { label: 'Sent',     value: job.sent_count,   color: 'text-blue-600' },
            { label: 'Signed',   value: job.signed_count, color: 'text-green-600' },
            { label: 'Declined', value: declinedCount,    color: 'text-red-500' },
            { label: 'Failed',   value: job.failed_count, color: 'text-orange-500' },
          ].map(stat => (
            <div key={stat.label} className="card text-center py-4">
              <p className={`text-3xl font-bold ${stat.color}`}>{stat.value}</p>
              <p className="text-xs text-gray-400 font-medium mt-1">{stat.label}</p>
            </div>
          ))}
        </div>

        {/* Recipient table */}
        <div className="card p-0 overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
            <h2 className="text-sm font-semibold text-gray-800">Recipients</h2>
            <div className="flex gap-1 flex-wrap">
              {['ALL', 'SENT', 'SIGNED', 'DECLINED', 'FAILED', 'QUEUED'].map(s => (
                <button key={s} onClick={() => setFilter(s)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${filter === s ? 'bg-brand-600 text-white' : 'bg-gray-50 text-gray-500 hover:bg-gray-100'}`}>
                  {s === 'ALL' ? 'All' : (STATUS_CONFIG[s]?.label ?? s)}
                  {s !== 'ALL' && (
                    <span className="ml-1 opacity-60">
                      {job.recipients.filter(r => r.status === s).length}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>

          {filteredRecipients.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <p className="text-sm text-gray-400">No recipients with status "{filter}"</p>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="table-header-cell text-left">Recipient</th>
                  <th className="table-header-cell text-left">Status</th>
                  <th className="table-header-cell text-left hidden md:table-cell">Signed at</th>
                  <th className="table-header-cell text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredRecipients.map(r => (
                  <tr key={r.id} className="table-row">
                    <td className="table-cell">
                      <div className="flex items-center gap-3">
                        <div className="w-7 h-7 rounded-full bg-brand-100 flex items-center justify-center text-xs font-bold text-brand-600 flex-shrink-0">
                          {r.full_name[0]?.toUpperCase() || r.email[0]?.toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-gray-800 truncate">{r.full_name}</p>
                          <p className="text-xs text-gray-400 truncate">{r.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="table-cell">
                      <div className="space-y-0.5">
                        <RecipientStatusBadge status={r.status} />
                        {r.viewed_at && r.status !== 'SIGNED' && (
                          <p className="text-xs text-gray-400">Viewed {new Date(r.viewed_at).toLocaleDateString()}</p>
                        )}
                        {r.error_message && (
                          <p className="text-xs text-red-400 truncate max-w-[200px]" title={r.error_message}>{r.error_message}</p>
                        )}
                      </div>
                    </td>
                    <td className="table-cell hidden md:table-cell text-gray-400 text-xs">
                      {r.signed_at
                        ? new Date(r.signed_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
                        : '—'}
                    </td>
                    <td className="table-cell">
                      <div className="flex items-center justify-end gap-1.5">
                        {/* Copy signing link — available while awaiting */}
                        {r.signing_token && r.status !== 'SIGNED' && r.status !== 'DECLINED' && (
                          <CopyLinkButton token={r.signing_token} />
                        )}

                        {/* Resend email */}
                        {r.status !== 'SIGNED' && r.status !== 'DECLINED' && r.status !== 'QUEUED' && isActive && (
                          <button
                            onClick={() => handleResend(r)}
                            disabled={resendingId === r.id}
                            title="Resend signing email"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium bg-gray-100 text-gray-500 hover:bg-brand-50 hover:text-brand-600 transition-colors disabled:opacity-40"
                          >
                            {resendingId === r.id ? (
                              <svg className="w-3 h-3 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg>
                            ) : (
                              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/></svg>
                            )}
                            Resend
                          </button>
                        )}

                        {/* View envelope */}
                        {r.envelope_id ? (
                          <Link to={`/envelopes/${r.envelope_id}`}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium bg-gray-100 text-gray-500 hover:bg-gray-200 transition-colors">
                            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"/></svg>
                            View
                          </Link>
                        ) : (
                          <span className="text-xs text-gray-300">—</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <div className="px-5 py-3 border-t border-gray-100 bg-gray-50 flex items-center justify-between">
            <p className="text-xs text-gray-400">
              Showing {filteredRecipients.length} of {job.recipients.length} recipient{job.recipients.length !== 1 ? 's' : ''}
            </p>
            {isActive && (
              <p className="text-xs text-gray-400">
                Signing links expire 7 days after the job was sent
              </p>
            )}
          </div>
        </div>
      </div>
    </Layout>
  );
}
