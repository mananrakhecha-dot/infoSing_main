import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import Draggable from 'react-draggable';
import { Document, Page, pdfjs } from 'react-pdf';
import { envelopeApi, SignatureField } from '../api/envelopes';
import { Layout } from '../components/Layout';
import { useAuth } from '../hooks/useAuth';
import toast from 'react-hot-toast';

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

type WizardStep = 'upload' | 'recipients' | 'fields' | 'review';

interface RecipientForm {
  email: string;
  full_name: string;
  order_index: number;
  auth_required: 'SES' | 'AES';
  recipient_type: 'SIGNER' | 'CC';
}

type FieldType =
  | 'signature' | 'initials' | 'date' | 'text'
  | 'name' | 'email' | 'company' | 'title'
  | 'number' | 'checkbox' | 'dropdown' | 'radio' | 'timestamp'
  | 'note' | 'drawing';

interface FieldOnPage {
  id: string;
  field_type: FieldType;
  recipient_index: number;
  x: number;
  y: number;
  width: number;
  height: number;
  page_number: number;
  preview_data?: string | null;
}

// Config: icon path, label, default size, colour hint
const FIELD_CONFIG: Record<FieldType, { label: string; icon: string; w: number; h: number }> = {
  signature:  { label: 'Sign',        icon: 'M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z', w: 20, h: 6 },
  initials:   { label: 'Initial',     icon: 'M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129', w: 12, h: 5 },
  date:       { label: 'Date',        icon: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z', w: 16, h: 5 },
  timestamp:  { label: 'Timestamp',   icon: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z', w: 20, h: 5 },
  name:       { label: 'Name',        icon: 'M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z', w: 18, h: 5 },
  email:      { label: 'Email',       icon: 'M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z', w: 22, h: 5 },
  company:    { label: 'Company',     icon: 'M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4', w: 22, h: 5 },
  title:      { label: 'Title',       icon: 'M10 6H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V8a2 2 0 00-2-2h-5m-4 0V5a2 2 0 114 0v1m-4 0a2 2 0 104 0', w: 18, h: 5 },
  text:       { label: 'Text',        icon: 'M4 6h16M4 12h16M4 18h7', w: 18, h: 5 },
  number:     { label: 'Number',      icon: 'M7 20l4-16m2 16l4-16M6 9h14M4 15h14', w: 12, h: 5 },
  checkbox:   { label: 'Checkbox',    icon: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z', w: 6, h: 6 },
  dropdown:   { label: 'Dropdown',    icon: 'M8 9l4-4 4 4m0 6l-4 4-4-4', w: 18, h: 5 },
  radio:      { label: 'Radio',       icon: 'M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z', w: 6, h: 6 },
  note:       { label: 'Note',        icon: 'M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z', w: 16, h: 6 },
  drawing:    { label: 'Drawing',     icon: 'M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z', w: 20, h: 6 },
};

// Which field types are contact-info auto-fills
const CONTACT_FIELD_MAP: Partial<Record<FieldType, keyof RecipientForm>> = {
  name: 'full_name', email: 'email',
};

const FIELD_COLORS = [
  'border-blue-400 bg-blue-50 text-blue-700',
  'border-purple-400 bg-purple-50 text-purple-700',
  'border-orange-400 bg-orange-50 text-orange-700',
  'border-pink-400 bg-pink-50 text-pink-700',
];

const RECIPIENT_BADGE_COLORS = [
  'bg-blue-100 text-blue-700 border-blue-300',
  'bg-purple-100 text-purple-700 border-purple-300',
  'bg-orange-100 text-orange-700 border-orange-300',
  'bg-pink-100 text-pink-700 border-pink-300',
];

export function NewEnvelope() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const resumeId = searchParams.get('resume');
  const [step, setStep] = useState<WizardStep>('upload');
  const [resumeLoading, setResumeLoading] = useState(!!resumeId);

  // No identity gate — any authenticated user can create and send envelopes
  const [loading, setLoading] = useState(false);

  // Upload step
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [shareWithTeam, setShareWithTeam] = useState(false);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [envelopeId, setEnvelopeId] = useState('');
  const [documentId, setDocumentId] = useState('');
  const [pageCount, setPageCount] = useState(0);
  const [previewPageCount, setPreviewPageCount] = useState(0);
  const [pdfPageWidth, setPdfPageWidth] = useState(600);
  const [docDisplayName, setDocDisplayName] = useState('');
  const [docMenuOpen, setDocMenuOpen] = useState(false);
  const [docViewOpen, setDocViewOpen] = useState(false);
  const [docBlobUrl, setDocBlobUrl] = useState<string | null>(null);
  const [docRenaming, setDocRenaming] = useState(false);
  const [docRenameValue, setDocRenameValue] = useState('');

  useEffect(() => {
    const measure = () => {
      if (pageRef.current) setPdfPageWidth(pageRef.current.clientWidth - 4);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  // Recipients step
  const [recipients, setRecipients] = useState<RecipientForm[]>([
    { email: '', full_name: '', order_index: 1, auth_required: 'SES', recipient_type: 'SIGNER' }
  ]);
  const [signingOrderEnabled, setSigningOrderEnabled] = useState(false);
  const [draftOrders, setDraftOrders] = useState<Record<number, string>>({});

  const reorderByNumber = (fromIdx: number, toNumber: number) => {
    const toIdx = Math.max(0, Math.min(recipients.length - 1, toNumber - 1));
    if (toIdx === fromIdx) return;
    setRecipients(rs => {
      const next = [...rs];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next.map((r, i) => ({ ...r, order_index: i + 1 }));
    });
  };

  // Signing deadline (review step)
  const [deadline, setDeadline] = useState('');

  // Field resize state
  const [resizing, setResizing] = useState<{
    id: string; startX: number; startY: number; startW: number; startH: number;
  } | null>(null);

  useEffect(() => {
    if (!resizing) return;
    const onMove = (e: MouseEvent) => {
      if (!pageRef.current) return;
      const pW = pageRef.current.clientWidth || 600;
      const pH = pageRef.current.scrollHeight || 800;
      const dx = ((e.clientX - resizing.startX) / pW) * 100;
      const dy = ((e.clientY - resizing.startY) / pH) * 100;
      setFields(fs => fs.map(f =>
        f.id === resizing.id
          ? { ...f, width: Math.max(5, resizing.startW + dx), height: Math.max(2, resizing.startH + dy) }
          : f
      ));
    };
    const onUp = () => setResizing(null);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [resizing]);

  // Fields step
  const [fields, setFields] = useState<FieldOnPage[]>([]);
  const [activeFieldType, setActiveFieldType] = useState<FieldType>('signature');
  const [activeRecipient, setActiveRecipient] = useState(0);
  const [activePage, setActivePage] = useState(1);
  const pageRef = useRef<HTMLDivElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  // Cursor-follow placement state: when not null, a ghost placeholder follows the mouse
  const [pendingPlacement, setPendingPlacement] = useState<{ type: FieldType; cursorX: number; cursorY: number } | null>(null);

  // Signature capture modal — NOT used by sender; only for recipient in SigningCeremony
  const [captureModalOpen] = useState(false);
  const pendingFieldRef = useRef<Omit<FieldOnPage, 'preview_data'> | null>(null);
  const handleCaptureConfirm = useCallback((_base64: string) => {}, []);
  const handleCaptureCancel = useCallback(() => {}, []);

  // ── FIX 1: Compute which recipients have no fields assigned ──────────────
  const recipientsWithNoFields = recipients
    .map((r, i) => ({ index: i, name: r.full_name || `Recipient ${i + 1}`, type: r.recipient_type }))
    .filter(r => r.type !== 'CC' && !fields.some(f => f.recipient_index === r.index));

  // Close doc action menu when clicking outside
  useEffect(() => {
    if (!docMenuOpen) return;
    const close = () => setDocMenuOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [docMenuOpen]);

  const handleDocDownload = () => {
    if (!pdfFile) return;
    setDocMenuOpen(false);
    const url = URL.createObjectURL(pdfFile);
    const a = document.createElement('a');
    a.href = url;
    a.download = docDisplayName || pdfFile.name;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Resume draft when ?resume=<id> is present
  useEffect(() => {
    if (!resumeId) return;
    let cancelled = false;
    (async () => {
      try {
        const { data } = await envelopeApi.get(resumeId);
        if (cancelled) return;
        setEnvelopeId(data.id);
        setSubject(data.subject);
        setMessage(data.message || '');
        const doc = data.documents[0];
        const fileName = doc?.file_name || 'document.pdf';
        if (doc) {
          setDocumentId(doc.id);
          setPageCount(doc.page_count);
          setDocDisplayName(fileName);
        }
        if (data.recipients.length > 0) {
          setRecipients(data.recipients.map(r => ({
            email: r.user_email,
            full_name: r.full_name,
            order_index: r.order_index,
            auth_required: r.auth_required,
            recipient_type: (r.recipient_type as 'SIGNER' | 'CC') || 'SIGNER',
          })));
          setStep('review');
        } else {
          setStep('recipients');
        }
        // Fetch the PDF so the fields editor can render it
        try {
          const pdfRes = await envelopeApi.downloadPdf(resumeId);
          if (!cancelled) {
            const blob = new Blob([pdfRes.data], { type: 'application/pdf' });
            setPdfFile(new File([blob], fileName, { type: 'application/pdf' }));
          }
        } catch { /* fields editor shows blank canvas if PDF unavailable */ }
      } catch {
        if (!cancelled) { toast.error('Failed to load draft'); navigate('/dashboard'); }
      } finally {
        if (!cancelled) setResumeLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [resumeId, navigate]);

  // Upload + create envelope
  const handleUpload = async () => {
    if (!pdfFile || !subject) { toast.error('Subject and PDF required'); return; }
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append('document', pdfFile);
      fd.append('subject', subject);
      fd.append('message', message);
      fd.append('share_with_team', String(shareWithTeam));
      const res = await envelopeApi.create(fd);
      setEnvelopeId(res.data.envelopeId);
      setDocumentId(res.data.documentId);
      setPageCount(res.data.pageCount);
      toast.success('Document uploaded');
      setStep('recipients');
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Upload failed');
    } finally { setLoading(false); }
  };

  // Save recipients
  const handleSaveRecipients = async () => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    for (const r of recipients) {
      if (!r.email || !r.full_name) { toast.error('All recipient fields required'); return; }
      if (!emailRegex.test(r.email)) { toast.error(`Invalid email address: ${r.email}`); return; }
    }
    setLoading(true);
    try {
      await envelopeApi.updateRecipients(envelopeId, recipients);
      toast.success('Recipients saved');
      setStep('fields');
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to save recipients');
    } finally { setLoading(false); }
  };

  // Activate cursor-follow placement mode — ghost placeholder follows mouse until click
  const addField = useCallback((overrideType?: FieldType) => {
    const fieldType = overrideType ?? activeFieldType;
    setActiveFieldType(fieldType);
    setPendingPlacement({ type: fieldType, cursorX: 0, cursorY: 0 });
  }, [activeFieldType]);

  // Drop field at the clicked position on the PDF canvas
  const dropField = useCallback((x: number, y: number) => {
    if (!pendingPlacement) return;
    const fieldType = pendingPlacement.type;
    const cfg = FIELD_CONFIG[fieldType];
    const base: FieldOnPage = {
      id: `field-${Date.now()}`,
      field_type: fieldType,
      recipient_index: activeRecipient,
      x,
      y,
      width: cfg.w,
      height: cfg.h,
      page_number: activePage,
      preview_data: null,
    };
    const contactKey = CONTACT_FIELD_MAP[fieldType];
    if (contactKey) {
      base.preview_data = (recipients[activeRecipient]?.[contactKey] as string) || null;
    } else if (fieldType === 'date' || fieldType === 'timestamp') {
      base.preview_data = new Date().toLocaleDateString('en-IN');
    }
    setFields(f => [...f, base]);
    setPendingPlacement(null);
    if (recipients.length > 1) {
      setActiveRecipient(prev => (prev + 1) % recipients.length);
    }
  }, [pendingPlacement, activeRecipient, activePage, recipients]);

  // Save fields — FIX 1: Block if any recipient has no fields
  const handleSaveFields = async () => {
    if (fields.length === 0) { toast.error('Add at least one signature field'); return; }

    // Block if any recipient has zero fields assigned
    if (recipientsWithNoFields.length > 0) {
      const names = recipientsWithNoFields.map(r => r.name).join(', ');
      toast.error(`These recipients have no fields assigned: ${names}. Every recipient needs at least one field.`);
      return;
    }

    setLoading(true);
    try {
      const detail = await envelopeApi.get(envelopeId);
      for (const f of fields) {
        if (!detail.data.recipients[f.recipient_index]?.id) {
          toast.error('Recipient data out of sync — please go back and re-save your recipients.');
          return;
        }
      }
      const fieldPayload: SignatureField[] = fields.map(f => ({
        envelope_document_id: documentId,
        recipient_id: detail.data.recipients[f.recipient_index]!.id,
        page_number: f.page_number,
        x: f.x,
        y: f.y,
        width: f.width,
        height: f.height,
        field_type: (['signature','initials','date','text'].includes(f.field_type)
          ? f.field_type
          : 'text') as 'signature' | 'initials' | 'date' | 'text',
        preview_data: f.preview_data ?? null,
      }));
      await envelopeApi.saveFields(envelopeId, fieldPayload);
      toast.success('Fields saved');
      setStep('review');
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to save fields');
    } finally { setLoading(false); }
  };

  // Send envelope
  const handleSend = async () => {
    setLoading(true);
    try {
      await envelopeApi.send(envelopeId, deadline ? new Date(deadline).toISOString() : undefined);
      toast.success('Envelope sent! Recipients will receive signing invitations.');
      navigate(`/envelopes/${envelopeId}`);
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to send envelope');
    } finally { setLoading(false); }
  };

  const steps: { id: WizardStep; label: string }[] = [
    { id: 'upload', label: 'Upload' },
    { id: 'recipients', label: 'Recipients' },
    { id: 'fields', label: 'Place Fields' },
    { id: 'review', label: 'Review & Send' },
  ];

  // Loading screen while fetching draft data
  if (resumeLoading) {
    return (
      <Layout noSidebar>
        <div className="max-w-3xl mx-auto flex items-center justify-center py-32">
          <div className="text-center">
            <div className="w-8 h-8 border-[3px] border-brand-200 border-t-brand-600 rounded-full animate-spin mx-auto mb-3"/>
            <p className="text-sm font-medium text-gray-500">Loading your draft…</p>
          </div>
        </div>
      </Layout>
    );
  }

  // ── Step 3: full-screen editor — renders OUTSIDE Layout ──────────────────
  if (step === 'fields') {
    return (
      <>
        <div className="fixed inset-0 z-50 flex flex-col bg-gray-50" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>

          {/* Top bar */}
          <div className="h-12 bg-white border-b border-gray-100 shadow-card flex items-center justify-between px-4 flex-shrink-0">
            <div className="flex items-center gap-1.5 text-xs text-gray-400">
              <span className="hover:text-gray-600 cursor-pointer" onClick={() => setStep('recipients')}>Set up envelope</span>
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7"/></svg>
              <span className="text-gray-800 font-medium">Add fields</span>
            </div>
            <div className="flex items-center gap-1">
              {[
                { title: 'Undo', d: 'M9 15L3 9m0 0l6-6M3 9h12a6 6 0 010 12h-3' },
                { title: 'Redo', d: 'M15 15l6-6m0 0l-6-6m6 6H9a6 6 0 000 12h3' },
              ].map(({ title, d }) => (
                <button key={title} title={title} className="w-7 h-7 rounded-lg border border-gray-100 bg-white flex items-center justify-center text-gray-400 hover:bg-gray-50 transition-colors">
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d={d}/></svg>
                </button>
              ))}
              <div className="w-px h-5 bg-gray-100 mx-1" />
              <div className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-gray-100 bg-white text-xs text-gray-600">
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M20 12H4"/></svg>
                100%
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4"/></svg>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-medium text-gray-600 hover:bg-gray-50 transition-colors" onClick={() => setStep('recipients')}>← Back</button>
              <button
                className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors ${fields.length === 0 || recipientsWithNoFields.length > 0 ? 'bg-gray-100 text-gray-400 cursor-not-allowed' : 'bg-brand-600 text-white hover:bg-brand-700'}`}
                onClick={handleSaveFields} disabled={loading || fields.length === 0 || recipientsWithNoFields.length > 0}>
                {loading ? 'Saving…' : 'Save & Review →'}
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex flex-1 overflow-hidden">

            {/* Left panel */}
            <div className="w-64 flex-shrink-0 bg-white border-r border-gray-100 flex flex-col overflow-hidden">
              <div className="px-3 pt-3 pb-2 border-b border-gray-100">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-semibold text-gray-800">Fields</span>
                  <div className="relative">
                    <svg className="w-3.5 h-3.5 text-gray-300 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><circle cx="11" cy="11" r="8"/><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35"/></svg>
                    <input className="w-32 pl-6 pr-2 py-1 text-xs border border-gray-100 rounded-lg bg-gray-50 focus:outline-none focus:border-brand-300 focus:bg-white text-gray-700" placeholder="Search fields…" />
                  </div>
                </div>
                <div className="relative">
                  <select className="w-full appearance-none pl-8 pr-7 py-2 rounded-lg text-xs font-semibold border cursor-pointer focus:outline-none transition-colors bg-green-50 border-green-300 text-green-700"
                    value={activeRecipient} onChange={e => setActiveRecipient(Number(e.target.value))}>
                    {recipients.map((r, i) => <option key={i} value={i}>{r.full_name || `Recipient ${i + 1}`}</option>)}
                  </select>
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-green-500 pointer-events-none" />
                  <svg className="w-3 h-3 text-green-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7"/></svg>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto py-1">
                {/* Signature */}
                {/* Render all field category sections from FIELD_CONFIG */}
                {([
                  { label: 'Signature',     types: ['signature','initials','date','timestamp'] as FieldType[] },
                  { label: 'Contact info',  types: ['name','email','company','title'] as FieldType[] },
                  { label: 'Inputs',        types: ['text','number','checkbox','dropdown','radio'] as FieldType[] },
                  { label: 'Other',         types: ['note','drawing'] as FieldType[] },
                ] as { label: string; types: FieldType[] }[]).map((section, si) => (
                  <React.Fragment key={section.label}>
                    {si > 0 && <div className="h-px bg-gray-50 mx-3" />}
                    <p className="text-[9px] font-semibold text-gray-400 uppercase tracking-widest px-3 pt-3 pb-1.5">{section.label}</p>
                    <div className="grid grid-cols-2 gap-1 px-2 pb-2">
                      {section.types.map(type => {
                        const cfg = FIELD_CONFIG[type];
                        const isActive = activeFieldType === type;
                        return (
                          <button key={type}
                            onClick={() => { setActiveFieldType(type); addField(type); }}
                            className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg border text-[11px] font-medium transition-all ${isActive ? 'bg-green-50 border-green-300 text-green-700' : 'bg-white border-gray-100 text-gray-600 hover:bg-gray-50 hover:border-gray-200 hover:text-gray-700'}`}>
                            <svg className={`w-3.5 h-3.5 flex-shrink-0 ${isActive ? 'text-green-600' : 'text-gray-400'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                              <path strokeLinecap="round" strokeLinejoin="round" d={cfg.icon}/>
                            </svg>
                            {cfg.label}
                          </button>
                        );
                      })}
                    </div>
                  </React.Fragment>
                ))}

                {/* Placed fields */}
                {fields.length > 0 && (
                  <>
                    <div className="h-px bg-gray-50 mx-3" />
                    <div className="flex items-center justify-between px-3 pt-3 pb-1.5">
                      <p className="text-[9px] font-semibold text-gray-400 uppercase tracking-widest">Placed fields</p>
                      <span className="text-[9px] font-semibold text-gray-400 bg-gray-100 rounded-full px-2 py-0.5">{fields.length}</span>
                    </div>
                    <div className="px-2 pb-3 space-y-1">
                      {fields.map(f => {
                        const dotColors = ['bg-blue-400','bg-purple-400','bg-orange-400','bg-pink-400'];
                        return (
                          <div key={f.id} className="flex items-center gap-2 px-2.5 py-2 rounded-lg border border-gray-100 bg-white group">
                            <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${dotColors[f.recipient_index % dotColors.length]}`} />
                            <span className="flex-1 text-[11px] text-gray-600 capitalize truncate">{f.field_type} — p.{f.page_number}</span>
                            <span className="text-[10px] text-gray-400 truncate max-w-[50px]">{recipients[f.recipient_index]?.full_name?.split(' ')[0]}</span>
                            <button onClick={() => setFields(fs => fs.filter(x => x.id !== f.id))}
                              className="opacity-0 group-hover:opacity-100 text-gray-300 hover:text-red-400 transition-all ml-1">
                              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>

              {/* Panel footer */}
              {pendingPlacement && (
                <div className="px-3 py-2 bg-green-50 border-t border-green-100 flex items-center justify-between flex-shrink-0">
                  <span className="text-[11px] text-green-700 font-medium">Click on the document to place</span>
                  <button onClick={() => setPendingPlacement(null)} className="text-[11px] text-green-600 hover:text-red-500 font-medium transition-colors">✕ Cancel</button>
                </div>
              )}
              <div className="p-2.5 border-t border-gray-100 flex gap-2 flex-shrink-0">
                <button className="flex-1 py-2 rounded-lg border border-gray-100 bg-white text-xs font-medium text-gray-500 hover:bg-gray-50 transition-colors" onClick={() => setStep('recipients')}>← Back</button>
                <button
                  className={`flex-[2] py-2 rounded-lg text-xs font-semibold transition-colors ${fields.length === 0 || recipientsWithNoFields.length > 0 ? 'bg-gray-100 text-gray-400 cursor-not-allowed' : 'bg-brand-600 text-white hover:bg-brand-700'}`}
                  onClick={handleSaveFields} disabled={loading || fields.length === 0 || recipientsWithNoFields.length > 0}>
                  {loading ? 'Saving…' : 'Save & Review →'}
                </button>
              </div>
            </div>

            {/* PDF canvas */}
            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="h-10 bg-white border-b border-gray-100 flex items-center gap-3 px-4 flex-shrink-0">
                <span className="text-xs text-gray-400 truncate">{pdfFile?.name || 'document.pdf'}</span>
                <div className="w-px h-4 bg-gray-100" />
                <span className="text-xs text-gray-400">{pageCount} page{pageCount !== 1 ? 's' : ''}</span>
                <div className="ml-auto flex gap-1">
                  {Array.from({ length: pageCount }, (_, i) => (
                    <button key={i + 1} onClick={() => setActivePage(i + 1)}
                      className={`px-2.5 py-0.5 rounded-md text-[11px] font-medium border transition-colors ${activePage === i + 1 ? 'bg-green-50 border-green-300 text-green-700' : 'bg-white border-gray-100 text-gray-400 hover:border-gray-200'}`}>
                      Page {i + 1}
                    </button>
                  ))}
                </div>
              </div>
              <div
                className={`flex-1 overflow-auto bg-gray-100 flex justify-center py-6 ${pendingPlacement ? 'cursor-crosshair' : ''}`}
                onKeyDown={e => { if (e.key === 'Escape') setPendingPlacement(null); }}
                tabIndex={-1}
              >
                <div
                  ref={pageRef}
                  className="relative bg-white shadow-md"
                  style={{ width: `${pdfPageWidth}px`, minHeight: '800px' }}
                  onMouseMove={e => {
                    if (!pendingPlacement || !pageRef.current) return;
                    const rect = pageRef.current.getBoundingClientRect();
                    const x = ((e.clientX - rect.left) / rect.width) * 100;
                    const y = ((e.clientY - rect.top) / rect.height) * 100;
                    setPendingPlacement(p => p ? { ...p, cursorX: x, cursorY: y } : null);
                  }}
                  onClick={e => {
                    if (resizing) return;
                    if (!pendingPlacement || !pageRef.current) return;
                    e.stopPropagation();
                    const rect = pageRef.current.getBoundingClientRect();
                    const cfg = FIELD_CONFIG[pendingPlacement.type];
                    const x = Math.max(0, Math.min(100 - cfg.w, ((e.clientX - rect.left) / rect.width) * 100 - cfg.w / 2));
                    const y = Math.max(0, Math.min(100 - cfg.h, ((e.clientY - rect.top) / rect.height) * 100 - cfg.h / 2));
                    dropField(x, y);
                  }}
                >
                  {pdfFile ? (
                    <Document file={pdfFile}
                      loading={<div className="flex items-center justify-center" style={{ height: '800px' }}><div className="w-8 h-8 border-[3px] border-brand-200 border-t-brand-600 rounded-full animate-spin"/></div>}
                      error={<div className="flex items-center justify-center text-red-400 text-sm" style={{ height: '800px' }}>Failed to load PDF</div>}>
                      <Page pageNumber={activePage} width={pdfPageWidth} renderTextLayer={false} renderAnnotationLayer={false}/>
                    </Document>
                  ) : (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <div className="text-center text-gray-300">
                        <svg className="w-12 h-12 mx-auto mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}><path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z"/></svg>
                        <p className="text-sm">Page {activePage} of {pageCount}</p>
                      </div>
                    </div>
                  )}
                  <div className="absolute inset-0 pointer-events-none">
                    {fields.filter(f => f.page_number === activePage).map(field => {
                      const cfg = FIELD_CONFIG[field.field_type] ?? FIELD_CONFIG.text;
                      const isSig = field.field_type === 'signature';
                      const isInitial = field.field_type === 'initials';
                      const autoText = field.preview_data && !isSig && !isInitial ? field.preview_data : null;
                      const recip = recipients[field.recipient_index];
                      const borderColor = isSig || isInitial
                        ? ['border-blue-400','border-purple-400','border-orange-400','border-pink-400'][field.recipient_index % 4]
                        : FIELD_COLORS[field.recipient_index % FIELD_COLORS.length];

                      return (
                        <Draggable key={field.id} bounds="parent"
                          position={{ x: (field.x / 100) * (pageRef.current?.clientWidth || 600), y: (field.y / 100) * (pageRef.current?.clientHeight || 800) }}
                          onStop={(_, data) => {
                            const pW = pageRef.current?.clientWidth || 600;
                            const pH = pageRef.current?.clientHeight || 800;
                            setFields(fs => fs.map(f => f.id === field.id ? { ...f, x: (data.x / pW) * 100, y: (data.y / pH) * 100 } : f));
                          }}>
                          <div
                            className={`absolute cursor-move select-none pointer-events-auto rounded-sm ${isSig || isInitial ? '' : 'border-2 ' + FIELD_COLORS[field.recipient_index % FIELD_COLORS.length]}`}
                            style={{
                              width: `${field.width}%`,
                              height: `${field.height}%`,
                              minWidth: isSig ? '80px' : isInitial ? '60px' : '56px',
                              minHeight: isSig ? '32px' : '24px',
                              ...(isSig || isInitial ? {
                                background: 'rgba(22,163,74,0.07)',
                                border: '1.5px solid #16a34a',
                              } : {}),
                            }}>
                            <div className="relative w-full h-full flex flex-col items-center justify-center overflow-hidden">
                              {/* Delete button */}
                              <button
                                className="absolute -top-2 -right-2 w-4 h-4 rounded-full bg-red-500 flex items-center justify-center z-10"
                                onClick={e => { e.stopPropagation(); setFields(fs => fs.filter(f => f.id !== field.id)); }}>
                                <svg className="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
                              </button>

                              {/* Signature placeholder — DocuSign style */}
                              {isSig && (
                                <div className="flex flex-col items-center justify-center w-full h-full px-1.5">
                                  <svg className="w-3.5 h-3.5 text-green-600 mb-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"/></svg>
                                  <span className="font-semibold text-green-700 text-center leading-none" style={{ fontSize: '8px' }}>Sign Here</span>
                                  <span className="text-green-500 text-center leading-none mt-0.5" style={{ fontSize: '7px' }}>{recip?.full_name?.split(' ')[0] || `R${field.recipient_index + 1}`}</span>
                                </div>
                              )}

                              {/* Initials placeholder */}
                              {isInitial && (
                                <div className="flex flex-col items-center justify-center w-full h-full px-1">
                                  <svg className="w-3 h-3 text-green-600 mb-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129"/></svg>
                                  <span className="font-semibold text-green-700 text-center leading-none" style={{ fontSize: '8px' }}>Initial Here</span>
                                  <span className="text-green-500 text-center leading-none mt-0.5" style={{ fontSize: '7px' }}>{recip?.full_name?.split(' ')[0] || `R${field.recipient_index + 1}`}</span>
                                </div>
                              )}

                              {/* Other fields — auto-fill text or icon+label */}
                              {!isSig && !isInitial && (
                                <div className="flex flex-col items-center justify-center w-full h-full px-1.5 gap-0.5">
                                  {autoText ? (
                                    <span className="text-center leading-tight font-medium truncate w-full" style={{ fontSize: '8px' }}>{autoText}</span>
                                  ) : (
                                    <>
                                      <svg className="w-3 h-3 opacity-50 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d={cfg.icon}/></svg>
                                      <span className="font-semibold truncate w-full text-center" style={{ fontSize: '8px' }}>{cfg.label}</span>
                                    </>
                                  )}
                                  <span className="opacity-40 truncate w-full text-center" style={{ fontSize: '7px' }}>{recip?.full_name?.split(' ')[0] || `R${field.recipient_index + 1}`}</span>
                                </div>
                              )}

                              {/* Resize handle */}
                              <div
                                className="absolute bottom-0 right-0 w-3 h-3 cursor-se-resize z-10 rounded-tl-sm"
                                style={{ background: isSig || isInitial ? 'rgba(22,163,74,0.5)' : 'rgba(59,130,246,0.5)' }}
                                onMouseDown={e => {
                                  e.stopPropagation();
                                  e.preventDefault();
                                  setResizing({ id: field.id, startX: e.clientX, startY: e.clientY, startW: field.width, startH: field.height });
                                }}
                              />
                            </div>
                          </div>
                        </Draggable>
                      );
                    })}
                  </div>

                  {/* Ghost placeholder — follows cursor in placement mode */}
                  {pendingPlacement && (() => {
                    const cfg = FIELD_CONFIG[pendingPlacement.type];
                    const isSig = pendingPlacement.type === 'signature';
                    const isInit = pendingPlacement.type === 'initials';
                    return (
                      <div
                        className="absolute pointer-events-none rounded-sm z-20 opacity-80"
                        style={{
                          left: `${pendingPlacement.cursorX - cfg.w / 2}%`,
                          top: `${pendingPlacement.cursorY - cfg.h / 2}%`,
                          width: `${cfg.w}%`,
                          height: `${cfg.h}%`,
                          minWidth: isSig ? '80px' : '56px',
                          minHeight: '24px',
                          background: 'rgba(22,163,74,0.10)',
                          border: '1.5px dashed #16a34a',
                        }}
                      >
                        <div className="w-full h-full flex flex-col items-center justify-center">
                          <svg className="w-3.5 h-3.5 text-green-600 mb-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                            <path strokeLinecap="round" strokeLinejoin="round" d={cfg.icon}/>
                          </svg>
                          <span className="font-semibold text-green-700 text-center" style={{ fontSize: '8px' }}>
                            {isSig ? 'Sign Here' : isInit ? 'Initial Here' : cfg.label}
                          </span>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            </div>

            {/* Right thumbnail strip */}
            <div className="w-20 flex-shrink-0 bg-white border-l border-gray-100 flex flex-col items-center py-3 gap-3 overflow-y-auto">
              <span className="text-[9px] font-semibold text-gray-300 uppercase tracking-widest">Pages</span>
              {Array.from({ length: Math.max(pageCount, 1) }, (_, i) => (
                <button key={i + 1} onClick={() => setActivePage(i + 1)}
                  className={`w-14 rounded border transition-all ${activePage === i + 1 ? 'border-green-400 border-[1.5px]' : 'border-gray-100 hover:border-gray-200'}`}
                  style={{ minHeight: '72px' }}>
                  {pdfFile ? (
                    <Document file={pdfFile} loading={
                      <div className="p-1.5 space-y-0.5">
                        {[80, 60, 90, 70, 85, 55, 75].map((w, j) => (
                          <div key={j} className="h-1 rounded-sm bg-gray-100" style={{ width: `${w}%` }} />
                        ))}
                      </div>
                    }>
                      <Page pageNumber={i + 1} width={54} renderTextLayer={false} renderAnnotationLayer={false}/>
                    </Document>
                  ) : (
                    <div className="p-1.5 space-y-0.5">
                      {[80, 60, 90, 70, 85, 55, 75].map((w, j) => (
                        <div key={j} className="h-1 rounded-sm bg-gray-100" style={{ width: `${w}%` }} />
                      ))}
                    </div>
                  )}
                  <span className={`block text-center text-[9px] pb-1 font-medium ${activePage === i + 1 ? 'text-green-600' : 'text-gray-300'}`}>{i + 1}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

      </>
    );
  }

  return (
    <Layout noSidebar>
      <div className="max-w-3xl mx-auto fade-in-up">

        {/* ── Header + Step indicator ── */}
        <div className="mb-7">
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight mb-5">New Envelope</h1>
          <div className="flex items-center">
            {steps.map((s, i) => {
              const currentIdx = steps.findIndex(x => x.id === step);
              const done = currentIdx > i;
              const active = currentIdx === i;
              return (
                <React.Fragment key={s.id}>
                  <div className="flex flex-col items-center">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all duration-200 ${
                      done   ? 'bg-brand-600 text-white shadow-sm' :
                      active ? 'bg-brand-600 text-white shadow-md shadow-brand-200' :
                               'bg-white border-2 border-gray-200 text-gray-400'
                    }`}>
                      {done ? (
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
                      ) : i + 1}
                    </div>
                    <span className={`text-[10px] mt-1.5 font-semibold ${active ? 'text-brand-600' : done ? 'text-brand-500' : 'text-gray-400'}`}>{s.label}</span>
                  </div>
                  {i < steps.length - 1 && (
                    <div className={`flex-1 h-0.5 mx-2 mb-4 transition-colors duration-300 ${done ? 'bg-brand-500' : 'bg-gray-200'}`}/>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* ── Step 1: Upload ── */}
        {step === 'upload' && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-6 space-y-5">
            <div>
              <h2 className="font-semibold text-gray-900">Document Details</h2>
              <p className="text-xs text-gray-400 mt-0.5">Add a subject, optional message, then upload your PDF</p>
            </div>
            <div>
              <label className="label">Subject <span className="text-red-400">*</span></label>
              <input className="input" type="text" placeholder="e.g. Employment Agreement Q3 2024"
                value={subject} onChange={e => setSubject(e.target.value)}/>
            </div>
            <div>
              <label className="label">Message to Recipients <span className="text-gray-400 font-normal">(optional)</span></label>
              <textarea className="input min-h-[80px] resize-none" placeholder="Please review and sign the attached document at your earliest convenience."
                value={message} onChange={e => setMessage(e.target.value)}/>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="label !mb-0">PDF Document <span className="text-red-400">*</span></label>
                <span className="badge badge-gray">PDF · max 25 MB</span>
              </div>
              <input type="file" accept=".pdf,application/pdf" className="hidden" id="pdf-upload"
                ref={pdfInputRef}
                onChange={e => {
                  const f = e.target.files?.[0] || null;
                  setPdfFile(f);
                  setPreviewPageCount(0);
                  if (f) { setDocDisplayName(f.name); setDocMenuOpen(false); setDocRenaming(false); }
                }}/>
              {pdfFile ? (
                /* Two-column layout: thumbnail card on left, drop zone on right */
                <div className="flex gap-4 items-stretch min-h-[200px]">
                  {/* PDF thumbnail card */}
                  <div className="w-44 flex-shrink-0 border border-gray-200 rounded-xl bg-white shadow-sm flex flex-col">
                    <div className="flex-1 bg-gray-50 flex items-center justify-center overflow-hidden rounded-t-xl" style={{ minHeight: 148 }}>
                      <Document
                        file={pdfFile}
                        onLoadSuccess={({ numPages }) => setPreviewPageCount(numPages)}
                        loading={<div className="w-5 h-5 border-2 border-gray-200 border-t-gray-400 rounded-full animate-spin"/>}
                      >
                        <Page pageNumber={1} width={160} renderTextLayer={false} renderAnnotationLayer={false}/>
                      </Document>
                    </div>
                    <div className="px-3 py-2.5 border-t border-gray-100">
                      {docRenaming ? (
                        <input
                          autoFocus
                          className="text-xs font-semibold text-gray-800 w-full border border-brand-300 rounded px-1 py-0.5 outline-none focus:ring-1 focus:ring-brand-400"
                          value={docRenameValue}
                          onChange={e => setDocRenameValue(e.target.value)}
                          onBlur={() => {
                            const name = docRenameValue.trim() || docDisplayName || pdfFile?.name || '';
                            setDocDisplayName(name);
                            setSubject(name.replace(/\.pdf$/i, ''));
                            setDocRenaming(false);
                          }}
                          onKeyDown={e => {
                            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                            if (e.key === 'Escape') setDocRenaming(false);
                          }}
                        />
                      ) : (
                        <p className="text-xs font-semibold text-gray-800 truncate">{docDisplayName || pdfFile.name}</p>
                      )}
                      <div className="flex items-center justify-between mt-1">
                        <p className="text-[11px] text-gray-400">
                          {previewPageCount > 0 ? `${previewPageCount} page${previewPageCount !== 1 ? 's' : ''}` : '…'}
                        </p>
                        <div className="relative" onMouseDown={e => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => setDocMenuOpen(o => !o)}
                            className="w-6 h-6 flex items-center justify-center rounded hover:bg-gray-100 transition-colors text-gray-400 hover:text-gray-600"
                          >
                            <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                              <path d="M10 6a2 2 0 110-4 2 2 0 010 4zM10 12a2 2 0 110-4 2 2 0 010 4zM10 18a2 2 0 110-4 2 2 0 010 4z"/>
                            </svg>
                          </button>
                          {docMenuOpen && (
                            <div className="absolute left-0 bottom-full mb-1 z-20 w-44 bg-white border border-gray-100 rounded-xl shadow-lg py-1 text-left">
                              <button type="button"
                                onClick={() => { setDocMenuOpen(false); pdfInputRef.current?.click(); }}
                                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-gray-700 hover:bg-gray-50 transition-colors">
                                <svg className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>
                                Replace
                              </button>
                              <button type="button"
                                onClick={handleDocDownload}
                                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-gray-700 hover:bg-gray-50 transition-colors">
                                <svg className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
                                Download
                              </button>
                              <button type="button"
                                onClick={() => { setDocMenuOpen(false); setDocRenaming(true); setDocRenameValue(docDisplayName || pdfFile?.name || ''); }}
                                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-gray-700 hover:bg-gray-50 transition-colors">
                                <svg className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                                Rename
                              </button>
                              <button type="button"
                                onClick={() => { setDocMenuOpen(false); if (!pdfFile) return; const url = URL.createObjectURL(pdfFile); setDocBlobUrl(url); setDocViewOpen(true); }}
                                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-gray-700 hover:bg-gray-50 transition-colors">
                                <svg className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
                                View Document
                              </button>
                              <div className="h-px bg-gray-100 my-1"/>
                              <button type="button"
                                onClick={() => { setDocMenuOpen(false); setPdfFile(null); setPreviewPageCount(0); setDocDisplayName(''); }}
                                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-red-500 hover:bg-red-50 transition-colors">
                                <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                                Delete
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Drop zone — replace file */}
                  <label htmlFor="pdf-upload" className="flex-1 flex flex-col items-center justify-center border-2 border-dashed border-gray-200 rounded-xl cursor-pointer hover:border-brand-300 hover:bg-brand-50/20 transition-all">
                    <div className="w-12 h-12 bg-gray-100 rounded-xl flex items-center justify-center mb-3">
                      <svg className="w-6 h-6 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"/>
                      </svg>
                    </div>
                    <p className="text-sm text-gray-500 mb-3">Drop your files here or</p>
                    <span className="px-5 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-lg transition-colors pointer-events-none">
                      Upload
                    </span>
                  </label>
                </div>
              ) : (
                <label htmlFor="pdf-upload" className="flex flex-col items-center justify-center border-2 border-dashed border-gray-200 rounded-xl cursor-pointer transition-all duration-200 hover:border-brand-300 hover:bg-brand-50/30 min-h-[180px]">
                  <svg className="w-10 h-10 text-gray-300 mb-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"/>
                  </svg>
                  <p className="text-sm font-medium text-gray-600">Drop your PDF here or <span className="text-brand-600">browse</span></p>
                  <p className="text-xs text-gray-400 mt-1.5">Only PDF files accepted · Max 25 MB</p>
                </label>
              )}
            </div>
            <button className="btn-primary w-full justify-center" onClick={handleUpload} disabled={loading || !pdfFile || !subject}>
              {loading ? (
                <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"/>Uploading…</>
              ) : (
                <>Upload & Continue
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7"/></svg>
                </>
              )}
            </button>
          </div>
        )}

        {/* ── Step 2: Recipients ── */}
        {step === 'recipients' && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="font-semibold text-gray-900">Add Recipients</h2>
                <p className="text-xs text-gray-400 mt-0.5">SES = email verified; AES = phone OTP + ID required.</p>
              </div>
              {recipients.length > 1 && (
                <label className="flex items-center gap-2 cursor-pointer select-none mt-0.5">
                  <div className="relative">
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={signingOrderEnabled}
                      onChange={e => setSigningOrderEnabled(e.target.checked)}
                    />
                    <div className={`w-8 h-4 rounded-full transition-colors ${signingOrderEnabled ? 'bg-brand-600' : 'bg-gray-300'}`}/>
                    <div className={`absolute top-0.5 left-0.5 w-3 h-3 rounded-full bg-white shadow-sm transition-transform ${signingOrderEnabled ? 'translate-x-4' : ''}`}/>
                  </div>
                  <span className="text-xs font-semibold text-gray-700">Set signing order</span>
                </label>
              )}
            </div>
            {recipients.map((r, i) => {
              const borderColors = ['border-blue-200 bg-blue-50/30', 'border-purple-200 bg-purple-50/30', 'border-orange-200 bg-orange-50/30', 'border-pink-200 bg-pink-50/30'];
              return (
                <div key={i} className="flex items-start gap-3">
                  {/* Editable order number — only when signing order is enabled */}
                  {signingOrderEnabled && (
                    <div className="flex-shrink-0 pt-1" title="Click to set signing order">
                      <input
                        type="text"
                        inputMode="numeric"
                        className="w-10 h-10 border-2 border-gray-300 rounded-lg text-center text-sm font-bold text-gray-700 bg-white shadow-sm focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20 cursor-text transition-colors"
                        value={draftOrders[i] !== undefined ? draftOrders[i] : String(i + 1)}
                        onChange={e => setDraftOrders(d => ({ ...d, [i]: e.target.value }))}
                        onBlur={() => {
                          const raw = draftOrders[i];
                          if (raw !== undefined) {
                            const num = parseInt(raw, 10);
                            if (!isNaN(num) && num >= 1 && num <= recipients.length) {
                              reorderByNumber(i, num);
                            }
                            setDraftOrders(d => { const next = { ...d }; delete next[i]; return next; });
                          }
                        }}
                        onKeyDown={e => {
                          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                          if (e.key === 'Escape') {
                            setDraftOrders(d => { const next = { ...d }; delete next[i]; return next; });
                            (e.target as HTMLInputElement).blur();
                          }
                        }}
                      />
                    </div>
                  )}
                <div className={`flex-1 rounded-xl p-4 space-y-3 border-2 ${borderColors[i % borderColors.length]}`}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold border ${RECIPIENT_BADGE_COLORS[i % RECIPIENT_BADGE_COLORS.length]}`}>{i + 1}</span>
                      <span className="text-sm font-semibold text-gray-700">Recipient {i + 1}</span>
                      <button
                        type="button"
                        onClick={() => setRecipients(rs => rs.map((x, ri) => ri === i ? { ...x, recipient_type: x.recipient_type === 'CC' ? 'SIGNER' : 'CC' } : x))}
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border transition-colors ${r.recipient_type === 'CC' ? 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100' : 'bg-blue-50 text-blue-600 border-blue-200 hover:bg-blue-100'}`}>
                        {r.recipient_type === 'CC' ? 'CC Observer' : 'Signer'}
                      </button>
                    </div>
                    {recipients.length > 1 && (
                      <button className="text-xs text-red-400 hover:text-red-600 font-medium transition-colors"
                        onClick={() => {
                          setRecipients(rs => {
                            const next = rs.filter((_, ri) => ri !== i).map((r, idx) => ({ ...r, order_index: idx + 1 }));
                            if (next.length <= 1) setSigningOrderEnabled(false);
                            return next;
                          });
                        }}>Remove</button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="label">Full Name</label>
                      <input className="input" type="text" placeholder="Jane Doe"
                        value={r.full_name} onChange={e => setRecipients(rs => rs.map((x, ri) => ri === i ? { ...x, full_name: e.target.value } : x))}/>
                    </div>
                    <div>
                      <label className="label">Email</label>
                      <input className="input" type="email" placeholder="jane@example.com"
                        value={r.email} onChange={e => setRecipients(rs => rs.map((x, ri) => ri === i ? { ...x, email: e.target.value } : x))}/>
                    </div>
                  </div>
                  {r.recipient_type === 'SIGNER' && (
                    <div>
                      <label className="label">Auth Level</label>
                      <select className="input" value={r.auth_required}
                        onChange={e => setRecipients(rs => rs.map((x, ri) => ri === i ? { ...x, auth_required: e.target.value as 'SES' | 'AES' } : x))}>
                        <option value="SES">SES — Email verified only</option>
                        <option value="AES">AES — Phone OTP + Gov ID required</option>
                      </select>
                    </div>
                  )}
                  {r.recipient_type === 'CC' && (
                    <div className="flex items-center gap-2 p-2 bg-amber-50/60 rounded-lg border border-amber-100">
                      <svg className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                      <p className="text-[11px] text-amber-700">CC recipients receive a copy of the completed document but are not asked to sign.</p>
                    </div>
                  )}
                </div>
                </div>
              );
            })}
            <button className="w-full py-2.5 rounded-xl border-2 border-dashed border-gray-200 hover:border-brand-300 hover:bg-brand-50/30 text-sm font-medium text-gray-500 hover:text-brand-600 transition-all duration-200"
              onClick={() => setRecipients(rs => [...rs, { email: '', full_name: '', order_index: rs.length + 1, auth_required: 'AES', recipient_type: 'SIGNER' }])}>
              + Add Another Recipient
            </button>
            <div className="flex gap-3 pt-1">
              <button className="btn-secondary" onClick={() => resumeId ? navigate('/dashboard') : setStep('upload')}>
                {resumeId ? 'Cancel' : 'Back'}
              </button>
              <button className="btn-primary flex-1" onClick={handleSaveRecipients} disabled={loading}>
                {loading ? 'Saving…' : 'Save & Place Fields'}
              </button>
            </div>
          </div>
        )}


        {/* ── Step 4: Review & Send ── */}
        {step === 'review' && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-6 space-y-5">
            <div>
              <h2 className="font-semibold text-gray-900">Review & Send</h2>
              <p className="text-xs text-gray-400 mt-0.5">Double-check everything before sending — you can't edit after this.</p>
            </div>

            {/* Document summary */}
            <div className="rounded-xl border border-gray-100 bg-gray-50/60 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-gray-100 bg-white">
                <span className="text-xs font-semibold text-gray-700">Document</span>
                <button className="text-xs text-brand-600 hover:text-brand-700 font-medium transition-colors" onClick={() => setStep('upload')}>Edit ←</button>
              </div>
              <div className="grid grid-cols-3 divide-x divide-gray-100">
                {[
                  { label: 'Subject', value: subject },
                  { label: 'File', value: pdfFile?.name || '—' },
                  { label: 'Pages', value: String(pageCount) },
                ].map(row => (
                  <div key={row.label} className="px-4 py-3">
                    <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-0.5">{row.label}</p>
                    <p className="text-sm font-medium text-gray-800 truncate">{row.value}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Recipients summary */}
            <div className="rounded-xl border border-gray-100 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-gray-100 bg-white">
                <span className="text-xs font-semibold text-gray-700">Recipients ({recipients.length})</span>
                <button className="text-xs text-brand-600 hover:text-brand-700 font-medium transition-colors" onClick={() => setStep('recipients')}>Edit ←</button>
              </div>
              <div className="divide-y divide-gray-50">
                {recipients.map((r, i) => {
                  const fieldCount = fields.filter(f => f.recipient_index === i).length;
                  return (
                    <div key={i} className="flex items-center gap-3 px-4 py-3 bg-white hover:bg-gray-50/50 transition-colors">
                      <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border flex-shrink-0 ${RECIPIENT_BADGE_COLORS[i % RECIPIENT_BADGE_COLORS.length]}`}>{i+1}</div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-gray-900 truncate">{r.full_name}</p>
                        <p className="text-xs text-gray-500 truncate">{r.email}</p>
                      </div>
                      <span className="text-xs text-gray-400">{fieldCount} field{fieldCount !== 1 ? 's' : ''}</span>
                      <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${r.auth_required === 'AES' ? 'bg-brand-50 text-brand-700 border border-brand-200' : 'bg-blue-50 text-blue-700 border border-blue-200'}`}>
                        {r.auth_required}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Fields summary */}
            <div className="rounded-xl border border-gray-100 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-gray-100 bg-white">
                <span className="text-xs font-semibold text-gray-700">Signature Fields</span>
                <button className="text-xs text-brand-600 hover:text-brand-700 font-medium transition-colors" onClick={() => setStep('fields')}>Edit ←</button>
              </div>
              <div className="px-4 py-3 bg-white">
                {fields.length > 0 ? (
                  <p className="text-sm font-medium text-gray-800">{fields.length} field{fields.length !== 1 ? 's' : ''} placed across {recipients.length} recipient{recipients.length !== 1 ? 's' : ''}</p>
                ) : resumeId ? (
                  <p className="text-sm text-gray-500">Fields already configured — click <span className="font-medium text-brand-600">Edit ←</span> to modify them.</p>
                ) : (
                  <p className="text-sm text-gray-400">No fields placed yet — click Edit ← to place fields.</p>
                )}
              </div>
            </div>

            {/* Signing deadline */}
            <div className="rounded-xl border border-gray-100 overflow-hidden">
              <div className="px-4 py-2.5 border-b border-gray-100 bg-white">
                <span className="text-xs font-semibold text-gray-700">Signing Deadline <span className="text-gray-400 font-normal">(optional)</span></span>
              </div>
              <div className="px-4 py-3 bg-white">
                <input
                  type="datetime-local"
                  className="input"
                  value={deadline}
                  min={new Date(Date.now() + 60_000).toISOString().slice(0, 16)}
                  onChange={e => setDeadline(e.target.value)}
                />
                <p className="text-[11px] text-gray-400 mt-1.5">If set, the envelope is auto-voided when this deadline passes.</p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 bg-amber-50 border border-amber-200 rounded-xl p-3.5 text-sm text-amber-800 leading-relaxed">
              <svg className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
              <span>Each recipient will receive a unique signing link by email. <strong>This cannot be undone</strong> after sending.</span>
            </div>

            {user?.team_id && (
              <label className="flex items-start gap-3 p-3 rounded-xl border border-gray-200 cursor-pointer hover:bg-gray-50 transition-colors select-none">
                <input
                  type="checkbox"
                  className="mt-0.5 w-4 h-4 rounded accent-brand-600 cursor-pointer flex-shrink-0"
                  checked={shareWithTeam}
                  onChange={e => setShareWithTeam(e.target.checked)}
                />
                <div>
                  <p className="text-sm font-medium text-gray-800">Share with my team</p>
                  <p className="text-xs text-gray-400 mt-0.5">Teammates in your organisation can see this document in their Team tab</p>
                </div>
              </label>
            )}
            <div className="flex gap-3 pt-1">
              <button className="btn-secondary" onClick={() => setStep('fields')}>Back</button>
              <button className="btn-primary flex-1 justify-center" onClick={handleSend} disabled={loading}>
                {loading ? (
                  <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"/>Sending…</>
                ) : (
                  <>
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"/></svg>
                    Send Envelope
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>

      {docViewOpen && docBlobUrl && (
        <div
          className="fixed inset-0 z-[100] bg-black/80 flex flex-col"
          onClick={() => { setDocViewOpen(false); URL.revokeObjectURL(docBlobUrl); setDocBlobUrl(null); }}
        >
          <div
            className="flex items-center justify-between px-4 py-2.5 bg-gray-900 text-white flex-shrink-0"
            onClick={e => e.stopPropagation()}
          >
            <span className="text-sm font-medium truncate">{docDisplayName || pdfFile?.name}</span>
            <button
              onClick={() => { setDocViewOpen(false); URL.revokeObjectURL(docBlobUrl); setDocBlobUrl(null); }}
              className="text-gray-300 hover:text-white transition-colors ml-4 flex-shrink-0"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
            </button>
          </div>
          <iframe
            src={docBlobUrl}
            className="flex-1 w-full border-0"
            onClick={(e: React.MouseEvent) => e.stopPropagation()}
          />
        </div>
      )}
    </Layout>
  );
}
