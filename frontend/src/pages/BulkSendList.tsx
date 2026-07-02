import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { bulkSendApi, BulkJob } from '../api/envelopes';
import { Layout } from '../components/Layout';
import toast from 'react-hot-toast';

const JOB_STATUS: Record<string, { label: string; dot: string; text: string; bg: string }> = {
  DRAFT:      { label: 'Draft',       dot: 'bg-gray-300',   text: 'text-gray-500',   bg: 'bg-gray-50' },
  PROCESSING: { label: 'Processing',  dot: 'bg-blue-400',   text: 'text-blue-600',   bg: 'bg-blue-50' },
  SENT:       { label: 'In Progress', dot: 'bg-brand-400',  text: 'text-brand-600',  bg: 'bg-brand-50' },
  COMPLETED:  { label: 'Completed',   dot: 'bg-green-400',  text: 'text-green-600',  bg: 'bg-green-50' },
  FAILED:     { label: 'Failed',      dot: 'bg-orange-400', text: 'text-orange-600', bg: 'bg-orange-50' },
  CANCELLED:  { label: 'Cancelled',   dot: 'bg-gray-300',   text: 'text-gray-400',   bg: 'bg-gray-50' },
};

function StatusBadge({ status }: { status: string }) {
  const cfg = JOB_STATUS[status] ?? JOB_STATUS.DRAFT;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${cfg.bg} ${cfg.text}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
}

function ProgressBar({ signed, total }: { signed: number; total: number }) {
  const pct = total > 0 ? Math.round((signed / total) * 100) : 0;
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
        <div className="h-full bg-brand-500 rounded-full transition-all" style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs text-gray-400 tabular-nums w-10 text-right">{signed}/{total}</span>
    </div>
  );
}

export default function BulkSendList() {
  const [jobs, setJobs] = useState<BulkJob[]>([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    bulkSendApi.list()
      .then(r => setJobs(r.data))
      .catch(() => toast.error('Failed to load bulk send jobs'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <Layout>
      <div className="max-w-5xl mx-auto px-4 py-8 space-y-6 fade-in-up">

        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-gray-900">Bulk Send</h1>
            <p className="text-sm text-gray-400 mt-0.5">Send one document to multiple recipients at once</p>
          </div>
          <button
            onClick={() => navigate('/bulk-send/new')}
            className="btn-primary inline-flex items-center gap-2"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4"/>
            </svg>
            New Bulk Send
          </button>
        </div>

        {/* Empty state */}
        {!loading && jobs.length === 0 && (
          <div className="card text-center py-16">
            <div className="w-14 h-14 rounded-2xl bg-brand-50 flex items-center justify-center mx-auto mb-4">
              <svg className="w-7 h-7 text-brand-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"/>
              </svg>
            </div>
            <p className="text-base font-semibold text-gray-800 mb-1">No bulk sends yet</p>
            <p className="text-sm text-gray-400 mb-6">Upload a document and send it to hundreds of recipients at once.</p>
            <button onClick={() => navigate('/bulk-send/new')} className="btn-primary mx-auto">
              Create your first bulk send
            </button>
          </div>
        )}

        {/* Skeleton */}
        {loading && (
          <div className="card p-0 overflow-hidden divide-y divide-gray-100">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4 px-5 py-4">
                <div className="flex-1 space-y-2">
                  <div className="skeleton h-4 w-48 rounded" />
                  <div className="skeleton h-3 w-32 rounded" />
                </div>
                <div className="skeleton h-5 w-20 rounded-full" />
                <div className="skeleton h-3 w-24 rounded" />
              </div>
            ))}
          </div>
        )}

        {/* Jobs list */}
        {!loading && jobs.length > 0 && (
          <div className="card p-0 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="table-header-cell text-left">Subject</th>
                  <th className="table-header-cell text-left hidden sm:table-cell">Status</th>
                  <th className="table-header-cell text-left hidden md:table-cell">Progress</th>
                  <th className="table-header-cell text-left hidden lg:table-cell">Sent</th>
                  <th className="table-header-cell text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map(job => (
                  <tr
                    key={job.id}
                    className="table-row cursor-pointer"
                    onClick={() => navigate(`/bulk-send/${job.id}`)}
                  >
                    <td className="table-cell">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-brand-50 flex items-center justify-center flex-shrink-0">
                          <svg className="w-4 h-4 text-brand-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"/>
                          </svg>
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-gray-800 truncate max-w-xs">{job.subject_template}</p>
                          <p className="text-xs text-gray-400 truncate">{job.document_file_name} · {job.total_count} recipient{job.total_count !== 1 ? 's' : ''}</p>
                        </div>
                      </div>
                    </td>
                    <td className="table-cell hidden sm:table-cell">
                      <StatusBadge status={job.status} />
                    </td>
                    <td className="table-cell hidden md:table-cell w-36">
                      <ProgressBar signed={job.signed_count} total={job.total_count} />
                    </td>
                    <td className="table-cell hidden lg:table-cell text-gray-400 text-xs">
                      {job.sent_at
                        ? new Date(job.sent_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                        : <span className="text-gray-300">—</span>}
                    </td>
                    <td className="table-cell text-right" onClick={e => e.stopPropagation()}>
                      <Link
                        to={`/bulk-send/${job.id}`}
                        className="inline-flex items-center gap-1 text-xs text-brand-600 hover:text-brand-700 font-medium"
                      >
                        View
                        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7"/></svg>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Layout>
  );
}
