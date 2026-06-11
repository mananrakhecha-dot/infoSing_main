import React, { useRef, useState, useCallback, useEffect } from 'react';
import SignatureCanvas from 'react-signature-canvas';

interface Props {
  fieldType: 'signature' | 'initials';
  onConfirm: (base64: string) => void;
  onCancel: () => void;
}

type Tab = 'draw' | 'type' | 'upload';

const TAB_CONFIG: { id: Tab; label: string; icon: string }[] = [
  {
    id: 'draw',
    label: 'Draw',
    icon: 'M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z',
  },
  {
    id: 'type',
    label: 'Type',
    icon: 'M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z',
  },
  {
    id: 'upload',
    label: 'Upload',
    icon: 'M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12',
  },
];

export function SignatureCaptureModal({ fieldType, onConfirm, onCancel }: Props) {
  const [tab, setTab] = useState<Tab>('draw');
  const [typedText, setTypedText] = useState('');
  const [typePreview, setTypePreview] = useState<string | null>(null);
  const [uploadPreview, setUploadPreview] = useState<string | null>(null);
  const [drawHasSig, setDrawHasSig] = useState(false);
  const sigPadRef = useRef<SignatureCanvas>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Render typed text to offscreen canvas
  useEffect(() => {
    if (!typedText.trim()) { setTypePreview(null); return; }
    const canvas = document.createElement('canvas');
    canvas.width = 400; canvas.height = 120;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 400, 120);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 400, 120);
    ctx.fillStyle = '#1a1a2e';
    ctx.font = "600 48px 'Dancing Script', cursive";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(typedText, 200, 60);
    setTypePreview(canvas.toDataURL('image/png'));
  }, [typedText]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { return; }
    const reader = new FileReader();
    reader.onload = () => setUploadPreview(reader.result as string);
    reader.readAsDataURL(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => setUploadPreview(reader.result as string);
    reader.readAsDataURL(file);
  };

  const handleConfirm = useCallback(() => {
    if (tab === 'draw') {
      if (!sigPadRef.current || sigPadRef.current.isEmpty()) return;
      onConfirm(sigPadRef.current.toDataURL('image/png'));
    } else if (tab === 'type') {
      if (!typePreview) return;
      onConfirm(typePreview);
    } else {
      if (!uploadPreview) return;
      onConfirm(uploadPreview);
    }
  }, [tab, uploadPreview, typePreview, onConfirm]);

  const canConfirm =
    tab === 'draw' ? drawHasSig
    : tab === 'type' ? !!typePreview
    : !!uploadPreview;

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-modal w-full max-w-lg">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div>
            <h2 className="font-bold text-gray-900 text-lg leading-tight">
              {fieldType === 'initials' ? 'Add Initials' : 'Add Signature'}
            </h2>
            <p className="text-xs text-gray-400 mt-0.5">Choose how you'd like to sign</p>
          </div>
          <button
            onClick={onCancel}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
            aria-label="Close"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </div>

        {/* Tab bar */}
        <div className="flex border-b border-gray-100 px-2 pt-1 gap-1">
          {TAB_CONFIG.map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium rounded-t-lg transition-all duration-150 ${
                tab === t.id
                  ? 'text-brand-700 border-b-2 border-brand-600 bg-brand-50/60'
                  : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'
              }`}
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d={t.icon}/>
              </svg>
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-6 space-y-4">

          {/* ── Draw tab ── */}
          {tab === 'draw' && (
            <>
              <div className="border-2 border-gray-200 rounded-xl overflow-hidden bg-white touch-none hover:border-gray-300 transition-colors">
                <SignatureCanvas
                  ref={sigPadRef}
                  canvasProps={{ width: 468, height: 160, className: 'w-full h-full' }}
                  backgroundColor="white"
                  onEnd={() => setDrawHasSig(true)}
                />
              </div>
              <div className="flex items-center justify-between">
                <p className="text-xs text-gray-400">Use mouse, stylus, or touch to draw</p>
                <button
                  className="text-xs text-red-400 hover:text-red-600 font-medium transition-colors"
                  onClick={() => { sigPadRef.current?.clear(); setDrawHasSig(false); }}
                >
                  Clear
                </button>
              </div>
            </>
          )}

          {/* ── Type tab ── */}
          {tab === 'type' && (
            <>
              <div>
                <label className="label">
                  {fieldType === 'initials' ? 'Your initials' : 'Your full name'}
                </label>
                <input
                  type="text"
                  className="input text-lg"
                  placeholder={fieldType === 'initials' ? 'e.g. JD' : 'e.g. Jane Doe'}
                  value={typedText}
                  onChange={e => setTypedText(e.target.value)}
                  autoFocus
                />
              </div>
              <div>
                <label className="label">Preview</label>
                {typePreview ? (
                  <div className="border border-gray-200 rounded-xl overflow-hidden bg-white p-2">
                    <img src={typePreview} alt="signature preview" className="w-full h-24 object-contain" />
                  </div>
                ) : (
                  <div className="border-2 border-dashed border-gray-200 rounded-xl h-24 flex items-center justify-center">
                    <p className="text-gray-400 text-sm">Preview will appear here</p>
                  </div>
                )}
                <p className="text-xs text-gray-400 mt-1.5">Rendered in Dancing Script handwriting font</p>
              </div>
            </>
          )}

          {/* ── Upload tab ── */}
          {tab === 'upload' && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg"
                className="hidden"
                onChange={handleFileUpload}
              />
              {uploadPreview ? (
                <div className="space-y-3">
                  <div className="border border-gray-200 rounded-xl overflow-hidden bg-white p-3">
                    <img src={uploadPreview} alt="uploaded signature" className="max-h-32 mx-auto object-contain" />
                  </div>
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-gray-500">Image ready to use</p>
                    <button
                      className="text-xs text-red-400 hover:text-red-600 font-medium transition-colors"
                      onClick={() => setUploadPreview(null)}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  onDrop={handleDrop}
                  onDragOver={e => e.preventDefault()}
                  onClick={() => fileInputRef.current?.click()}
                  className="flex flex-col items-center justify-center border-2 border-dashed border-gray-200 rounded-xl cursor-pointer hover:border-brand-300 hover:bg-brand-50/30 transition-all duration-200 min-h-[160px]"
                >
                  <svg className="w-10 h-10 text-gray-300 mb-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"/>
                  </svg>
                  <p className="text-sm font-medium text-gray-600">Drop image here or <span className="text-brand-600">browse</span></p>
                  <p className="text-xs text-gray-400 mt-1">PNG or JPG · Transparent background works best</p>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex gap-3 px-6 pb-6">
          <button className="btn-secondary" onClick={onCancel}>Cancel</button>
          <button
            className="btn-primary flex-1 justify-center"
            onClick={handleConfirm}
            disabled={!canConfirm}
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
            Use this {fieldType === 'initials' ? 'Initials' : 'Signature'}
          </button>
        </div>
      </div>
    </div>
  );
}
