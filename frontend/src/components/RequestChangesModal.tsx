import React, { useState } from 'react';
import { changeRequestApi, signingApi } from '../api/envelopes';
import toast from 'react-hot-toast';

interface Props {
  token: string;
  envelopeSubject: string;
  senderName?: string;
  onClose: () => void;
  onSubmitted: () => void;
}

type ModalState = 'form' | 'submitting' | 'success';

export function RequestChangesModal({ token, envelopeSubject, senderName, onClose, onSubmitted }: Props) {
  const [state, setState] = useState<ModalState>('form');
  const [requestedChanges, setRequestedChanges] = useState('');
  const [sectionReference, setSectionReference] = useState('');

  const documentUrl = signingApi.getDocumentUrl(token);

  const handleSubmit = async () => {
    if (!requestedChanges.trim()) {
      toast.error('Please describe the changes you need');
      return;
    }
    setState('submitting');
    try {
      await changeRequestApi.submit(token, {
        requested_changes: requestedChanges.trim(),
        section_reference: sectionReference.trim() || undefined,
      });
      setState('success');
      onSubmitted();
    } catch (err: any) {
      const msg = err.response?.data?.error || 'Failed to submit request';
      toast.error(msg);
      setState('form');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div
        className="bg-white rounded-2xl shadow-2xl w-full flex overflow-hidden"
        style={{ maxWidth: '1000px', height: '85vh' }}
      >

        {/* Left: PDF Preview */}
        <div className="flex-1 flex flex-col border-r border-gray-100 min-w-0">
          <div className="px-4 py-3 border-b border-gray-100 flex items-center gap-2 bg-gray-50 flex-shrink-0">
            <svg className="w-4 h-4 text-gray-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z"/>
            </svg>
            <span className="text-sm font-semibold text-gray-700 truncate">{envelopeSubject}</span>
            <span className="text-xs text-gray-400 ml-auto flex-shrink-0">Read only — for reference</span>
          </div>
          <iframe
            src={documentUrl}
            className="flex-1 w-full border-none"
            title="Document Preview"
          />
        </div>

        {/* Right: Form or Success */}
        <div className="w-[380px] flex flex-col flex-shrink-0">

          {/* Header */}
          <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between flex-shrink-0">
            <div>
              <h2 className="font-bold text-gray-900 text-base">Request Changes</h2>
              {senderName && (
                <p className="text-xs text-gray-400 mt-0.5">to {senderName}</p>
              )}
            </div>
            <button
              onClick={onClose}
              className="w-8 h-8 flex items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/>
              </svg>
            </button>
          </div>

          {state === 'success' ? (
            /* ── Success ── */
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
              <div className="w-16 h-16 bg-brand-50 rounded-full flex items-center justify-center mb-4">
                <svg className="w-8 h-8 text-brand-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/>
                </svg>
              </div>
              <h3 className="font-bold text-gray-900 text-lg mb-2">Request Sent</h3>
              <p className="text-sm text-gray-500 mb-2 leading-relaxed">
                {senderName ? `${senderName} has` : 'The sender has'} been notified by email and in the application.
              </p>
              <p className="text-sm text-gray-500 mb-6 leading-relaxed">
                You will receive an email once they respond.
              </p>
              <div className="w-full bg-amber-50 border border-amber-200 rounded-xl p-3 mb-6">
                <p className="text-xs text-amber-700 font-medium">
                  You can still sign the original document using the signing link if you change your mind.
                </p>
              </div>
              <button onClick={onClose} className="btn-primary w-full justify-center">
                Close
              </button>
            </div>
          ) : (
            /* ── Form ── */
            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="flex-1 overflow-y-auto p-5">
                <p className="text-sm text-gray-500 leading-relaxed mb-4">
                  Review the document on the left and describe the changes you need.
                  Be specific — mention the clause or section so the sender can act on your request quickly.
                </p>

                <div className="space-y-4">
                  <div>
                    <label className="label">
                      Describe the changes needed
                      <span className="text-red-400 ml-1">*</span>
                    </label>
                    <textarea
                      className="input mt-1 resize-none w-full"
                      style={{ minHeight: '160px' }}
                      placeholder="e.g. Please change the monthly rent in Clause 3 from ₹85,000 to ₹80,000. The lease term in Clause 4 should also be 12 months, not 24."
                      value={requestedChanges}
                      onChange={e => setRequestedChanges(e.target.value)}
                      disabled={state === 'submitting'}
                    />
                    <p className="text-xs text-gray-400 mt-1">{requestedChanges.length} characters</p>
                  </div>

                  <div>
                    <label className="label">
                      Section / Clause reference
                      <span className="text-gray-400 font-normal ml-1">(optional)</span>
                    </label>
                    <input
                      type="text"
                      className="input mt-1 w-full"
                      placeholder="e.g. Clause 3, Clause 4"
                      value={sectionReference}
                      onChange={e => setSectionReference(e.target.value)}
                      disabled={state === 'submitting'}
                    />
                  </div>
                </div>
              </div>

              {/* Action buttons */}
              <div className="border-t border-gray-100 p-5 space-y-2 flex-shrink-0">
                <button
                  className="btn-primary w-full justify-center"
                  onClick={handleSubmit}
                  disabled={!requestedChanges.trim() || state === 'submitting'}
                >
                  {state === 'submitting' ? (
                    <>
                      <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                      Sending…
                    </>
                  ) : (
                    <>
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"/>
                      </svg>
                      Send Request
                    </>
                  )}
                </button>
                <button
                  className="btn-secondary w-full justify-center"
                  onClick={onClose}
                  disabled={state === 'submitting'}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
