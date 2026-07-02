import React, { useState, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import Draggable from 'react-draggable';
import { Document, Page, pdfjs } from 'react-pdf';
import { bulkSendApi } from '../api/envelopes';
import { Layout } from '../components/Layout';
import { useAuth } from '../hooks/useAuth';
import toast from 'react-hot-toast';

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

type WizardStep = 'template' | 'fields' | 'recipients' | 'review';
type RecipientPhase = 'input' | 'review';
type InputTab = 'csv' | 'manual';

interface BulkField {
  id: string;
  field_type: 'signature' | 'initials' | 'date' | 'text';
  x: number;
  y: number;
  width: number;
  height: number;
  page_number: number;
}

interface BulkRecipient {
  email: string;
  full_name: string;
}

const FIELD_CONFIG = {
  signature: { label: 'Signature', icon: 'M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z', w: 20, h: 6 },
  initials:  { label: 'Initials',  icon: 'M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129', w: 12, h: 5 },
  date:      { label: 'Date',      icon: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z', w: 16, h: 5 },
  text:      { label: 'Text',      icon: 'M4 6h16M4 12h16M4 18h7', w: 18, h: 5 },
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function BulkSend() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [step, setStep] = useState<WizardStep>('template');
  const [loading, setLoading] = useState(false);

  // ── Step 1: Template ─────────────────────────────────────────────────────
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [jobId, setJobId] = useState('');
  const [pageCount, setPageCount] = useState(1);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [isDraggingPdf, setIsDraggingPdf] = useState(false);

  // ── Step 2: Fields ───────────────────────────────────────────────────────
  const [fields, setFields] = useState<BulkField[]>([]);
  const [activePage, setActivePage] = useState(1);
  const [activeFieldType, setActiveFieldType] = useState<keyof typeof FIELD_CONFIG>('signature');
  const [pendingPlacement, setPendingPlacement] = useState<{ type: keyof typeof FIELD_CONFIG; cursorX: number; cursorY: number } | null>(null);
  const [resizing, setResizing] = useState(false);
  const pageRef = useRef<HTMLDivElement>(null);
  const pdfPageWidth = 680;

  // ── Step 3: Recipients ───────────────────────────────────────────────────
  const [recipientPhase, setRecipientPhase] = useState<RecipientPhase>('input');
  const [shareWithTeam, setShareWithTeam] = useState(false);
  const [inputTab, setInputTab] = useState<InputTab>('csv');
  const [recipients, setRecipients] = useState<BulkRecipient[]>([]);
  const [authRequired, setAuthRequired] = useState<'SES' | 'AES'>('SES');

  // CSV tab state
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvRecipients, setCsvRecipients] = useState<BulkRecipient[]>([]);
  const [csvErrors, setCsvErrors] = useState<string[]>([]);
  const [isDraggingCsv, setIsDraggingCsv] = useState(false);

  // Manual entry state
  const [manualEmail, setManualEmail] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualRecipients, setManualRecipients] = useState<BulkRecipient[]>([]);

  // Review phase inline edit
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editEmail, setEditEmail] = useState('');
  const [editName, setEditName] = useState('');

  // ── Template upload ──────────────────────────────────────────────────────
  const handlePdfFile = (file: File) => {
    if (file.type !== 'application/pdf') {
      toast.error('Only PDF files are allowed');
      return;
    }
    setPdfFile(file);
    if (pdfUrl) URL.revokeObjectURL(pdfUrl);
    setPdfUrl(URL.createObjectURL(file));
  };

  const handleTemplateNext = async () => {
    if (!pdfFile) { toast.error('Please upload a PDF'); return; }
    if (!subject.trim()) { toast.error('Subject is required'); return; }
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append('document', pdfFile);
      fd.append('subject', subject.trim());
      fd.append('message', message.trim());
      const res = await bulkSendApi.create(fd);
      setJobId(res.data.jobId);
      setPageCount(res.data.pageCount || 1);
      setStep('fields');
    } catch {
      toast.error('Failed to upload template');
    } finally {
      setLoading(false);
    }
  };

  // ── Field placement ──────────────────────────────────────────────────────
  const addField = (type: keyof typeof FIELD_CONFIG) => {
    setActiveFieldType(type);
    setPendingPlacement({ type, cursorX: 50, cursorY: 50 });
  };

  const dropField = useCallback((x: number, y: number) => {
    if (!pendingPlacement) return;
    const cfg = FIELD_CONFIG[pendingPlacement.type];
    setFields(fs => [...fs, {
      id: crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      field_type: pendingPlacement.type,
      x, y,
      width: cfg.w,
      height: cfg.h,
      page_number: activePage,
    }]);
    setPendingPlacement(null);
  }, [pendingPlacement, activePage]);

  const handleSaveFields = async () => {
    if (fields.length === 0) { toast.error('Place at least one field'); return; }
    setLoading(true);
    try {
      await bulkSendApi.saveFields(jobId, fields.map(f => ({
        page_number: f.page_number,
        x: f.x,
        y: f.y,
        width: f.width,
        height: f.height,
        field_type: f.field_type,
      })));
      setStep('recipients');
      setRecipientPhase('input');
    } catch {
      toast.error('Failed to save fields');
    } finally {
      setLoading(false);
    }
  };

  // ── CSV parsing ──────────────────────────────────────────────────────────
  const parseCSV = (text: string) => {
    const lines = text.split(/\r?\n/).filter(l => l.trim());
    if (lines.length === 0) { setCsvRecipients([]); setCsvErrors(['Empty file']); return; }

    const header = lines[0].toLowerCase().split(',').map(h => h.trim());
    const emailCol = header.findIndex(h => h.includes('email'));
    const nameCol = header.findIndex(h => h.includes('name'));

    const errors: string[] = [];
    const parsed: BulkRecipient[] = [];

    const dataLines = emailCol !== -1 && nameCol !== -1 ? lines.slice(1) : lines;
    const useAutoDetect = emailCol === -1 || nameCol === -1;

    for (let i = 0; i < dataLines.length; i++) {
      const cols = dataLines[i].split(',').map(c => c.trim().replace(/^"|"$/g, ''));
      let email = '', name = '';

      if (!useAutoDetect) {
        email = cols[emailCol] || '';
        name = cols[nameCol] || '';
      } else {
        // Auto-detect: first column with @ is email, other is name
        const emailIndex = cols.findIndex(c => c.includes('@'));
        email = emailIndex >= 0 ? cols[emailIndex] : cols[0];
        name = emailIndex >= 0 ? cols.find((_, j) => j !== emailIndex) || '' : cols[1] || '';
      }

      if (!email) continue;
      if (!EMAIL_REGEX.test(email)) {
        errors.push(`Row ${i + 1}: invalid email "${email}"`);
        continue;
      }
      parsed.push({ email: email.toLowerCase(), full_name: name || email.split('@')[0] });
    }

    setCsvRecipients(parsed);
    setCsvErrors(errors);
    if (parsed.length > 0) toast.success(`Loaded ${parsed.length} recipient${parsed.length !== 1 ? 's' : ''} from CSV`);
  };

  const handleCsvFile = (file: File) => {
    if (!file.name.endsWith('.csv')) { toast.error('Please upload a .csv file'); return; }
    setCsvFile(file);
    const reader = new FileReader();
    reader.onload = e => parseCSV(e.target?.result as string);
    reader.readAsText(file);
  };

  // ── Manual entry ─────────────────────────────────────────────────────────
  const addManualRecipient = () => {
    if (!EMAIL_REGEX.test(manualEmail)) { toast.error('Invalid email'); return; }
    const all = [...csvRecipients, ...manualRecipients];
    if (all.some(r => r.email === manualEmail.toLowerCase())) {
      toast.error('Duplicate email'); return;
    }
    if (all.length >= 500) { toast.error('Maximum 500 recipients'); return; }
    setManualRecipients(prev => [...prev, { email: manualEmail.toLowerCase(), full_name: manualName.trim() || manualEmail.split('@')[0] }]);
    setManualEmail('');
    setManualName('');
  };

  const allRecipients = [...csvRecipients, ...manualRecipients];

  // ── Proceed to review phase ───────────────────────────────────────────────
  const handleGoToReview = () => {
    if (allRecipients.length === 0) { toast.error('Add at least one recipient'); return; }
    setRecipients([...allRecipients]);
    setRecipientPhase('review');
  };

  // ── Review phase inline edit ──────────────────────────────────────────────
  const startEdit = (i: number) => {
    setEditingIndex(i);
    setEditEmail(recipients[i].email);
    setEditName(recipients[i].full_name);
  };

  const saveEdit = (i: number) => {
    if (!EMAIL_REGEX.test(editEmail)) { toast.error('Invalid email'); return; }
    setRecipients(prev => prev.map((r, j) => j === i ? { email: editEmail.toLowerCase(), full_name: editName || editEmail.split('@')[0] } : r));
    setEditingIndex(null);
  };

  const removeRecipient = (i: number) => setRecipients(prev => prev.filter((_, j) => j !== i));

  // Inline add in review phase
  const [reviewAddEmail, setReviewAddEmail] = useState('');
  const [reviewAddName, setReviewAddName] = useState('');
  const [showReviewAdd, setShowReviewAdd] = useState(false);

  const addInReview = () => {
    if (!EMAIL_REGEX.test(reviewAddEmail)) { toast.error('Invalid email'); return; }
    if (recipients.some(r => r.email === reviewAddEmail.toLowerCase())) { toast.error('Duplicate email'); return; }
    if (recipients.length >= 500) { toast.error('Maximum 500 recipients'); return; }
    setRecipients(prev => [...prev, { email: reviewAddEmail.toLowerCase(), full_name: reviewAddName.trim() || reviewAddEmail.split('@')[0] }]);
    setReviewAddEmail('');
    setReviewAddName('');
    setShowReviewAdd(false);
  };

  // ── Confirm recipients & move to step 4 ─────────────────────────────────
  const handleConfirmRecipients = async () => {
    const invalid = recipients.filter(r => !EMAIL_REGEX.test(r.email));
    if (invalid.length > 0) { toast.error('Fix invalid emails before continuing'); return; }
    if (recipients.length === 0) { toast.error('No recipients'); return; }
    setLoading(true);
    try {
      await bulkSendApi.setRecipients(jobId, recipients, authRequired);
      setStep('review');
    } catch {
      toast.error('Failed to save recipients');
    } finally {
      setLoading(false);
    }
  };

  // ── Send ─────────────────────────────────────────────────────────────────
  const handleSend = async () => {
    setLoading(true);
    try {
      await bulkSendApi.send(jobId, shareWithTeam);
      toast.success(`Sending to ${recipients.length} recipients…`);
      navigate(`/bulk-send/${jobId}`);
    } catch {
      toast.error('Failed to send bulk job');
    } finally {
      setLoading(false);
    }
  };

  const previewSubject = recipients.length > 0
    ? subject.replace(/\{\{name\}\}/gi, recipients[0].full_name)
    : subject;

  // ── Step 2: Full-screen field editor ────────────────────────────────────
  if (step === 'fields') {
    return (
      <div className="fixed inset-0 z-50 flex flex-col bg-gray-50" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
        {/* Top bar */}
        <div className="h-12 bg-white border-b border-gray-100 shadow-sm flex items-center justify-between px-4 flex-shrink-0">
          <div className="flex items-center gap-1.5 text-xs text-gray-400">
            <span className="hover:text-gray-600 cursor-pointer" onClick={() => setStep('template')}>Template</span>
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7"/></svg>
            <span className="text-gray-800 font-medium">Place fields</span>
          </div>
          <span className="text-xs text-gray-400">{fields.length} field{fields.length !== 1 ? 's' : ''} placed</span>
          <div className="flex items-center gap-2">
            <button className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-medium text-gray-600 hover:bg-gray-50" onClick={() => setStep('template')}>← Back</button>
            <button
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors ${fields.length === 0 ? 'bg-gray-100 text-gray-400 cursor-not-allowed' : 'bg-brand-600 text-white hover:bg-brand-700'}`}
              onClick={handleSaveFields} disabled={loading || fields.length === 0}>
              {loading ? 'Saving…' : 'Next: Recipients →'}
            </button>
          </div>
        </div>

        <div className="flex flex-1 overflow-hidden">
          {/* Left panel — field types */}
          <div className="w-56 flex-shrink-0 bg-white border-r border-gray-100 flex flex-col overflow-hidden">
            <div className="px-3 pt-3 pb-2 border-b border-gray-100">
              <p className="text-xs font-semibold text-gray-700 mb-1">Field types</p>
              <p className="text-[11px] text-gray-400">All fields go to the recipient</p>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {(Object.entries(FIELD_CONFIG) as [keyof typeof FIELD_CONFIG, (typeof FIELD_CONFIG)[keyof typeof FIELD_CONFIG]][]).map(([type, cfg]) => (
                <button key={type}
                  onClick={() => addField(type)}
                  className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg border text-[12px] font-medium transition-all ${activeFieldType === type && pendingPlacement ? 'bg-brand-50 border-brand-300 text-brand-700' : 'bg-white border-gray-100 text-gray-600 hover:bg-gray-50 hover:border-gray-200'}`}>
                  <svg className="w-4 h-4 flex-shrink-0 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                    <path strokeLinecap="round" strokeLinejoin="round" d={cfg.icon}/>
                  </svg>
                  {cfg.label}
                </button>
              ))}
            </div>

            {/* Placed fields list */}
            {fields.length > 0 && (
              <div className="border-t border-gray-100 p-2">
                <p className="text-[9px] font-semibold text-gray-400 uppercase tracking-widest px-1 py-1">Placed ({fields.length})</p>
                <div className="space-y-1 max-h-40 overflow-y-auto">
                  {fields.map(f => (
                    <div key={f.id} className="flex items-center gap-2 px-2 py-1.5 rounded-lg border border-gray-100 bg-gray-50 group">
                      <span className="flex-1 text-[11px] text-gray-600 capitalize truncate">{f.field_type} · p.{f.page_number}</span>
                      <button onClick={() => setFields(fs => fs.filter(x => x.id !== f.id))}
                        className="opacity-0 group-hover:opacity-100 text-gray-300 hover:text-red-400 transition-all">
                        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {pendingPlacement && (
              <div className="px-3 py-2 bg-brand-50 border-t border-brand-100 flex items-center justify-between flex-shrink-0">
                <span className="text-[11px] text-brand-700 font-medium">Click document to place</span>
                <button onClick={() => setPendingPlacement(null)} className="text-[11px] text-brand-600 hover:text-red-500">✕</button>
              </div>
            )}
          </div>

          {/* PDF canvas */}
          <div className="flex-1 flex flex-col overflow-hidden">
            {/* Page selector */}
            <div className="h-10 bg-white border-b border-gray-100 flex items-center gap-3 px-4 flex-shrink-0">
              <span className="text-xs text-gray-400 truncate">{pdfFile?.name}</span>
              <div className="ml-auto flex gap-1">
                {Array.from({ length: pageCount }, (_, i) => (
                  <button key={i + 1} onClick={() => setActivePage(i + 1)}
                    className={`px-2.5 py-0.5 rounded-md text-[11px] font-medium border transition-colors ${activePage === i + 1 ? 'bg-brand-50 border-brand-300 text-brand-700' : 'bg-white border-gray-100 text-gray-400 hover:border-gray-200'}`}>
                    {i + 1}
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
                  setPendingPlacement(p => p ? { ...p, cursorX: ((e.clientX - rect.left) / rect.width) * 100, cursorY: ((e.clientY - rect.top) / rect.height) * 100 } : null);
                }}
                onClick={e => {
                  if (resizing || !pendingPlacement || !pageRef.current) return;
                  e.stopPropagation();
                  const rect = pageRef.current.getBoundingClientRect();
                  const cfg = FIELD_CONFIG[pendingPlacement.type];
                  const x = Math.max(0, Math.min(100 - cfg.w, ((e.clientX - rect.left) / rect.width) * 100 - cfg.w / 2));
                  const y = Math.max(0, Math.min(100 - cfg.h, ((e.clientY - rect.top) / rect.height) * 100 - cfg.h / 2));
                  dropField(x, y);
                }}
              >
                <Document file={pdfFile}
                  loading={<div className="flex items-center justify-center" style={{ height: '800px' }}><div className="w-8 h-8 border-[3px] border-brand-200 border-t-brand-600 rounded-full animate-spin"/></div>}
                  error={<div className="flex items-center justify-center text-red-400 text-sm" style={{ height: '800px' }}>Failed to load PDF</div>}>
                  <Page pageNumber={activePage} width={pdfPageWidth} renderTextLayer={false} renderAnnotationLayer={false}/>
                </Document>

                <div className="absolute inset-0 pointer-events-none">
                  {fields.filter(f => f.page_number === activePage).map(field => {
                    const pW = pageRef.current?.clientWidth || pdfPageWidth;
                    const pH = pageRef.current?.clientHeight || 800;
                    const cfg = FIELD_CONFIG[field.field_type] ?? FIELD_CONFIG.text;
                    return (
                      <Draggable key={field.id}
                        bounds="parent"
                        position={{ x: (field.x / 100) * pW, y: (field.y / 100) * pH }}
                        onStop={(_, data) => {
                          setFields(fs => fs.map(f => f.id === field.id
                            ? { ...f, x: (data.x / pW) * 100, y: (data.y / pH) * 100 }
                            : f));
                        }}>
                        <div
                          className="absolute pointer-events-auto group cursor-move select-none"
                          style={{ width: `${(field.width / 100) * pW}px`, height: `${(field.height / 100) * pH}px` }}>
                          <div className="w-full h-full border-2 border-brand-500 bg-brand-50/60 rounded flex items-center justify-center gap-1">
                            <svg className="w-3 h-3 text-brand-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                              <path strokeLinecap="round" strokeLinejoin="round" d={cfg.icon}/>
                            </svg>
                            <span className="text-[10px] font-semibold text-brand-700 capitalize">{cfg.label}</span>
                          </div>
                          {/* Delete button */}
                          <button
                            className="absolute -top-2 -right-2 w-4 h-4 bg-red-500 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity z-10"
                            onMouseDown={e => { e.stopPropagation(); setFields(fs => fs.filter(x => x.id !== field.id)); }}>
                            <svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
                          </button>
                          {/* Resize handle */}
                          <div
                            className="absolute bottom-0 right-0 w-3 h-3 cursor-se-resize"
                            onMouseDown={e => {
                              e.stopPropagation();
                              const startW = field.width;
                              const startH = field.height;
                              const startX = e.clientX;
                              const startY = e.clientY;
                              setResizing(true);
                              const onMove = (ev: MouseEvent) => {
                                const dW = ((ev.clientX - startX) / pW) * 100;
                                const dH = ((ev.clientY - startY) / pH) * 100;
                                setFields(fs => fs.map(f => f.id === field.id
                                  ? { ...f, width: Math.max(5, startW + dW), height: Math.max(3, startH + dH) }
                                  : f));
                              };
                              const onUp = () => { setResizing(false); window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
                              window.addEventListener('mousemove', onMove);
                              window.addEventListener('mouseup', onUp);
                            }}>
                            <svg className="w-2.5 h-2.5 text-brand-400" fill="currentColor" viewBox="0 0 24 24"><path d="M22 22H13l9-9v9zM11 22H2l9-9v9z"/></svg>
                          </div>
                        </div>
                      </Draggable>
                    );
                  })}

                  {/* Ghost placement cursor */}
                  {pendingPlacement && (
                    <div className="absolute pointer-events-none border-2 border-dashed border-brand-500 bg-brand-50/40 rounded opacity-80"
                      style={{
                        left: `${Math.max(0, Math.min(100 - FIELD_CONFIG[pendingPlacement.type].w, pendingPlacement.cursorX - FIELD_CONFIG[pendingPlacement.type].w / 2))}%`,
                        top: `${Math.max(0, Math.min(100 - FIELD_CONFIG[pendingPlacement.type].h, pendingPlacement.cursorY - FIELD_CONFIG[pendingPlacement.type].h / 2))}%`,
                        width: `${FIELD_CONFIG[pendingPlacement.type].w}%`,
                        height: `${FIELD_CONFIG[pendingPlacement.type].h}%`,
                      }}>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Steps 1, 3, 4 — inside Layout ────────────────────────────────────────
  const steps = [
    { id: 'template', label: 'Template' },
    { id: 'fields',   label: 'Fields' },
    { id: 'recipients', label: 'Recipients' },
    { id: 'review',   label: 'Review & Send' },
  ];
  const stepIndex = steps.findIndex(s => s.id === step);

  return (
    <Layout>
      <div className="max-w-3xl mx-auto px-4 py-8">
        {/* Step indicator */}
        <div className="flex items-center gap-0 mb-8">
          {steps.map((s, i) => (
            <React.Fragment key={s.id}>
              <div className="flex items-center gap-2">
                <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border-2 transition-colors ${i < stepIndex ? 'bg-brand-600 border-brand-600 text-white' : i === stepIndex ? 'bg-white border-brand-600 text-brand-600' : 'bg-white border-gray-200 text-gray-400'}`}>
                  {i < stepIndex ? (
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
                  ) : i + 1}
                </div>
                <span className={`text-sm font-medium ${i === stepIndex ? 'text-brand-700' : i < stepIndex ? 'text-gray-500' : 'text-gray-300'}`}>{s.label}</span>
              </div>
              {i < steps.length - 1 && <div className={`flex-1 h-0.5 mx-3 ${i < stepIndex ? 'bg-brand-600' : 'bg-gray-200'}`}/>}
            </React.Fragment>
          ))}
        </div>

        {/* ── Step 1: Template ─────────────────────────────────────────────── */}
        {step === 'template' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-xl font-bold text-gray-900">Upload template document</h1>
              <p className="text-sm text-gray-500 mt-1">One PDF sent to every recipient — each gets their own independent copy to sign.</p>
            </div>

            {/* PDF drop zone */}
            <div
              className={`border-2 border-dashed rounded-2xl p-8 text-center transition-colors ${isDraggingPdf ? 'border-brand-400 bg-brand-50' : pdfFile ? 'border-brand-300 bg-brand-50/50' : 'border-gray-200 hover:border-gray-300 bg-gray-50'}`}
              onDragOver={e => { e.preventDefault(); setIsDraggingPdf(true); }}
              onDragLeave={() => setIsDraggingPdf(false)}
              onDrop={e => { e.preventDefault(); setIsDraggingPdf(false); const f = e.dataTransfer.files[0]; if (f) handlePdfFile(f); }}
              onClick={() => { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.pdf'; inp.onchange = e => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) handlePdfFile(f); }; inp.click(); }}>
              {pdfFile ? (
                <div className="flex items-center justify-center gap-3">
                  <svg className="w-8 h-8 text-brand-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z"/></svg>
                  <div className="text-left">
                    <p className="text-sm font-semibold text-gray-800">{pdfFile.name}</p>
                    <p className="text-xs text-gray-400">{(pdfFile.size / 1024).toFixed(0)} KB · Click to change</p>
                  </div>
                </div>
              ) : (
                <>
                  <svg className="w-10 h-10 text-gray-300 mx-auto mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z"/></svg>
                  <p className="text-sm font-medium text-gray-500">Drop PDF here or <span className="text-brand-600 underline cursor-pointer">browse</span></p>
                  <p className="text-xs text-gray-400 mt-1">Max 25 MB</p>
                </>
              )}
            </div>

            <div>
              <label className="label">Subject <span className="text-gray-400 font-normal text-xs ml-1">— use {'{{name}}'} to personalise per recipient</span></label>
              <input className="input mt-1" placeholder={`e.g. "Offer Letter for {{name}}"`} value={subject} onChange={e => setSubject(e.target.value)} />
            </div>

            <div>
              <label className="label">Message <span className="text-gray-400 font-normal text-xs ml-1">(optional)</span></label>
              <textarea className="input mt-1 resize-none" rows={3} placeholder="Please review and sign the attached document." value={message} onChange={e => setMessage(e.target.value)} />
            </div>

            <button className="btn-primary w-full" onClick={handleTemplateNext} disabled={loading || !pdfFile || !subject.trim()}>
              {loading ? 'Uploading…' : 'Next: Place Fields →'}
            </button>
          </div>
        )}

        {/* ── Step 3: Recipients (Phase A: input) ──────────────────────────── */}
        {step === 'recipients' && recipientPhase === 'input' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-xl font-bold text-gray-900">Add recipients</h1>
              <p className="text-sm text-gray-500 mt-1">Each recipient gets their own independent copy of the document to sign.</p>
            </div>

            {/* Tab switcher */}
            <div className="flex gap-0 border border-gray-200 rounded-xl overflow-hidden">
              {(['csv', 'manual'] as InputTab[]).map(tab => (
                <button key={tab} onClick={() => setInputTab(tab)}
                  className={`flex-1 py-2.5 text-sm font-medium transition-colors ${inputTab === tab ? 'bg-brand-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}>
                  {tab === 'csv' ? 'CSV Upload' : 'Manual Entry'}
                </button>
              ))}
            </div>

            {/* CSV tab */}
            {inputTab === 'csv' && (
              <div className="space-y-4">
                {/* Template download */}
                <div className="flex items-center justify-between px-3 py-2 bg-gray-50 border border-gray-100 rounded-xl">
                  <div className="flex items-center gap-2">
                    <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
                    <span className="text-xs text-gray-500">Need a starting point?</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const csv = 'email,name\njohn.doe@example.com,John Doe\njane.smith@example.com,Jane Smith\n';
                      const blob = new Blob([csv], { type: 'text/csv' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = 'bulk-send-template.csv';
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="flex items-center gap-1.5 text-xs font-medium text-brand-600 hover:text-brand-700 transition-colors"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
                    Download template
                  </button>
                </div>

                <div
                  className={`border-2 border-dashed rounded-2xl p-6 text-center transition-colors cursor-pointer ${isDraggingCsv ? 'border-brand-400 bg-brand-50' : csvFile ? 'border-brand-300 bg-brand-50/50' : 'border-gray-200 hover:border-gray-300 bg-gray-50'}`}
                  onDragOver={e => { e.preventDefault(); setIsDraggingCsv(true); }}
                  onDragLeave={() => setIsDraggingCsv(false)}
                  onDrop={e => { e.preventDefault(); setIsDraggingCsv(false); const f = e.dataTransfer.files[0]; if (f) handleCsvFile(f); }}
                  onClick={() => { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.csv'; inp.onchange = e => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) handleCsvFile(f); }; inp.click(); }}>
                  {csvFile ? (
                    <div className="flex items-center justify-center gap-3">
                      <svg className="w-7 h-7 text-brand-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
                      <div className="text-left">
                        <p className="text-sm font-semibold text-gray-800">{csvFile.name}</p>
                        <p className="text-xs text-gray-400">{csvRecipients.length} valid recipient{csvRecipients.length !== 1 ? 's' : ''} · Click to change</p>
                      </div>
                    </div>
                  ) : (
                    <>
                      <svg className="w-8 h-8 text-gray-300 mx-auto mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
                      <p className="text-sm font-medium text-gray-500">Drop CSV or <span className="text-brand-600 underline">browse</span></p>
                      <p className="text-xs text-gray-400 mt-1">Expected columns: <code className="bg-gray-100 px-1 rounded">email</code>, <code className="bg-gray-100 px-1 rounded">name</code></p>
                    </>
                  )}
                </div>

                {/* CSV errors */}
                {csvErrors.length > 0 && (
                  <div className="bg-red-50 border border-red-200 rounded-xl p-3">
                    <p className="text-xs font-semibold text-red-600 mb-1">{csvErrors.length} row{csvErrors.length !== 1 ? 's' : ''} skipped</p>
                    {csvErrors.slice(0, 5).map((e, i) => <p key={i} className="text-xs text-red-500">{e}</p>)}
                    {csvErrors.length > 5 && <p className="text-xs text-red-400">…and {csvErrors.length - 5} more</p>}
                  </div>
                )}

                {/* Preview table */}
                {csvRecipients.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-gray-500 mb-2">Preview (showing {Math.min(10, csvRecipients.length)} of {csvRecipients.length})</p>
                    <div className="border border-gray-100 rounded-xl overflow-hidden">
                      <table className="w-full text-sm">
                        <thead className="bg-gray-50"><tr><th className="table-header-cell text-left">Email</th><th className="table-header-cell text-left">Name</th></tr></thead>
                        <tbody>
                          {csvRecipients.slice(0, 10).map((r, i) => (
                            <tr key={i} className="table-row"><td className="table-cell text-gray-700">{r.email}</td><td className="table-cell text-gray-700">{r.full_name}</td></tr>
                          ))}
                        </tbody>
                      </table>
                      {csvRecipients.length > 10 && (
                        <div className="px-4 py-2 bg-gray-50 border-t border-gray-100 text-xs text-gray-400">…and {csvRecipients.length - 10} more</div>
                      )}
                    </div>
                    <button onClick={() => { setCsvFile(null); setCsvRecipients([]); setCsvErrors([]); }} className="mt-2 text-xs text-red-400 hover:text-red-600">Clear CSV</button>
                  </div>
                )}
              </div>
            )}

            {/* Manual tab */}
            {inputTab === 'manual' && (
              <div className="space-y-3">
                <div className="flex gap-2">
                  <input className="input flex-1" placeholder="Email address" value={manualEmail} onChange={e => setManualEmail(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') addManualRecipient(); }} />
                  <input className="input flex-1" placeholder="Full name" value={manualName} onChange={e => setManualName(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') addManualRecipient(); }} />
                  <button className="btn-primary px-4 py-2 whitespace-nowrap" onClick={addManualRecipient}>+ Add</button>
                </div>
                {manualRecipients.length > 0 && (
                  <div className="space-y-1 max-h-60 overflow-y-auto">
                    {manualRecipients.map((r, i) => (
                      <div key={i} className="flex items-center gap-3 px-3 py-2 rounded-xl border border-gray-100 bg-white">
                        <div className="w-7 h-7 rounded-full bg-brand-100 flex items-center justify-center text-xs font-bold text-brand-600">{r.full_name[0]?.toUpperCase() || r.email[0]?.toUpperCase()}</div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-gray-800 truncate">{r.full_name}</p>
                          <p className="text-xs text-gray-400 truncate">{r.email}</p>
                        </div>
                        <button onClick={() => setManualRecipients(prev => prev.filter((_, j) => j !== i))} className="text-gray-300 hover:text-red-400 transition-colors">
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Auth required */}
            <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl border border-gray-100">
              <span className="text-sm text-gray-600 font-medium">Authentication required:</span>
              <div className="flex gap-2">
                {(['SES', 'AES'] as const).map(level => (
                  <button key={level} onClick={() => setAuthRequired(level)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${authRequired === level ? 'bg-brand-600 border-brand-600 text-white' : 'bg-white border-gray-200 text-gray-600 hover:border-gray-300'}`}>
                    {level === 'SES' ? 'SES — Email verified' : 'AES — Phone + ID'}
                  </button>
                ))}
              </div>
            </div>

            {/* Recipient count */}
            {allRecipients.length > 0 && (
              <div className="flex items-center gap-2 text-sm text-gray-600">
                <svg className="w-4 h-4 text-brand-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0"/></svg>
                <span><strong>{allRecipients.length}</strong> recipient{allRecipients.length !== 1 ? 's' : ''} total {allRecipients.length >= 500 && <span className="text-orange-500">(maximum reached)</span>}</span>
              </div>
            )}

            <button className="btn-primary w-full" onClick={handleGoToReview} disabled={allRecipients.length === 0}>
              Review Recipients →
            </button>
          </div>
        )}

        {/* ── Step 3: Recipients (Phase B: review table) ────────────────────── */}
        {step === 'recipients' && recipientPhase === 'review' && (
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <button onClick={() => setRecipientPhase('input')} className="text-gray-400 hover:text-gray-600 transition-colors">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7"/></svg>
              </button>
              <div>
                <h1 className="text-xl font-bold text-gray-900">Review recipients</h1>
                <p className="text-sm text-gray-500">Edit or remove before sending. {recipients.length} recipient{recipients.length !== 1 ? 's' : ''}.</p>
              </div>
            </div>

            <div className="border border-gray-100 rounded-2xl overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="table-header-cell text-left w-6">#</th>
                    <th className="table-header-cell text-left">Full Name</th>
                    <th className="table-header-cell text-left">Email</th>
                    <th className="table-header-cell text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {recipients.map((r, i) => {
                    const isInvalid = !EMAIL_REGEX.test(r.email);
                    const isEditing = editingIndex === i;
                    return (
                      <tr key={i} className={`table-row ${isInvalid ? 'bg-red-50' : ''}`}>
                        <td className="table-cell text-gray-400 text-xs">{i + 1}</td>
                        {isEditing ? (
                          <>
                            <td className="table-cell py-1">
                              <input className="input py-1 text-xs" value={editName} onChange={e => setEditName(e.target.value)} placeholder="Full name" />
                            </td>
                            <td className="table-cell py-1">
                              <input className={`input py-1 text-xs ${!EMAIL_REGEX.test(editEmail) ? 'border-red-300' : ''}`} value={editEmail} onChange={e => setEditEmail(e.target.value)} placeholder="Email" />
                            </td>
                            <td className="table-cell text-right py-1">
                              <div className="flex items-center justify-end gap-2">
                                <button onClick={() => saveEdit(i)} className="text-xs font-semibold text-brand-600 hover:text-brand-700">Save</button>
                                <button onClick={() => setEditingIndex(null)} className="text-xs text-gray-400 hover:text-gray-600">Cancel</button>
                              </div>
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="table-cell text-gray-800">{r.full_name}</td>
                            <td className={`table-cell ${isInvalid ? 'text-red-600' : 'text-gray-700'}`}>
                              {r.email}
                              {isInvalid && <span className="ml-1 text-xs text-red-500">(invalid)</span>}
                            </td>
                            <td className="table-cell text-right">
                              <div className="flex items-center justify-end gap-3">
                                <button onClick={() => startEdit(i)} className="text-xs text-gray-400 hover:text-brand-600 transition-colors">Edit</button>
                                <button onClick={() => removeRecipient(i)} className="text-gray-300 hover:text-red-400 transition-colors">
                                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
                                </button>
                              </div>
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* Inline add row */}
              {showReviewAdd ? (
                <div className="px-4 py-3 border-t border-gray-100 bg-gray-50 flex items-center gap-2">
                  <input className="input flex-1 py-1.5 text-xs" placeholder="Email" value={reviewAddEmail} onChange={e => setReviewAddEmail(e.target.value)} />
                  <input className="input flex-1 py-1.5 text-xs" placeholder="Name" value={reviewAddName} onChange={e => setReviewAddName(e.target.value)} />
                  <button onClick={addInReview} className="btn-primary text-xs px-3 py-1.5 whitespace-nowrap">Add</button>
                  <button onClick={() => { setShowReviewAdd(false); setReviewAddEmail(''); setReviewAddName(''); }} className="text-xs text-gray-400 hover:text-gray-600 whitespace-nowrap">Cancel</button>
                </div>
              ) : (
                <button onClick={() => setShowReviewAdd(true)}
                  className="w-full px-4 py-2.5 border-t border-gray-100 text-xs font-medium text-brand-600 hover:bg-brand-50 transition-colors flex items-center gap-2">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4"/></svg>
                  Add another recipient
                </button>
              )}
            </div>

            {recipients.some(r => !EMAIL_REGEX.test(r.email)) && (
              <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
                Fix all invalid emails before continuing.
              </div>
            )}

            <button
              className="btn-primary w-full"
              onClick={handleConfirmRecipients}
              disabled={loading || recipients.length === 0 || recipients.some(r => !EMAIL_REGEX.test(r.email))}>
              {loading ? 'Saving…' : `Confirm ${recipients.length} Recipients →`}
            </button>
          </div>
        )}

        {/* ── Step 4: Review & Send ─────────────────────────────────────────── */}
        {step === 'review' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-xl font-bold text-gray-900">Review & Send</h1>
              <p className="text-sm text-gray-500 mt-1">Confirm everything looks right before sending.</p>
            </div>

            <div className="space-y-4">
              {/* Document card */}
              <div className="card">
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest mb-3">Document</p>
                <div className="flex items-center gap-3">
                  <svg className="w-8 h-8 text-brand-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z"/></svg>
                  <div>
                    <p className="text-sm font-semibold text-gray-800">{pdfFile?.name}</p>
                    <p className="text-xs text-gray-400">{fields.length} field{fields.length !== 1 ? 's' : ''} · {pageCount} page{pageCount !== 1 ? 's' : ''}</p>
                  </div>
                </div>
              </div>

              {/* Message card */}
              <div className="card">
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest mb-3">Message preview</p>
                <p className="text-sm font-semibold text-gray-800 mb-1">{previewSubject}</p>
                {message && <p className="text-sm text-gray-500">{message.replace(/\{\{name\}\}/gi, recipients[0]?.full_name || 'Recipient')}</p>}
                {recipients.length > 0 && (subject.includes('{{name}}') || message.includes('{{name}}')) && (
                  <p className="text-xs text-brand-500 mt-2">↑ Personalised with first recipient's name as example</p>
                )}
              </div>

              {/* Recipients card */}
              <div className="card">
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest mb-3">Recipients</p>
                <div className="flex items-center gap-4">
                  <div className="flex -space-x-2">
                    {recipients.slice(0, 5).map((r, i) => (
                      <div key={i} className="w-8 h-8 rounded-full bg-brand-100 border-2 border-white flex items-center justify-center text-xs font-bold text-brand-600">
                        {r.full_name[0]?.toUpperCase() || r.email[0]?.toUpperCase()}
                      </div>
                    ))}
                    {recipients.length > 5 && (
                      <div className="w-8 h-8 rounded-full bg-gray-100 border-2 border-white flex items-center justify-center text-xs font-bold text-gray-500">
                        +{recipients.length - 5}
                      </div>
                    )}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-gray-800">{recipients.length} recipient{recipients.length !== 1 ? 's' : ''}</p>
                    <p className="text-xs text-gray-400">{authRequired} authentication required</p>
                  </div>
                </div>
              </div>
            </div>

            {user?.team_id && (
              <label className="flex items-start gap-3 p-3 rounded-xl border border-gray-200 cursor-pointer hover:bg-gray-50 transition-colors select-none mb-3">
                <input
                  type="checkbox"
                  className="mt-0.5 w-4 h-4 rounded accent-brand-600 cursor-pointer flex-shrink-0"
                  checked={shareWithTeam}
                  onChange={e => setShareWithTeam(e.target.checked)}
                />
                <div>
                  <p className="text-sm font-medium text-gray-800">Share with my team</p>
                  <p className="text-xs text-gray-400 mt-0.5">Teammates in your organisation can see these documents in their Team tab</p>
                </div>
              </label>
            )}
            <button className="btn-primary w-full py-3 text-base" onClick={handleSend} disabled={loading}>
              {loading ? (
                <span className="flex items-center justify-center gap-2"><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"/>Sending…</span>
              ) : (
                `Send to ${recipients.length} recipient${recipients.length !== 1 ? 's' : ''} →`
              )}
            </button>

            <button className="w-full py-2 text-sm text-gray-400 hover:text-gray-600" onClick={() => { setStep('recipients'); setRecipientPhase('review'); }}>
              ← Edit recipients
            </button>
          </div>
        )}
      </div>
    </Layout>
  );
}
