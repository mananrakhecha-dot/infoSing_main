import React, { useState } from 'react';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface AuditEvent {
    id: string;
    event_type: string;
    actor_name?: string;
    actor_email?: string;
    /** Legacy field name returned by the existing /history API */
    recipient_email?: string;
    ip_address?: string;
    user_agent?: string;
    metadata?: Record<string, any>;
    created_at: string;
}

export interface AuditTimelineProps {
    events: AuditEvent[];
    loading: boolean;
    /** Optional right-aligned content in the header (e.g. export button) */
    actions?: React.ReactNode;
}

// ── SVG icon paths (Heroicons outline style) ───────────────────────────────────

function EventIcon({ eventType, className }: { eventType: string; className?: string }) {
    const cls = className ?? 'w-4 h-4';
    switch (eventType) {
        case 'signed':
        case 'envelope_signed':
            return (
                <svg className={cls} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
            );
        case 'envelope_completed':
            return (
                <svg className={cls} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
            );
        case 'certificate_generated':
            return (
                <svg className={cls} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
            );
        case 'envelope_created':
        case 'envelope_sent':
            return (
                <svg className={cls} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
            );
        case 'signing_link_opened':
        case 'document_viewed':
            return (
                <svg className={cls} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                </svg>
            );
        case 'identity_verified':
        case 'id_approved':
            return (
                <svg className={cls} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                </svg>
            );
        case 'pre_sign_hash':
            return (
                <svg className={cls} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
            );
        case 'edisclosure_accepted':
            return (
                <svg className={cls} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
                </svg>
            );
        case 'otp_sent':
        case 'otp_verified':
            return (
                <svg className={cls} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z" />
                </svg>
            );
        case 'id_upload':
            return (
                <svg className={cls} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V8a2 2 0 00-2-2h-5m-4 0V5a2 2 0 114 0v1m-4 0a2 2 0 104 0" />
                </svg>
            );
        case 'id_rejected':
        case 'envelope_declined':
        case 'envelope_voided':
        case 'envelope_deleted':
            return (
                <svg className={cls} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
            );
        case 'download':
        case 'document_downloaded':
            return (
                <svg className={cls} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
            );
        case 'recipient_added':
            return (
                <svg className={cls} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
                </svg>
            );
        case 'fields_saved':
            return (
                <svg className={cls} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
            );
        case 'envelope_reminder_sent':
            return (
                <svg className={cls} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                </svg>
            );
        default:
            return (
                <svg className={cls} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                </svg>
            );
    }
}

// ── Event config ──────────────────────────────────────────────────────────────

interface EventConfig {
    title: (e: AuditEvent) => string;
    dotBg: string;      // Tailwind bg class for the dot
    dotText: string;    // Tailwind text class for the icon inside the dot
    badgeBg: string;    // Tailwind classes for the event type badge
    badgeText: string;
}

function titleCase(str: string): string {
    return str.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

const CONFIGS: Record<string, EventConfig> = {
    envelope_created:      { title: () => 'Envelope Created',         dotBg: 'bg-slate-500',   dotText: 'text-white', badgeBg: 'bg-slate-50',  badgeText: 'text-slate-600' },
    envelope_sent:         { title: () => 'Sent to Recipients',       dotBg: 'bg-blue-500',    dotText: 'text-white', badgeBg: 'bg-blue-50',   badgeText: 'text-blue-700' },
    document_viewed:       { title: e => e.actor_name ? `Viewed by ${e.actor_name}` : 'Document Viewed', dotBg: 'bg-violet-500', dotText: 'text-white', badgeBg: 'bg-violet-50', badgeText: 'text-violet-700' },
    signing_started:       { title: e => e.actor_name ? `Signing started by ${e.actor_name}` : 'Signing Started', dotBg: 'bg-orange-500', dotText: 'text-white', badgeBg: 'bg-orange-50', badgeText: 'text-orange-700' },
    envelope_signed:       { title: e => { const w = e.actor_name ?? e.recipient_email; return w ? `Signed by ${w}` : 'Document Signed'; }, dotBg: 'bg-brand-500', dotText: 'text-white', badgeBg: 'bg-brand-50', badgeText: 'text-brand-700' },
    envelope_completed:    { title: () => 'All Parties Signed',       dotBg: 'bg-brand-600',   dotText: 'text-white', badgeBg: 'bg-brand-50',  badgeText: 'text-brand-700' },
    certificate_generated: { title: () => 'Certificate Generated',    dotBg: 'bg-teal-500',    dotText: 'text-white', badgeBg: 'bg-teal-50',   badgeText: 'text-teal-700' },
    envelope_voided:       { title: () => 'Envelope Voided',          dotBg: 'bg-red-500',     dotText: 'text-white', badgeBg: 'bg-red-50',    badgeText: 'text-red-700' },
    envelope_declined:     { title: e => e.actor_name ? `Declined by ${e.actor_name}` : 'Signing Declined', dotBg: 'bg-red-500', dotText: 'text-white', badgeBg: 'bg-red-50', badgeText: 'text-red-700' },
    envelope_deleted:      { title: () => 'Envelope Deleted',         dotBg: 'bg-red-600',     dotText: 'text-white', badgeBg: 'bg-red-50',    badgeText: 'text-red-700' },
    // Signing ceremony events
    signed:                { title: e => { const w = e.actor_name ?? e.recipient_email; return w ? `Signed by ${w}` : 'Document Signed'; }, dotBg: 'bg-brand-500', dotText: 'text-white', badgeBg: 'bg-brand-50', badgeText: 'text-brand-700' },
    signing_link_opened:   { title: e => e.actor_name ? `Link opened by ${e.actor_name}` : 'Signing Link Opened', dotBg: 'bg-violet-500', dotText: 'text-white', badgeBg: 'bg-violet-50', badgeText: 'text-violet-700' },
    edisclosure_accepted:  { title: () => 'eDisclosure Accepted',     dotBg: 'bg-brand-500',   dotText: 'text-white', badgeBg: 'bg-brand-50',  badgeText: 'text-brand-700' },
    identity_verified:     { title: () => 'Identity Verified',        dotBg: 'bg-brand-600',   dotText: 'text-white', badgeBg: 'bg-brand-50',  badgeText: 'text-brand-700' },
    pre_sign_hash:         { title: () => 'Document Hash Captured',   dotBg: 'bg-slate-400',   dotText: 'text-white', badgeBg: 'bg-slate-50',  badgeText: 'text-slate-600' },
    download:              { title: () => 'Document Downloaded',      dotBg: 'bg-blue-500',    dotText: 'text-white', badgeBg: 'bg-blue-50',   badgeText: 'text-blue-700' },
    document_downloaded:   { title: e => `Downloaded by ${e.recipient_email ?? 'user'}`, dotBg: 'bg-blue-500', dotText: 'text-white', badgeBg: 'bg-blue-50', badgeText: 'text-blue-700' },
    recipient_added:       { title: () => 'Recipients Updated',       dotBg: 'bg-blue-500',    dotText: 'text-white', badgeBg: 'bg-blue-50',   badgeText: 'text-blue-700' },
    fields_saved:          { title: e => e.metadata?.fieldCount ? `${e.metadata.fieldCount} Fields Placed` : 'Fields Saved', dotBg: 'bg-slate-500', dotText: 'text-white', badgeBg: 'bg-slate-50', badgeText: 'text-slate-600' },
    otp_sent:              { title: () => 'OTP Sent via SMS',         dotBg: 'bg-blue-400',    dotText: 'text-white', badgeBg: 'bg-blue-50',   badgeText: 'text-blue-700' },
    otp_verified:          { title: () => 'OTP Verified',             dotBg: 'bg-brand-500',   dotText: 'text-white', badgeBg: 'bg-brand-50',  badgeText: 'text-brand-700' },
    id_upload:             { title: () => 'ID Document Uploaded',     dotBg: 'bg-blue-500',    dotText: 'text-white', badgeBg: 'bg-blue-50',   badgeText: 'text-blue-700' },
    id_approved:           { title: () => 'ID Approved by Admin',     dotBg: 'bg-brand-500',   dotText: 'text-white', badgeBg: 'bg-brand-50',  badgeText: 'text-brand-700' },
    id_rejected:           { title: () => 'ID Rejected by Admin',     dotBg: 'bg-red-500',     dotText: 'text-white', badgeBg: 'bg-red-50',    badgeText: 'text-red-700' },
    envelope_reminder_sent:{ title: () => 'Reminder Sent',            dotBg: 'bg-amber-500',   dotText: 'text-white', badgeBg: 'bg-amber-50',  badgeText: 'text-amber-700' },
    recipient_bounced:     { title: () => 'Email Bounced',            dotBg: 'bg-red-400',     dotText: 'text-white', badgeBg: 'bg-red-50',    badgeText: 'text-red-700' },
};

// ── Category filter ───────────────────────────────────────────────────────────

const CATEGORIES: Record<string, string[]> = {
    signing:  ['signed', 'envelope_signed', 'signing_link_opened', 'pre_sign_hash', 'otp_verified', 'otp_sent', 'edisclosure_accepted', 'signing_started'],
    identity: ['identity_verified', 'id_upload', 'id_approved', 'id_rejected'],
    admin:    ['envelope_deleted', 'envelope_voided', 'envelope_declined', 'envelope_reminder_sent', 'recipient_added', 'fields_saved', 'document_downloaded', 'download'],
    system:   ['envelope_completed', 'certificate_generated', 'envelope_created', 'envelope_sent'],
};

const CAT_LABELS: [string, string][] = [
    ['all', 'All'],
    ['signing', 'Signing'],
    ['identity', 'Identity'],
    ['admin', 'Admin'],
    ['system', 'System'],
];

// ── Timestamp helpers ─────────────────────────────────────────────────────────

function formatTimeShort(iso: string): string {
    const d = new Date(iso);
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
}

function formatDateLabel(iso: string): string {
    const d = new Date(iso);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);

    const isSameDay = (a: Date, b: Date) =>
        a.getFullYear() === b.getFullYear() &&
        a.getMonth() === b.getMonth() &&
        a.getDate() === b.getDate();

    if (isSameDay(d, today)) return 'Today';
    if (isSameDay(d, yesterday)) return 'Yesterday';
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

function getISODateKey(iso: string): string {
    return new Date(iso).toISOString().slice(0, 10);
}

function formatFullTimestamp(iso: string): string {
    const d = new Date(iso);
    const dateStr = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    const timeStr = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true });
    const tzAbbr = Intl.DateTimeFormat('en', { timeZoneName: 'short' })
        .formatToParts(d).find(p => p.type === 'timeZoneName')?.value ?? '';
    return `${dateStr} · ${timeStr}${tzAbbr ? ` ${tzAbbr}` : ''}`;
}

function truncate(s: string, n: number): string {
    return s.length > n ? s.slice(0, n) + '…' : s;
}

// ── Date separator ────────────────────────────────────────────────────────────

function DateSeparator({ label }: { label: string }) {
    return (
        <div className="flex items-center gap-3 my-4 select-none">
            <div className="flex-1 h-px bg-gray-100" />
            <span className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide px-1">{label}</span>
            <div className="flex-1 h-px bg-gray-100" />
        </div>
    );
}

// ── Skeleton rows ─────────────────────────────────────────────────────────────

function SkeletonRow({ isLast }: { isLast: boolean }) {
    return (
        <div className="flex gap-4 animate-pulse">
            <div className="flex flex-col items-center flex-shrink-0">
                <div className="w-8 h-8 rounded-full bg-gray-200 shrink-0" />
                {!isLast && <div className="w-0.5 flex-1 bg-gray-100 mt-1" style={{ minHeight: '2.5rem' }} />}
            </div>
            <div className={`flex-1 min-w-0 ${isLast ? '' : 'pb-6'}`}>
                <div className="flex items-start justify-between gap-4 pt-1.5">
                    <div className="flex-1 space-y-2">
                        <div className="h-4 bg-gray-200 rounded w-2/5" />
                        <div className="h-3 bg-gray-100 rounded w-3/5" />
                    </div>
                    <div className="h-3 bg-gray-200 rounded w-16 shrink-0 mt-1" />
                </div>
            </div>
        </div>
    );
}

// ── Single timeline row ───────────────────────────────────────────────────────

function TimelineRow({ event, isLast }: { event: AuditEvent; isLast: boolean }) {
    const [expanded, setExpanded] = useState(false);

    const cfg: EventConfig = CONFIGS[event.event_type] ?? {
        title: () => titleCase(event.event_type),
        dotBg: 'bg-gray-400',
        dotText: 'text-white',
        badgeBg: 'bg-gray-100',
        badgeText: 'text-gray-500',
    };

    const title = cfg.title(event);
    const actor = event.actor_email || event.recipient_email || event.actor_name;
    const metaEntries = Object.entries(event.metadata ?? {});
    const hasDetails = !!(event.ip_address || event.user_agent || metaEntries.length > 0);

    return (
        <div className="flex gap-4">
            {/* Left column: dot + connector */}
            <div className="flex flex-col items-center flex-shrink-0">
                <div className={`w-8 h-8 rounded-full ${cfg.dotBg} ${cfg.dotText} flex items-center justify-center shadow-sm shrink-0`}>
                    <EventIcon eventType={event.event_type} className="w-4 h-4" />
                </div>
                {!isLast && (
                    <div className="w-0.5 flex-1 bg-gray-100 mt-1" style={{ minHeight: '2.5rem' }} />
                )}
            </div>

            {/* Right column: content */}
            <div className={`flex-1 min-w-0 pt-1 ${isLast ? 'pb-1' : 'pb-6'}`}>
                {/* Row 1: title + timestamp */}
                <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-semibold text-gray-800 leading-snug break-words">{title}</p>
                    <time
                        className="text-xs text-gray-400 shrink-0 mt-0.5 whitespace-nowrap"
                        title={formatFullTimestamp(event.created_at)}
                    >
                        {formatTimeShort(event.created_at)}
                    </time>
                </div>

                {/* Row 2: actor pill + event type badge */}
                <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                    {actor && (
                        <span className="text-xs text-gray-500 flex items-center gap-1">
                            <svg className="w-3 h-3 text-gray-400 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                            </svg>
                            <span className="truncate max-w-[160px]">{actor}</span>
                        </span>
                    )}
                    <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${cfg.badgeBg} ${cfg.badgeText}`}>
                        {titleCase(event.event_type).toLowerCase()}
                    </span>
                </div>

                {/* Row 3: "Show details" toggle */}
                {hasDetails && (
                    <button
                        onClick={() => setExpanded(v => !v)}
                        className="mt-1.5 text-xs text-gray-400 hover:text-brand-600 transition-colors flex items-center gap-1 group"
                    >
                        <svg
                            className={`w-3 h-3 transition-transform duration-150 ${expanded ? 'rotate-90' : ''}`}
                            fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24"
                        >
                            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                        </svg>
                        {expanded ? 'Hide details' : 'Show details'}
                    </button>
                )}

                {/* Expanded detail panel */}
                {expanded && hasDetails && (
                    <div className="mt-2 rounded-xl border border-gray-100 bg-gray-50 overflow-hidden">
                        {event.ip_address && (
                            <DetailRow icon="ip" label="IP Address" value={event.ip_address} />
                        )}
                        {event.user_agent && (
                            <DetailRow icon="device" label="Device" value={truncate(event.user_agent, 80)} />
                        )}
                        {metaEntries.map(([k, v]) => (
                            <DetailRow key={k} icon="meta" label={titleCase(k)} value={truncate(String(v), 100)} />
                        ))}
                        <div className="px-3 py-2 border-t border-gray-100 flex items-center gap-2">
                            <span className="text-[10px] text-gray-400 font-medium">Event ID</span>
                            <code className="text-[10px] text-gray-500 font-mono break-all">{event.id}</code>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

function DetailRow({ label, value, icon }: { label: string; value: string; icon: string }) {
    return (
        <div className="flex items-start gap-2 px-3 py-2 border-b border-gray-100 last:border-0">
            <span className="text-[10px] font-semibold text-gray-400 w-16 shrink-0 pt-0.5 uppercase tracking-wide">{label}</span>
            <span className="text-xs text-gray-600 break-all leading-relaxed">{value}</span>
        </div>
    );
}

// ── Main export ───────────────────────────────────────────────────────────────

export function AuditTimeline({ events, loading, actions }: AuditTimelineProps) {
    const [filterCat, setFilterCat] = useState('all');

    const filtered = filterCat === 'all'
        ? events
        : events.filter(e => CATEGORIES[filterCat]?.includes(e.event_type) ?? true);

    // Count per category for pills
    const catCounts: Record<string, number> = { all: events.length };
    for (const [key, types] of Object.entries(CATEGORIES)) {
        catCounts[key] = events.filter(e => types.includes(e.event_type)).length;
    }

    // Group events by date
    type Section = { dateLabel: string; events: AuditEvent[] };
    const sections: Section[] = [];
    let currentKey = '';
    for (const e of filtered) {
        const key = getISODateKey(e.created_at);
        if (key !== currentKey) {
            currentKey = key;
            sections.push({ dateLabel: formatDateLabel(e.created_at), events: [e] });
        } else {
            sections[sections.length - 1].events.push(e);
        }
    }

    return (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-card flex flex-col" style={{ maxHeight: '80vh' }}>
            {/* ── Sticky header ────────────────────────────────────────────── */}
            <div className="px-5 pt-5 pb-3 border-b border-gray-50 flex-shrink-0">
                <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                        <h2 className="font-semibold text-gray-900 text-sm">Audit Trail</h2>
                        {!loading && (
                            <span className="text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full font-medium">
                                {events.length}
                            </span>
                        )}
                    </div>
                    <div className="flex items-center gap-2">
                        {!loading && events.length > 1 && (
                            <span className="text-[11px] text-gray-400 hidden sm:block">
                                {formatDateLabel(events[0].created_at)} – {formatDateLabel(events[events.length - 1].created_at)}
                            </span>
                        )}
                        {actions}
                    </div>
                </div>

                {/* Category filter pills */}
                {!loading && events.length > 0 && (
                    <div className="flex gap-1.5 flex-wrap">
                        {CAT_LABELS.map(([key, label]) => {
                            const count = catCounts[key] ?? 0;
                            const isActive = filterCat === key;
                            return (
                                <button
                                    key={key}
                                    onClick={() => setFilterCat(key)}
                                    className={`flex items-center gap-1 text-xs px-2.5 py-1 rounded-full transition-all duration-150 font-medium ${
                                        isActive
                                            ? 'bg-brand-600 text-white shadow-sm'
                                            : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                                    }`}
                                >
                                    {label}
                                    {count > 0 && (
                                        <span className={`text-[10px] px-1 rounded-full ${isActive ? 'bg-brand-700 text-white' : 'bg-gray-200 text-gray-500'}`}>
                                            {count}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* ── Scrollable event list ─────────────────────────────────── */}
            <div className="flex-1 overflow-y-auto px-5 py-4 min-h-0">
                {/* Loading skeleton */}
                {loading && (
                    <div className="space-y-0">
                        <SkeletonRow isLast={false} />
                        <SkeletonRow isLast={false} />
                        <SkeletonRow isLast={true} />
                    </div>
                )}

                {/* Empty states */}
                {!loading && events.length === 0 && (
                    <div className="flex flex-col items-center justify-center py-12 text-center">
                        <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center mb-3">
                            <svg className="w-6 h-6 text-gray-300" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                            </svg>
                        </div>
                        <p className="text-sm text-gray-400 font-medium">No events yet</p>
                        <p className="text-xs text-gray-300 mt-1">Activity will appear here as the envelope progresses</p>
                    </div>
                )}

                {!loading && events.length > 0 && filtered.length === 0 && (
                    <div className="flex flex-col items-center justify-center py-12 text-center">
                        <p className="text-sm text-gray-400 font-medium">No events in this category</p>
                        <button onClick={() => setFilterCat('all')} className="text-xs text-brand-600 mt-2 hover:underline">
                            Show all events
                        </button>
                    </div>
                )}

                {/* Grouped timeline */}
                {!loading && filtered.length > 0 && (
                    <div>
                        {sections.map((section, si) => {
                            const allEvents = sections.flatMap(s => s.events);
                            return (
                                <div key={section.dateLabel}>
                                    {si > 0 && <DateSeparator label={section.dateLabel} />}
                                    {si === 0 && (
                                        <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide mb-3">
                                            {section.dateLabel}
                                        </p>
                                    )}
                                    {section.events.map((event) => {
                                        const globalIdx = allEvents.indexOf(event);
                                        const isLast = globalIdx === allEvents.length - 1;
                                        return (
                                            <TimelineRow key={event.id} event={event} isLast={isLast} />
                                        );
                                    })}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
