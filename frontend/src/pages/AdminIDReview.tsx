import React, { useEffect, useState } from 'react';
import { Layout } from '../components/Layout';
import { adminApi } from '../api/envelopes';
import toast from 'react-hot-toast';
import { motion, AnimatePresence } from 'framer-motion';

// ── Image lightbox ────────────────────────────────────────────────────────────
function Lightbox({ src, name, onClose }: { src: string; name: string; onClose: () => void }) {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose]);

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
        onClick={onClose}
      >
        <motion.div
          initial={{ scale: 0.92, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.92, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 300, damping: 25 }}
          className="relative max-w-3xl w-full bg-gray-900 rounded-2xl overflow-hidden"
          onClick={e => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-3 border-b border-gray-700">
            <div className="flex items-center gap-2">
              <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
              <span className="text-sm font-medium text-gray-300 truncate max-w-xs">{name}</span>
            </div>
            <button onClick={onClose} className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-gray-700 transition-colors text-gray-400 hover:text-white">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
            </button>
          </div>
          {/* Image */}
          <div className="flex items-center justify-center bg-gray-950 min-h-[300px] max-h-[75vh]">
            <img src={src} alt="Government ID — full view" className="max-w-full max-h-[75vh] object-contain"/>
          </div>
          <p className="text-center text-[11px] text-gray-500 py-2">Press Esc or click outside to close</p>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

// ── Review card ────────────────────────────────────────────────────────────────
function ReviewCard({
  review,
  onApprove,
  onReject,
}: {
  review: any;
  onApprove: (id: string) => void;
  onReject: (id: string, reason: string) => void;
}) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [lightbox, setLightbox] = useState(false);

  return (
    <>
      {lightbox && (
        <Lightbox
          src={adminApi.imageUrl(review.id)}
          name={review.file_name}
          onClose={() => setLightbox(false)}
        />
      )}

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-white rounded-2xl border border-gray-100 shadow-card overflow-hidden"
      >
        {/* User info header */}
        <div className="px-5 py-4 border-b border-gray-100">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-brand-100 flex items-center justify-center text-sm font-bold text-brand-700 flex-shrink-0">
                {review.full_name?.charAt(0).toUpperCase() || 'U'}
              </div>
              <div>
                <p className="font-semibold text-gray-900 text-sm">{review.full_name}</p>
                <p className="text-xs text-gray-500">{review.email}</p>
              </div>
            </div>
            <span className="text-[11px] text-gray-400 flex-shrink-0">
              {new Date(review.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
            </span>
          </div>

          {/* Badges */}
          <div className="flex gap-2 mt-3 flex-wrap">
            <span className={`inline-flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full font-medium border ${
              review.phone_verified
                ? 'bg-brand-50 text-brand-700 border-brand-200'
                : 'bg-gray-50 text-gray-500 border-gray-200'
            }`}>
              {review.phone_verified ? (
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
              ) : (
                <span className="w-2 h-2 rounded-full bg-gray-300"/>
              )}
              Phone {review.phone_verified ? 'Verified' : 'Unverified'}
            </span>
            <span className="inline-flex items-center text-xs px-2.5 py-0.5 rounded-full font-medium bg-blue-50 text-blue-700 border border-blue-200">
              {review.identity_level}
            </span>
          </div>
        </div>

        {/* ID image — clickable to open lightbox */}
        <button
          type="button"
          className="w-full bg-gray-50 border-b border-gray-100 flex items-center justify-center relative group overflow-hidden"
          style={{ minHeight: 180 }}
          onClick={() => setLightbox(true)}
          title="Click to view full size"
        >
          <img
            src={adminApi.imageUrl(review.id)}
            alt="Government ID"
            className="w-full max-h-48 object-contain transition-transform duration-300 group-hover:scale-[1.02]"
            onError={e => {
              const t = e.target as HTMLImageElement;
              t.style.display = 'none';
            }}
          />
          {/* Zoom hint overlay */}
          <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors flex items-center justify-center">
            <span className="opacity-0 group-hover:opacity-100 bg-white/90 text-gray-700 text-[11px] font-semibold px-3 py-1.5 rounded-full shadow-sm transition-opacity flex items-center gap-1.5">
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v3m0 0v3m0-3h3m-3 0H7"/></svg>
              View full size
            </span>
          </div>
        </button>

        {/* File name */}
        <div className="px-5 py-2.5 border-b border-gray-100 flex items-center gap-2">
          <svg className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13"/></svg>
          <p className="text-xs text-gray-500 truncate">{review.file_name}</p>
        </div>

        {/* Actions */}
        <div className="px-5 py-4">
          {rejecting ? (
            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-gray-700 block mb-1">Reason for rejection</label>
                <textarea
                  className="input text-sm w-full resize-none h-20"
                  placeholder="Describe why this ID is being rejected…"
                  value={reason}
                  onChange={e => setReason(e.target.value)}
                  autoFocus
                />
              </div>
              <div className="flex gap-2">
                <button className="btn-secondary text-sm flex-1"
                  onClick={() => { setRejecting(false); setReason(''); }}>
                  Cancel
                </button>
                <button
                  className="btn-danger text-sm flex-1"
                  onClick={() => { if (reason.trim()) onReject(review.id, reason); else toast.error('Enter a rejection reason'); }}>
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
                  Confirm Reject
                </button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              <button className="btn-secondary text-sm flex-1" onClick={() => setRejecting(true)}>
                Reject
              </button>
              <button className="btn-primary text-sm flex-1" onClick={() => onApprove(review.id)}>
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
                Approve
              </button>
            </div>
          )}
        </div>
      </motion.div>
    </>
  );
}

// ── Main ─────────────────────────────────────────────────────────────────────
export function AdminIDReview() {
  const [reviews, setReviews] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchReviews = async () => {
    try {
      const res = await adminApi.listReviews();
      setReviews(res.data);
    } catch { toast.error('Failed to load reviews'); }
    finally { setLoading(false); }
  };

  useEffect(() => { fetchReviews(); }, []);

  const handleApprove = async (uploadId: string) => {
    try {
      await adminApi.approve(uploadId);
      toast.success('ID approved — user promoted to AES if phone is also verified.');
      fetchReviews();
    } catch (err: any) { toast.error(err.response?.data?.error || 'Approval failed'); }
  };

  const handleReject = async (uploadId: string, reason: string) => {
    try {
      await adminApi.reject(uploadId, reason);
      toast.success('ID rejected');
      fetchReviews();
    } catch (err: any) { toast.error(err.response?.data?.error || 'Rejection failed'); }
  };

  return (
    <Layout>
      <div className="space-y-6 fade-in-up">

        {/* ── Header ── */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 tracking-tight">ID Review Queue</h1>
            <p className="text-sm text-gray-500 mt-0.5">Review government ID uploads for AES verification</p>
          </div>
          {reviews.length > 0 && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-50 text-amber-700 text-xs font-semibold border border-amber-200">
              <span className="w-2 h-2 rounded-full bg-amber-500"/>
              {reviews.length} pending
            </span>
          )}
        </div>

        {/* ── Content ── */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {[1, 2].map(i => <div key={i} className="skeleton h-80 rounded-2xl"/>)}
          </div>
        ) : reviews.length === 0 ? (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-card py-16 text-center">
            <div className="w-14 h-14 bg-brand-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <svg className="w-7 h-7 text-brand-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
            </div>
            <p className="text-base font-semibold text-gray-700 mb-1">All caught up!</p>
            <p className="text-sm text-gray-400">No pending ID reviews at this time.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {reviews.map(review => (
              <ReviewCard
                key={review.id}
                review={review}
                onApprove={handleApprove}
                onReject={handleReject}
              />
            ))}
          </div>
        )}

      </div>
    </Layout>
  );
}


