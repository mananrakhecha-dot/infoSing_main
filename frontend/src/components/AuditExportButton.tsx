import React, { useRef, useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import { envelopeApi } from '../api/envelopes';

interface Props {
    envelopeId: string;
    eventCount: number;
}

export function AuditExportButton({ envelopeId, eventCount }: Props) {
    const [open, setOpen] = useState(false);
    const [loading, setLoading] = useState<'pdf' | 'csv' | null>(null);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        function handleClick(e: MouseEvent) {
            if (ref.current && !ref.current.contains(e.target as Node)) {
                setOpen(false);
            }
        }
        document.addEventListener('mousedown', handleClick);
        return () => document.removeEventListener('mousedown', handleClick);
    }, []);

    const disabled = eventCount === 0;

    async function handleExport(format: 'pdf' | 'csv') {
        setLoading(format);
        setOpen(false);
        try {
            const res = await envelopeApi.auditExport(envelopeId, format);
            const url = URL.createObjectURL(new Blob([res.data]));
            const a = document.createElement('a');
            a.href = url;
            a.download = `audit-${envelopeId}.${format}`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        } catch {
            toast.error('Export failed. Please try again.');
        } finally {
            setLoading(null);
        }
    }

    return (
        <div ref={ref} className="relative">
            <button
                onClick={() => !disabled && setOpen(o => !o)}
                disabled={disabled || loading !== null}
                className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border transition-colors ${
                    disabled
                        ? 'opacity-40 cursor-not-allowed bg-white border-gray-200 text-gray-400'
                        : 'bg-white border-gray-200 text-gray-600 hover:border-brand-400 hover:text-brand-600 cursor-pointer'
                }`}
            >
                {loading ? (
                    <svg className="animate-spin w-3.5 h-3.5 text-brand-500" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                    </svg>
                ) : (
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5m0 0l5-5m-5 5V4" />
                    </svg>
                )}
                Export
                <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                </svg>
            </button>

            {open && (
                <div className="absolute right-0 mt-1 w-36 bg-white border border-gray-200 rounded-lg shadow-lg z-20 overflow-hidden">
                    {(['pdf', 'csv'] as const).map(fmt => (
                        <button
                            key={fmt}
                            onClick={() => handleExport(fmt)}
                            className="w-full flex items-center gap-2 px-3 py-2 text-xs text-gray-700 hover:bg-gray-50 transition-colors"
                        >
                            {loading === fmt ? (
                                <svg className="animate-spin w-3.5 h-3.5 text-brand-500 shrink-0" fill="none" viewBox="0 0 24 24">
                                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                                </svg>
                            ) : (
                                <span className="w-3.5 h-3.5 shrink-0 text-center leading-none">
                                    {fmt === 'pdf' ? '📄' : '📊'}
                                </span>
                            )}
                            {fmt.toUpperCase()}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
