import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import ReactDOM from 'react-dom';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { StatusBadge } from '../components/StatusBadge';
import { envelopeApi, folderApi, Envelope, Folder } from '../api/envelopes';
import { orgApi, TeamEnvelope } from '../api/org';
import { useAuth } from '../hooks/useAuth';
import { useSocket } from '../hooks/useSocket';
import toast from 'react-hot-toast';

const PAGE_SIZE = 8;

// ── Types ────────────────────────────────────────────────────────────────────
type StatusFilter = 'all' | 'COMPLETED' | 'SENT' | 'DELIVERED' | 'DRAFT' | 'VOIDED' | 'DECLINED';
type DateMode     = 'after' | 'before' | 'on';
interface DateFilter { mode: DateMode; date: string; }

// ── Folder icon ───────────────────────────────────────────────────────────────
function FolderDot({ color, size = 14 }: { color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
      <path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V7z"/>
    </svg>
  );
}

// ── Move to folder modal ──────────────────────────────────────────────────────
const FOLDER_COLOR_SWATCHES = [
  { hex: '#7c3aed', label: 'Purple' },
  { hex: '#2563eb', label: 'Blue'   },
  { hex: '#16a34a', label: 'Green'  },
  { hex: '#dc2626', label: 'Red'    },
  { hex: '#d97706', label: 'Amber'  },
  { hex: '#475569', label: 'Slate'  },
];

function MoveToFolderModal({
  envelopeId,
  currentFolderId,
  folders: initialFolders,
  onMove,
  onClose,
}: {
  envelopeId: string;
  currentFolderId: string | null | undefined;
  folders: Folder[];
  onMove: (envelopeId: string, folderId: string | null) => Promise<void>;
  onClose: () => void;
}) {
  const [working,   setWorking]   = useState(false);
  const [folders,   setFolders]   = useState<Folder[]>(initialFolders);
  const [creating,  setCreating]  = useState(false);
  const [newName,   setNewName]   = useState('');
  const [newColor,  setNewColor]  = useState('#7c3aed');
  const [createBusy, setCreateBusy] = useState(false);
  const newNameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (creating) setTimeout(() => newNameRef.current?.focus(), 50);
  }, [creating]);

  const handle = async (folderId: string | null) => {
    setWorking(true);
    try { await onMove(envelopeId, folderId); onClose(); }
    finally { setWorking(false); }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreateBusy(true);
    try {
      const res = await folderApi.create(newName.trim(), newColor);
      const folder = res.data;
      setFolders(prev => [...prev, folder]);
      setCreating(false);
      setNewName('');
      // Auto-move into the newly created folder
      await handle(folder.id);
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to create folder');
    } finally {
      setCreateBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xs mx-4 overflow-hidden" onClick={e => e.stopPropagation()}>

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h3 className="text-base font-bold text-gray-900">Move to Folder</h3>
          <button onClick={onClose} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-400 transition-colors">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </div>

        {/* List */}
        <div className="px-3 py-3 space-y-0.5" style={{ maxHeight: 280, overflowY: 'auto' }}>
          {/* No folder */}
          <button
            onClick={() => handle(null)}
            disabled={working || !currentFolderId}
            className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm text-left transition-colors ${
              !currentFolderId ? 'bg-gray-100 text-gray-800 font-semibold cursor-default' : 'hover:bg-gray-50 text-gray-700'
            }`}
          >
            <svg className="w-4 h-4 text-gray-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
            </svg>
            <span className="flex-1">No folder (All Documents)</span>
            {!currentFolderId && <span className="text-xs text-gray-500 font-medium">Current</span>}
          </button>

          {/* Folder list */}
          {folders.map(f => (
            <button
              key={f.id}
              onClick={() => handle(f.id)}
              disabled={working || currentFolderId === f.id}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm text-left transition-colors ${
                currentFolderId === f.id ? 'bg-gray-100 text-gray-800 font-semibold cursor-default' : 'hover:bg-gray-50 text-gray-700'
              }`}
            >
              <FolderDot color={f.color} size={15}/>
              <span className="flex-1 truncate">{f.name}</span>
              {currentFolderId === f.id && <span className="text-xs text-gray-500 font-medium">Current</span>}
            </button>
          ))}

          {/* Inline create-folder form */}
          {creating ? (
            <form onSubmit={handleCreate} className="mt-2 px-3 py-3 rounded-xl border border-gray-200 bg-gray-50 space-y-3">
              <p className="text-xs font-semibold text-gray-600">New folder</p>
              <input
                ref={newNameRef}
                type="text"
                value={newName}
                onChange={e => setNewName(e.target.value)}
                placeholder="Folder name"
                className="input text-sm py-2"
                maxLength={50}
              />
              <div className="flex items-center gap-2">
                <p className="text-xs text-gray-400 mr-1">Color</p>
                {FOLDER_COLOR_SWATCHES.map(c => (
                  <button key={c.hex} type="button" onClick={() => setNewColor(c.hex)}
                    className="w-5 h-5 rounded-full transition-all flex-shrink-0"
                    style={{
                      backgroundColor: c.hex,
                      outline: newColor === c.hex ? `2px solid ${c.hex}` : 'none',
                      outlineOffset: 2,
                      opacity: newColor === c.hex ? 1 : 0.55,
                    }}
                    title={c.label}
                  />
                ))}
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => { setCreating(false); setNewName(''); }}
                  className="flex-1 py-1.5 text-xs font-medium text-gray-500 rounded-lg border border-gray-200 hover:bg-white transition-colors">
                  Cancel
                </button>
                <button type="submit" disabled={!newName.trim() || createBusy}
                  className="flex-1 py-1.5 text-xs font-semibold text-white rounded-lg bg-gray-800 hover:bg-gray-900 disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5">
                  {createBusy ? <><span className="w-3 h-3 border-2 border-white/40 border-t-white rounded-full animate-spin" />Creating…</> : 'Create & Move'}
                </button>
              </div>
            </form>
          ) : (
            <button
              onClick={() => setCreating(true)}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm text-gray-500 hover:bg-gray-50 hover:text-gray-700 transition-colors text-left mt-1"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4"/>
              </svg>
              New folder
            </button>
          )}
        </div>

        <div className="px-5 py-3 border-t border-gray-100">
          <button onClick={onClose} className="btn-secondary w-full text-sm">Cancel</button>
        </div>
      </div>
    </div>
  );
}

// ── Bulk move modal (with inline create-folder) ───────────────────────────────
const BULK_FOLDER_COLORS = [
  { hex: '#16a34a', label: 'Green'  },
  { hex: '#2563eb', label: 'Blue'   },
  { hex: '#7c3aed', label: 'Purple' },
  { hex: '#d97706', label: 'Amber'  },
  { hex: '#dc2626', label: 'Red'    },
  { hex: '#475569', label: 'Slate'  },
];

function BulkMoveModal({ count, folders, working, onMove, onCreateAndMove, onClose }: {
  count: number;
  folders: Folder[];
  working: boolean;
  onMove: (folderId: string | null) => Promise<void>;
  onCreateAndMove: (name: string, color: string) => Promise<void>;
  onClose: () => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null | undefined>(undefined); // undefined = nothing chosen
  const [creating, setCreating]     = useState(false);
  const [newName, setNewName]       = useState('');
  const [newColor, setNewColor]     = useState('#16a34a');
  const [saving, setSaving]         = useState(false);

  const handleConfirmMove = async () => {
    if (selectedId === undefined) return;
    await onMove(selectedId);
  };

  const handleCreate = async () => {
    if (!newName.trim()) return;
    setSaving(true);
    try { await onCreateAndMove(newName.trim(), newColor); }
    catch { toast.error('Failed to create folder'); }
    finally { setSaving(false); }
  };

  const canMove = selectedId !== undefined && !working;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm"
      onClick={() => !working && !saving && onClose()}
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 flex flex-col" style={{ maxHeight: '80vh' }} onClick={e => e.stopPropagation()}>

        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-5 pb-4 border-b border-gray-100">
          <div>
            <h3 className="text-[15px] font-bold text-gray-900">Move to Folder</h3>
            {count > 0 && <p className="text-xs text-gray-400 mt-0.5">{count} document{count !== 1 ? 's' : ''} will be moved</p>}
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/>
            </svg>
          </button>
        </div>

        {/* Folder list or create form */}
        {!creating ? (
          <div className="flex-1 overflow-y-auto py-1">
            {/* "No folder" / remove from folder option */}
            <button
              onClick={() => setSelectedId(null)}
              className={`w-full flex items-center gap-3 px-5 py-3 text-sm text-left transition-colors ${
                selectedId === null ? 'bg-gray-100 text-gray-900 font-semibold' : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              <svg className="w-4 h-4 text-gray-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
              </svg>
              <span className="flex-1">No folder (All Documents)</span>
              {selectedId === null && (
                <svg className="w-4 h-4 text-brand-600 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/>
                </svg>
              )}
            </button>

            {/* User folders */}
            {folders.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 px-4 text-center">
                <div className="w-10 h-10 bg-gray-50 rounded-xl flex items-center justify-center mb-2 border border-gray-100">
                  <svg className="w-5 h-5 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V7z"/>
                  </svg>
                </div>
                <p className="text-xs text-gray-500 font-medium">No folders yet</p>
                <p className="text-[11px] text-gray-400 mt-0.5">Create one below to get started</p>
              </div>
            ) : (
              folders.map(f => (
                <button
                  key={f.id}
                  onClick={() => setSelectedId(f.id)}
                  className={`w-full flex items-center gap-3 px-5 py-3 text-sm text-left transition-colors ${
                    selectedId === f.id ? 'bg-gray-100 text-gray-900 font-semibold' : 'text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  <svg className="w-4 h-4 text-gray-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V7z"/>
                  </svg>
                  <span className="flex-1 truncate">{f.name}</span>
                  {selectedId === f.id && (
                    <svg className="w-4 h-4 text-brand-600 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/>
                    </svg>
                  )}
                </button>
              ))
            )}
          </div>
        ) : (
          /* Inline create-folder form */
          <div className="flex-1 px-5 py-4 space-y-3">
            <p className="text-xs font-semibold text-gray-700">New Folder</p>
            <input
              className="input text-sm"
              placeholder="Folder name…"
              value={newName}
              onChange={e => setNewName(e.target.value)}
              autoFocus
              maxLength={100}
              onKeyDown={e => { if (e.key === 'Enter' && newName.trim()) handleCreate(); if (e.key === 'Escape') setCreating(false); }}
            />
            <div>
              <p className="text-[11px] text-gray-400 mb-1.5">Colour</p>
              <div className="flex gap-2">
                {BULK_FOLDER_COLORS.map(c => (
                  <button
                    key={c.hex}
                    onClick={() => setNewColor(c.hex)}
                    className={`w-6 h-6 rounded-full transition-all flex-shrink-0 ${newColor === c.hex ? 'ring-2 ring-offset-1 ring-gray-500 scale-110' : 'hover:scale-105'}`}
                    style={{ backgroundColor: c.hex }}
                    title={c.label}
                  />
                ))}
              </div>
            </div>
            {newName && (
              <div className="flex items-center gap-2 px-3 py-2 bg-gray-50 rounded-lg border border-gray-100">
                <FolderDot color={newColor} size={14}/>
                <span className="text-xs text-gray-700 truncate">{newName}</span>
              </div>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="border-t border-gray-100 px-5 py-4">
          {!creating ? (
            <div className="flex items-center justify-between gap-3">
              {/* New Folder — left side */}
              <button
                onClick={() => setCreating(true)}
                disabled={working}
                className="flex items-center gap-1.5 text-sm font-medium text-gray-600 hover:text-gray-900 bg-gray-100 hover:bg-gray-200 px-3 py-2 rounded-lg transition-colors disabled:opacity-50"
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4"/>
                </svg>
                New Folder
              </button>
              {/* Cancel + Move — right side */}
              <div className="flex items-center gap-2">
                <button
                  onClick={onClose}
                  disabled={working}
                  className="px-4 py-2 text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleConfirmMove}
                  disabled={!canMove}
                  className="px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
                >
                  {working ? (
                    <>
                      <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg>
                      Moving…
                    </>
                  ) : 'Move'}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-end gap-2">
              <button
                onClick={() => { setCreating(false); setNewName(''); setNewColor('#16a34a'); }}
                disabled={saving}
                className="px-4 py-2 text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
              >
                Back
              </button>
              <button
                onClick={handleCreate}
                disabled={saving || !newName.trim()}
                className="px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
              >
                {saving ? (
                  <>
                    <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg>
                    Creating…
                  </>
                ) : 'Create & Move'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Action menu ───────────────────────────────────────────────────────────────
function ActionMenu({ envelope, folders, currentUserId, onRename, onToggleImportant, onDelete, onMoveToFolder, onClose, anchor }: {
  envelope: Envelope & { important: boolean };
  folders: Folder[];
  currentUserId: string;
  onRename: (id: string, current: string) => void;
  onToggleImportant: (id: string) => void;
  onDelete: (id: string, subject: string) => void;
  onMoveToFolder: (envelopeId: string) => void;
  onClose: () => void;
  anchor: DOMRect;
}) {
  const navigate = useNavigate();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const s = () => onClose();
    document.addEventListener('mousedown', h);
    window.addEventListener('scroll', s, true);
    window.addEventListener('resize', s);
    return () => {
      document.removeEventListener('mousedown', h);
      window.removeEventListener('scroll', s, true);
      window.removeEventListener('resize', s);
    };
  }, [onClose]);

  const actions = [
    ...(envelope.status === 'DRAFT' ? [{
      label: 'Continue Editing',
      icon: <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>,
      desc: 'Resume the wizard from where you left off',
      onClick: () => { navigate(`/envelopes/new?resume=${envelope.id}`); onClose(); },
      color: 'text-brand-600',
    }] : []),
    {
      label: 'View Details',
      icon: <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>,
      desc: 'Signers, recipients & documents',
      onClick: () => { navigate(`/envelopes/${envelope.id}`); onClose(); },
      color: 'text-gray-700',
    },
    {
      label: 'Edit Document',
      icon: <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>,
      desc: 'Rename, change description',
      onClick: () => { onRename(envelope.id, envelope.subject); onClose(); },
      color: 'text-gray-700',
    },
    {
      label: 'Move to Folder',
      icon: <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V7z"/></svg>,
      desc: folders.length === 0 ? 'Create a folder first' : 'Organise into a folder',
      onClick: () => { onMoveToFolder(envelope.id); onClose(); },
      color: 'text-gray-700',
    },
    {
      label: envelope.important ? 'Remove from Important' : 'Mark as Important',
      icon: <svg className="w-4 h-4" fill={envelope.important ? 'currentColor' : 'none'} viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z"/></svg>,
      desc: envelope.important ? 'Remove from starred list' : 'Save to important list',
      onClick: () => { onToggleImportant(envelope.id); onClose(); },
      color: envelope.important ? 'text-amber-600' : 'text-gray-700',
    },
    {
      label: 'Copy Link',
      icon: <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"/></svg>,
      desc: 'Copy envelope link to clipboard',
      onClick: () => { navigator.clipboard.writeText(`${window.location.origin}/envelopes/${envelope.id}`); toast.success('Link copied'); onClose(); },
      color: 'text-gray-700',
    },
    ...(envelope.sender_id === currentUserId && envelope.status === 'DRAFT' ? [{
      label: 'Delete',
      icon: <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>,
      desc: 'Permanently delete this envelope',
      onClick: () => { onDelete(envelope.id, envelope.subject); onClose(); },
      color: 'text-red-600',
    }] : []),
  ];

  // Compute fixed position: prefer below the button, right-aligned; flip up if near viewport bottom
  const menuW = 224; // w-56
  const gap = 6;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const estimatedH = actions.length * 56 + 8; // rough height

  let left = anchor.right - menuW;
  if (left < 8) left = 8;
  if (left + menuW > vw - 8) left = vw - menuW - 8;

  let top = anchor.bottom + gap;
  if (top + estimatedH > vh - 8) top = anchor.top - estimatedH - gap;
  if (top < 8) top = 8;

  return ReactDOM.createPortal(
    <div
      ref={ref}
      style={{ position: 'fixed', top, left, width: menuW, zIndex: 9999 }}
      className="bg-white rounded-xl border border-gray-200 shadow-xl overflow-hidden"
    >
      <div className="py-1">
        {actions.map((a, i) => (
          <button key={i} onClick={a.onClick} className="w-full flex items-start gap-3 px-4 py-2.5 hover:bg-gray-50 transition-colors text-left">
            <span className={`mt-0.5 flex-shrink-0 ${a.color}`}>{a.icon}</span>
            <div>
              <p className={`text-sm font-medium ${a.color}`}>{a.label}</p>
              <p className="text-xs text-gray-400 leading-tight">{a.desc}</p>
            </div>
          </button>
        ))}
      </div>
    </div>,
    document.body
  );
}

// ── Rename modal ──────────────────────────────────────────────────────────────
function RenameModal({ id, current, onSave, onClose }: {
  id: string; current: string;
  onSave: (id: string, subject: string) => Promise<void>;
  onClose: () => void;
}) {
  const [subject, setSub] = useState(current);
  const [saving, setSaving] = useState(false);

  const handle = async () => {
    if (!subject.trim()) { toast.error('Subject cannot be empty'); return; }
    setSaving(true);
    try { await onSave(id, subject.trim()); onClose(); }
    finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 p-6" onClick={e => e.stopPropagation()}>
        <h3 className="text-lg font-bold text-gray-900 mb-1">Edit Document</h3>
        <p className="text-sm text-gray-500 mb-5">Update the subject of this envelope.</p>
        <label className="label">Subject</label>
        <input className="input mt-1" value={subject} onChange={e => setSub(e.target.value)} autoFocus onKeyDown={e => { if (e.key === 'Enter') handle(); }}/>
        <div className="flex gap-3 mt-6">
          <button onClick={onClose} className="btn-secondary flex-1 text-sm">Cancel</button>
          <button onClick={handle} disabled={saving} className="btn-primary flex-1 text-sm">{saving ? 'Saving...' : 'Save changes'}</button>
        </div>
      </div>
    </div>
  );
}

// ── Status dropdown ───────────────────────────────────────────────────────────
function StatusDropdown({ value, counts, onChange }: {
  value: StatusFilter; counts: Record<string, number>; onChange: (v: StatusFilter) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const total = Object.values(counts).reduce((a,b)=>a+b,0);
  const options: { key: StatusFilter; label: string; dot: string; count?: number }[] = [
    { key: 'all',       label: 'All envelopes', dot: 'bg-gray-400',  count: total },
    { key: 'COMPLETED', label: 'Completed',     dot: 'bg-brand-500', count: counts.COMPLETED || 0 },
    { key: 'SENT',      label: 'In Progress',   dot: 'bg-blue-500',  count: (counts.SENT||0)+(counts.DELIVERED||0) },
    { key: 'DRAFT',     label: 'Draft',         dot: 'bg-gray-400',  count: counts.DRAFT    || 0 },
    { key: 'VOIDED',   label: 'Voided',        dot: 'bg-red-400',   count: counts.VOIDED   || 0 },
    { key: 'DECLINED', label: 'Declined',      dot: 'bg-orange-400',count: counts.DECLINED || 0 },
  ];
  const active = options.find(o => o.key === value);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(v=>!v)}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${
          value !== 'all' ? 'bg-brand-50 border-brand-200 text-brand-700' : 'bg-white border-gray-200 text-gray-600 hover:border-gray-300 hover:bg-gray-50'
        }`}
      >
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><circle cx="12" cy="12" r="3"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M4.93 4.93a10 10 0 0 0 0 14.14"/></svg>
        {active?.label ?? 'Status'}
        <svg className={`w-3 h-3 transition-transform ${open?'rotate-180':''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6"/></svg>
      </button>
      {open && (
        <div className="absolute top-full left-0 mt-1.5 z-40 bg-white border border-gray-200 rounded-xl shadow-lg overflow-hidden w-52">
          <div className="px-3 py-2 text-xs font-semibold text-gray-400 uppercase tracking-wider border-b border-gray-100">Filter by status</div>
          {options.map((opt) => (
            <React.Fragment key={opt.key}>
              <button
                onClick={() => { onChange(opt.key); setOpen(false); }}
                className={`w-full flex items-center justify-between px-3 py-2 text-xs text-left transition-colors hover:bg-gray-50 ${value===opt.key?'bg-brand-50':''}`}
              >
                <span className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full flex-shrink-0 ${opt.dot}`}/>
                  {opt.label}
                </span>
                <span className="flex items-center gap-1.5">
                  {opt.count !== undefined && <span className="text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded-full">{opt.count}</span>}
                  {value === opt.key && <span className="text-brand-600 font-bold">✓</span>}
                </span>
              </button>
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Recipient dropdown ────────────────────────────────────────────────────────
function RecipientDropdown({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen]   = useState(false);
  const [input, setInput] = useState(value);
  const ref     = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 50); }, [open]);
  const apply = () => { onChange(input.trim()); setOpen(false); };
  const clear = (e: React.MouseEvent) => { e.stopPropagation(); setInput(''); onChange(''); };
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(v=>!v)} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${value?'bg-purple-50 border-purple-200 text-purple-700':'bg-white border-gray-200 text-gray-600 hover:border-gray-300 hover:bg-gray-50'}`}>
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/></svg>
        {value ? (value.length>16?value.slice(0,16)+'…':value) : 'Recipient'}
        {value ? <span onClick={clear} className="ml-0.5 hover:text-purple-900">✕</span>
               : <svg className={`w-3 h-3 transition-transform ${open?'rotate-180':''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6"/></svg>}
      </button>
      {open && (
        <div className="absolute top-full left-0 mt-1.5 z-40 bg-white border border-gray-200 rounded-xl shadow-lg p-3 w-64">
          <p className="text-xs font-semibold text-gray-700 mb-2">Search by recipient name or email</p>
          <div className="flex items-center gap-2 bg-gray-50 border border-gray-200 rounded-lg px-2.5 py-1.5 focus-within:border-purple-400 focus-within:bg-white transition-all">
            <svg className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
            <input ref={inputRef} className="bg-transparent border-none outline-none text-xs text-gray-800 w-full placeholder-gray-400" placeholder="name or email…" value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => { if(e.key==='Enter') apply(); if(e.key==='Escape') setOpen(false); }}/>
          </div>
          <div className="flex gap-2 mt-3">
            <button onClick={() => setOpen(false)} className="flex-1 py-1.5 text-xs rounded-lg bg-gray-100 text-gray-600 hover:bg-gray-200 transition-colors">Cancel</button>
            <button onClick={apply} className="flex-1 py-1.5 text-xs rounded-lg bg-purple-600 text-white font-medium hover:bg-purple-700 transition-colors">Apply</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Date dropdown ─────────────────────────────────────────────────────────────
function DateDropdown({ value, onChange }: { value: DateFilter | null; onChange: (v: DateFilter | null) => void }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<DateMode>('after');
  const [date, setDate] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  const apply = () => { if (!date) return; onChange({ mode, date }); setOpen(false); };
  const clear = (e: React.MouseEvent) => { e.stopPropagation(); setDate(''); onChange(null); };
  const label = value ? `${value.mode} ${new Date(value.date).toLocaleDateString('en-IN')}` : 'Date';
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(v=>!v)} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${value?'bg-blue-50 border-blue-200 text-blue-700':'bg-white border-gray-200 text-gray-600 hover:border-gray-300 hover:bg-gray-50'}`}>
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
        {label}
        {value ? <span onClick={clear} className="ml-0.5 hover:text-blue-900">✕</span>
               : <svg className={`w-3 h-3 transition-transform ${open?'rotate-180':''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6"/></svg>}
      </button>
      {open && (
        <div className="absolute top-full left-0 mt-1.5 z-40 bg-white border border-gray-200 rounded-xl shadow-lg p-3 w-56">
          <p className="text-xs font-semibold text-gray-700 mb-2">Filter by date created</p>
          <div className="flex gap-1.5 mb-3">
            {(['after','before','on'] as DateMode[]).map(m => (
              <button key={m} onClick={() => setMode(m)} className={`flex-1 py-1 text-xs rounded-lg border font-medium transition-all capitalize ${mode===m?'bg-blue-50 border-blue-300 text-blue-700':'bg-white border-gray-200 text-gray-500 hover:border-gray-300'}`}>{m}</button>
            ))}
          </div>
          <input type="date" className="w-full border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs text-gray-800 outline-none focus:border-blue-400 transition-colors" value={date} onChange={e=>setDate(e.target.value)}/>
          <div className="flex gap-2 mt-3">
            <button onClick={() => setOpen(false)} className="flex-1 py-1.5 text-xs rounded-lg bg-gray-100 text-gray-600 hover:bg-gray-200 transition-colors">Cancel</button>
            <button onClick={apply} className="flex-1 py-1.5 text-xs rounded-lg bg-blue-600 text-white font-medium hover:bg-blue-700 transition-colors">Apply</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Dashboard ─────────────────────────────────────────────────────────────────
export function Dashboard() {
  const { user }           = useAuth();
  const { joinDashboard, on } = useSocket();
  const [searchParams]     = useSearchParams();
  const selectedFolderId   = searchParams.get('folder');

  const [envelopes, setEnvelopes]   = useState<Envelope[]>([]);
  const [folders, setFolders]       = useState<Folder[]>([]);
  const [loading, setLoading]       = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [openMenu, setOpenMenu]     = useState<string | null>(null);
  const [menuAnchor, setMenuAnchor] = useState<DOMRect | null>(null);
  const [renameModal, setRenameModal]   = useState<{ id: string; current: string } | null>(null);
  const [deleteModal, setDeleteModal]   = useState<{ id: string; subject: string } | null>(null);
  const [deleting, setDeleting]         = useState(false);
  const [moveModal, setMoveModal]       = useState<string | null>(null);

  const [selectedIds, setSelectedIds]       = useState<Set<string>>(new Set());
  const [bulkDeleteModal, setBulkDeleteModal] = useState(false);
  const [bulkVoidModal, setBulkVoidModal]     = useState(false);
  const [bulkVoidReason, setBulkVoidReason]   = useState('');
  const [bulkMoveModal, setBulkMoveModal]     = useState(false);
  const [bulkWorking, setBulkWorking]         = useState(false);

  const [important, setImportant] = useState<Set<string>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem('important_envelopes') || '[]')); }
    catch { return new Set(); }
  });

  const [tab, setTab]                         = useState<'mine' | 'team'>('mine');
  const [teamEnvelopes, setTeamEnvelopes]     = useState<TeamEnvelope[]>([]);
  const [teamLoading, setTeamLoading]         = useState(false);
  const [teamFetched, setTeamFetched]         = useState(false);

  const [searchQ, setSearchQ] = useState('');
  const [statusF, setStatusF] = useState<StatusFilter>('all');
  const [recipF,  setRecipF]  = useState('');
  const [dateF,   setDateF]   = useState<DateFilter | null>(null);
  const [page,    setPage]    = useState(1);

  const mountedRef = useRef(true);
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);

  const fetchEnvelopes = useCallback(async () => {
    try {
      const res = await envelopeApi.list();
      if (mountedRef.current) { setEnvelopes(res.data); setFetchError(false); }
    } catch {
      if (mountedRef.current) setFetchError(true);
    }
    finally { if (mountedRef.current) setLoading(false); }
  }, []);

  const fetchFolders = useCallback(async () => {
    try { const res = await folderApi.list(); if (mountedRef.current) setFolders(res.data); }
    catch { /* ignore */ }
  }, []);

  useEffect(() => { fetchEnvelopes(); fetchFolders(); }, [fetchEnvelopes, fetchFolders]);

  // Auto-retry once after a 3-second delay if the first fetch failed
  useEffect(() => {
    if (!fetchError) return;
    const t = setTimeout(() => { setLoading(true); setFetchError(false); fetchEnvelopes(); }, 3000);
    return () => clearTimeout(t);
  }, [fetchError, fetchEnvelopes]);

  const fetchTeamEnvelopes = useCallback(async () => {
    setTeamLoading(true);
    try {
      const data = await orgApi.getTeamEnvelopes();
      if (mountedRef.current) setTeamEnvelopes(data);
    } catch { /* ignore */ }
    finally { if (mountedRef.current) { setTeamLoading(false); setTeamFetched(true); } }
  }, []);

  useEffect(() => {
    if (tab === 'team' && !teamFetched) fetchTeamEnvelopes();
  }, [tab, teamFetched, fetchTeamEnvelopes]);

  useEffect(() => {
    if (!user) return;
    joinDashboard(user.id);
    const offSigned    = on('envelope:recipient_signed', () => { fetchEnvelopes(); toast('A recipient just signed'); });
    const offCompleted = on('envelope:completed', () => { fetchEnvelopes(); toast.success('Envelope completed! 🎉'); });
    return () => { offSigned(); offCompleted(); };
  }, [user, joinDashboard, on, fetchEnvelopes]);

  // Sync ?status= URL param (set by sidebar Voided / Declined links) into the filter state
  useEffect(() => {
    const s = searchParams.get('status');
    if (s === 'VOIDED' || s === 'DECLINED') setStatusF(s);
  }, [searchParams]);

  useEffect(() => { setSelectedIds(new Set()); setPage(1); }, [searchQ, statusF, recipF, dateF, selectedFolderId]);

  const statusCounts = envelopes.reduce((acc, e) => { acc[e.status] = (acc[e.status]||0)+1; return acc; }, {} as Record<string,number>);

  const handleToggleImportant = (id: string) => {
    setImportant(prev => {
      const next = new Set(prev);
      if (next.has(id)) { next.delete(id); toast('Removed from important'); }
      else { next.add(id); toast.success('Marked as important ⭐'); }
      localStorage.setItem('important_envelopes', JSON.stringify([...next]));
      return next;
    });
  };

  const handleDelete = async (id: string) => {
    setDeleting(true);
    try {
      await envelopeApi.delete(id);
      await fetchEnvelopes();
      toast.success('Envelope deleted');
      setDeleteModal(null);
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to delete');
    } finally { setDeleting(false); }
  };

  const handleSaveEdit = async (id: string, subject: string) => {
    try { await envelopeApi.update(id, { subject }); await fetchEnvelopes(); toast.success('Updated'); }
    catch { toast.error('Failed to update'); }
  };

  const handleMoveEnvelope = async (envelopeId: string, folderId: string | null) => {
    try {
      await folderApi.moveEnvelope(envelopeId, folderId);
      await Promise.all([fetchEnvelopes(), fetchFolders()]);
      window.dispatchEvent(new CustomEvent('folders-changed'));
      const name = folderId ? folders.find(f=>f.id===folderId)?.name : null;
      toast.success(name ? `Moved to "${name}"` : 'Removed from folder');
    } catch { toast.error('Failed to move'); }
  };

  const clearAllFilters = () => { setSearchQ(''); setStatusF('all'); setRecipF(''); setDateF(null); setSelectedIds(new Set()); setPage(1); };
  const hasFilters = searchQ || statusF !== 'all' || recipF || dateF;

  const shownEnvelopes = useMemo(() =>
    [...envelopes]
      .sort((a,b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .filter(e => {
        if (selectedFolderId !== null && e.folder_id !== selectedFolderId) return false;
        if (statusF === 'SENT') { if (e.status !== 'SENT' && e.status !== 'DELIVERED') return false; }
        else if (statusF !== 'all') { if (e.status !== statusF) return false; }
        if (dateF) {
          const ed = new Date(e.created_at).setHours(0,0,0,0);
          const fd = new Date(dateF.date).setHours(0,0,0,0);
          if (dateF.mode==='after'  && ed<=fd) return false;
          if (dateF.mode==='before' && ed>=fd) return false;
          if (dateF.mode==='on'     && ed!==fd) return false;
        }
        if (searchQ && !e.subject.toLowerCase().includes(searchQ.toLowerCase())) return false;
        if (recipF) {
          const q = recipF.toLowerCase();
          if (!(e.recipient_names?.toLowerCase().includes(q) || e.recipient_emails?.toLowerCase().includes(q))) return false;
        }
        return true;
      })
      .map(e => ({ ...e, important: important.has(e.id) })),
    [envelopes, selectedFolderId, statusF, dateF, searchQ, recipF, important]
  );

  const totalPages = Math.max(1, Math.ceil(shownEnvelopes.length / PAGE_SIZE));
  const pagedEnvelopes = shownEnvelopes.slice((page-1)*PAGE_SIZE, page*PAGE_SIZE);
  const allVisibleSelected = pagedEnvelopes.length > 0 && pagedEnvelopes.every(e => selectedIds.has(e.id));
  const someSelected = selectedIds.size > 0;
  const ownedSelectedCount = useMemo(
    () => [...selectedIds].filter(id => envelopes.find(e => e.id === id)?.sender_id === user?.id).length,
    [selectedIds, envelopes, user]
  );

  const toggleOne = useCallback((id: string) =>
    setSelectedIds(prev => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; }), []);

  const toggleAll = useCallback(() =>
    setSelectedIds(allVisibleSelected ? new Set() : new Set(pagedEnvelopes.map(e => e.id))),
    [allVisibleSelected, pagedEnvelopes]);

  const handleBulkExportCsv = useCallback(async () => {
    const selected = envelopes.filter(e => selectedIds.has(e.id));
    toast.loading('Preparing export…', { id: 'csv' });
    try {
      const details = await Promise.all(selected.map(e => envelopeApi.get(e.id).then(r => r.data)));
      const q = (s: string) => `"${(s??'').replace(/"/g,'""')}"`;
      const header = ['Envelope ID','Subject','Status','Void Reason','Created At','Completed At','Recipient Name','Recipient Email','Auth Required'];
      const rows: string[][] = [];
      for (const d of details) {
        const base = [q(d.id),q(d.subject),d.status,q(d.void_reason??''),q(new Date(d.created_at).toLocaleString('en-IN')),d.completed_at?q(new Date(d.completed_at).toLocaleString('en-IN')):''];
        if (d.recipients?.length) { for (const r of d.recipients) rows.push([...base,q(r.full_name),q(r.user_email),r.auth_required]); }
        else rows.push([...base,'','','']);
      }
      const csv = [header,...rows].map(r=>r.join(',')).join('\n');
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([csv],{type:'text/csv'})), download: 'documents-export.csv' });
      a.click();
      toast.success(`Exported ${selected.length} document${selected.length!==1?'s':''}`,{id:'csv'});
    } catch { toast.error('Export failed',{id:'csv'}); }
  }, [envelopes, selectedIds]);

  const handleBulkDelete = useCallback(async () => {
    setBulkWorking(true);
    // Only delete DRAFT envelopes that the current user sent — received envelopes
    // and non-draft envelopes cannot be permanently deleted
    const deletable = [...selectedIds].filter(id => {
      const env = envelopes.find(e => e.id === id);
      return env && env.sender_id === user?.id && env.status === 'DRAFT';
    });
    const skipped = selectedIds.size - deletable.length;
    const results = await Promise.allSettled(deletable.map(id => envelopeApi.delete(id)));
    const ok = results.filter(r => r.status === 'fulfilled').length;
    const err = results.filter(r => r.status === 'rejected').length;
    if (deletable.length === 0) {
      toast('No deletable drafts selected — only your own draft envelopes can be deleted', { icon: 'ℹ️' });
    } else if (!err && !skipped) {
      toast.success(`Deleted ${ok} document${ok !== 1 ? 's' : ''}`);
    } else {
      const parts = [];
      if (ok) parts.push(`Deleted ${ok}`);
      if (err) parts.push(`${err} failed`);
      if (skipped) parts.push(`${skipped} skipped (not your draft)`);
      toast(parts.join(' · '), { icon: ok ? '✅' : '⚠️' });
    }
    setBulkDeleteModal(false); setBulkWorking(false); setSelectedIds(new Set()); fetchEnvelopes();
  }, [selectedIds, envelopes, user, fetchEnvelopes]);

  const handleBulkVoid = useCallback(async () => {
    if (!bulkVoidReason.trim()) { toast.error('Reason required'); return; }
    setBulkWorking(true);
    const results = await Promise.allSettled([...selectedIds].map(id => envelopeApi.void(id, bulkVoidReason.trim())));
    const ok = results.filter(r=>r.status==='fulfilled').length;
    const err = results.filter(r=>r.status==='rejected').length;
    if (!err) toast.success(`Voided ${ok} document${ok!==1?'s':''}`);
    else toast.error(`Voided ${ok}, ${err} skipped`);
    setBulkVoidModal(false); setBulkVoidReason(''); setBulkWorking(false); setSelectedIds(new Set()); fetchEnvelopes();
  }, [selectedIds, bulkVoidReason, fetchEnvelopes]);

  const handleBulkMove = useCallback(async (folderId: string | null) => {
    setBulkWorking(true);
    // Only move envelopes this user owns as sender — received envelopes cannot be reorganised
    const ownedIds = [...selectedIds].filter(id => {
      const env = envelopes.find(e => e.id === id);
      return env && env.sender_id === user?.id;
    });
    const skipped = selectedIds.size - ownedIds.length;
    const results = await Promise.allSettled(ownedIds.map(id => folderApi.moveEnvelope(id, folderId)));
    const ok  = results.filter(r => r.status === 'fulfilled').length;
    const err = results.filter(r => r.status === 'rejected').length;
    const name = folderId ? folders.find(f => f.id === folderId)?.name : null;
    if (!err && !skipped) {
      toast.success(name ? `Moved ${ok} document${ok!==1?'s':''} to "${name}"` : `Removed ${ok} from folder`);
    } else if (err) {
      toast.error(`Moved ${ok}, failed ${err}${skipped ? `, skipped ${skipped} (not yours)` : ''}`);
    } else {
      toast.success(`Moved ${ok} document${ok!==1?'s':''}${skipped ? ` — ${skipped} skipped (received, not sent by you)` : ''}`);
    }
    window.dispatchEvent(new CustomEvent('folders-changed'));
    setBulkMoveModal(false); setBulkWorking(false); setSelectedIds(new Set());
    await Promise.all([fetchEnvelopes(), fetchFolders()]);
  }, [selectedIds, envelopes, user, folders, fetchEnvelopes, fetchFolders]);

  const sentCount      = (statusCounts.SENT||0)+(statusCounts.DELIVERED||0);
  const completedCount = statusCounts.COMPLETED || 0;
  const draftCount     = statusCounts.DRAFT || 0;
  const total          = envelopes.length || 1;

  const selectedFolder = folders.find(f => f.id === selectedFolderId);

  return (
    <Layout>
      {/* ── Modals ── */}
      {deleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm" onClick={() => setDeleteModal(null)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 p-6 border border-gray-100" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center flex-shrink-0">
                <svg className="w-5 h-5 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
              </div>
              <div>
                <h3 className="text-base font-semibold text-gray-900">Delete Envelope</h3>
                <p className="text-xs text-gray-400 mt-0.5">This cannot be undone</p>
              </div>
            </div>
            <p className="text-sm text-gray-600 mb-6 leading-relaxed">Delete <span className="font-semibold text-gray-900">"{deleteModal.subject}"</span>? All documents will be permanently removed.</p>
            <div className="flex gap-3">
              <button onClick={() => setDeleteModal(null)} disabled={deleting} className="btn-secondary flex-1">Cancel</button>
              <button onClick={() => handleDelete(deleteModal.id)} disabled={deleting} className="btn-danger flex-1">{deleting?'Deleting...':'Delete'}</button>
            </div>
          </div>
        </div>
      )}

      {bulkDeleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" onClick={() => !bulkWorking && setBulkDeleteModal(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 p-6" onClick={e => e.stopPropagation()}>
            <h3 className="text-base font-semibold text-gray-900 mb-2">Delete {selectedIds.size} document{selectedIds.size!==1?'s':''}?</h3>
            <p className="text-sm text-gray-500 mb-5">This cannot be undone.</p>
            <div className="flex gap-3">
              <button onClick={() => setBulkDeleteModal(false)} disabled={bulkWorking} className="btn-secondary flex-1">Cancel</button>
              <button onClick={handleBulkDelete} disabled={bulkWorking} className="btn-danger flex-1">{bulkWorking?'Deleting…':'Delete'}</button>
            </div>
          </div>
        </div>
      )}

      {bulkVoidModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" onClick={() => !bulkWorking && setBulkVoidModal(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 p-6" onClick={e => e.stopPropagation()}>
            <h3 className="text-base font-semibold text-gray-900 mb-1">Void {selectedIds.size} document{selectedIds.size!==1?'s':''}?</h3>
            <p className="text-xs text-gray-500 mb-4">Completed or already-voided envelopes will be skipped.</p>
            <label className="label">Reason</label>
            <input className="input mt-1 mb-4" placeholder="Enter void reason…" value={bulkVoidReason} onChange={e => setBulkVoidReason(e.target.value)} autoFocus onKeyDown={e => { if(e.key==='Enter'&&bulkVoidReason.trim()) handleBulkVoid(); }}/>
            <div className="flex gap-3">
              <button onClick={() => { setBulkVoidModal(false); setBulkVoidReason(''); }} disabled={bulkWorking} className="btn-secondary flex-1">Cancel</button>
              <button onClick={handleBulkVoid} disabled={bulkWorking||!bulkVoidReason.trim()} className="btn-danger flex-1">{bulkWorking?'Voiding…':'Void'}</button>
            </div>
          </div>
        </div>
      )}

      {bulkMoveModal && (
        <BulkMoveModal
          count={ownedSelectedCount}
          folders={folders}
          working={bulkWorking}
          onMove={handleBulkMove}
          onCreateAndMove={async (name, color) => {
            const res = await folderApi.create(name, color);
            await fetchFolders();
            window.dispatchEvent(new CustomEvent('folders-changed'));
            await handleBulkMove(res.data.id);
          }}
          onClose={() => setBulkMoveModal(false)}
        />
      )}

      {renameModal && (
        <RenameModal id={renameModal.id} current={renameModal.current} onSave={handleSaveEdit} onClose={() => setRenameModal(null)}/>
      )}

      {moveModal && (
        <MoveToFolderModal
          envelopeId={moveModal}
          currentFolderId={envelopes.find(e => e.id === moveModal)?.folder_id}
          folders={folders}
          onMove={handleMoveEnvelope}
          onClose={() => setMoveModal(null)}
        />
      )}

      {/* Portal-rendered action menu — lives outside overflow containers */}
      {openMenu && menuAnchor && (() => {
        const envelope = pagedEnvelopes.find(e => e.id === openMenu);
        if (!envelope) return null;
        return (
          <ActionMenu
            envelope={envelope}
            folders={folders}
            currentUserId={user?.id ?? ''}
            anchor={menuAnchor}
            onRename={(id, current) => { setRenameModal({ id, current }); setOpenMenu(null); setMenuAnchor(null); }}
            onToggleImportant={(id) => { handleToggleImportant(id); setOpenMenu(null); setMenuAnchor(null); }}
            onDelete={(id, subject) => { setDeleteModal({ id, subject }); setOpenMenu(null); setMenuAnchor(null); }}
            onMoveToFolder={(id) => { setMoveModal(id); setOpenMenu(null); setMenuAnchor(null); }}
            onClose={() => { setOpenMenu(null); setMenuAnchor(null); }}
          />
        );
      })()}

      <div className="space-y-6 fade-in-up">

        {/* Header */}
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 tracking-tight flex items-center gap-2">
              {selectedFolder ? (
                <>
                  <FolderDot color={selectedFolder.color} size={22}/>
                  {selectedFolder.name}
                </>
              ) : 'Documents'}
            </h1>
            <p className="text-sm text-gray-500 mt-0.5">Welcome back, <span className="font-medium text-gray-700">{user?.full_name}</span></p>
          </div>
          <Link to="/envelopes/new" className="btn-primary">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4"/></svg>
            New Envelope
          </Link>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: 'Total',       value: envelopes.length, sub: 'All time',            accent: 'bg-gray-400',  bar: 'bg-gray-300',  numColor: 'text-gray-900',  pct: 100,                                  onClick: null },
            { label: 'In Progress', value: sentCount,        sub: 'Awaiting signatures',  accent: 'bg-blue-500',  bar: 'bg-blue-400',  numColor: 'text-blue-700',  pct: Math.round(sentCount/total*100),      onClick: () => setStatusF('SENT') },
            { label: 'Completed',   value: completedCount,   sub: 'Fully signed',          accent: 'bg-brand-500', bar: 'bg-brand-400', numColor: 'text-brand-700', pct: Math.round(completedCount/total*100), onClick: () => setStatusF('COMPLETED') },
            { label: 'Drafts',      value: draftCount,       sub: 'Not yet sent',          accent: 'bg-amber-500', bar: 'bg-amber-400', numColor: 'text-amber-700', pct: Math.round(draftCount/total*100),     onClick: () => setStatusF('DRAFT') },
          ].map(s => (
            <div key={s.label} onClick={s.onClick ?? undefined}
              className={`relative bg-white rounded-2xl border border-gray-100 shadow-card overflow-hidden pl-5 pr-4 py-4 transition-all duration-200 ${s.onClick ? 'cursor-pointer hover:shadow-card-hover hover:border-gray-200 hover:-translate-y-0.5' : ''}`}
            >
              <div className={`absolute left-0 top-0 bottom-0 w-[3px] rounded-l-2xl ${s.accent}`}/>
              <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-2">{s.label}</p>
              <p className={`text-3xl font-bold tracking-tight leading-none ${s.numColor}`}>{s.value}</p>
              <p className="text-xs text-gray-400 mt-1">{s.sub}</p>
              <div className="mt-3 h-[3px] bg-gray-100 rounded-full overflow-hidden">
                <div className={`h-full ${s.bar} rounded-full transition-all duration-700`} style={{ width: `${s.pct}%` }}/>
              </div>
            </div>
          ))}
        </div>

        {/* Tab pills */}
        <div className="flex items-center gap-1 bg-gray-100 rounded-xl p-1 w-fit">
          <button
            onClick={() => setTab('mine')}
            className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-all ${
              tab === 'mine'
                ? 'bg-white text-gray-900 shadow-sm'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            My Documents
          </button>
          <button
            onClick={() => setTab('team')}
            className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-all ${
              tab === 'team'
                ? 'bg-white text-gray-900 shadow-sm'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            Team
            {teamEnvelopes.length > 0 && (
              <span className="ml-1.5 bg-brand-100 text-brand-700 text-xs px-1.5 py-0.5 rounded-full font-semibold">
                {teamEnvelopes.length}
              </span>
            )}
          </button>
        </div>

        {/* Team tab content */}
        {tab === 'team' && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-card overflow-visible">
            <div className="px-5 py-4 border-b border-gray-100">
              <h2 className="font-semibold text-gray-900 text-[15px]">Team Envelopes</h2>
              <p className="text-xs text-gray-400 mt-0.5">Documents sent by your teammates</p>
            </div>

            {teamLoading ? (
              <div className="p-6 space-y-3">
                {[...Array(4)].map((_,i) => (
                  <div key={i} className="skeleton h-10 rounded-xl"/>
                ))}
              </div>
            ) : teamEnvelopes.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
                <div className="w-14 h-14 bg-gray-50 rounded-2xl flex items-center justify-center mb-4 border border-gray-100">
                  <svg className="w-7 h-7 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"/>
                  </svg>
                </div>
                <p className="text-sm font-semibold text-gray-700 mb-1">No team envelopes yet</p>
                <p className="text-xs text-gray-400 max-w-xs leading-relaxed">
                  {teamFetched
                    ? "Your teammates haven't sent any envelopes, or you're not part of a team yet. Join or create an organisation from Settings."
                    : 'Loading team data…'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-gray-100">
                      <th className="table-header-cell">Sender</th>
                      <th className="table-header-cell">Subject</th>
                      <th className="table-header-cell">Status</th>
                      <th className="table-header-cell">Date</th>
                      <th className="table-header-cell text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {teamEnvelopes.map(env => (
                      <tr key={env.id} className="table-row">
                        <td className="table-cell">
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-full bg-brand-100 flex items-center justify-center flex-shrink-0">
                              <span className="text-xs font-bold text-brand-700">
                                {env.sender_name?.charAt(0).toUpperCase() ?? '?'}
                              </span>
                            </div>
                            <div>
                              <p className="text-sm font-medium text-gray-900 truncate max-w-[140px]">{env.sender_name}</p>
                              <p className="text-xs text-gray-400 truncate max-w-[140px]">{env.sender_email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="table-cell">
                          <p className="text-sm text-gray-900 truncate max-w-[220px]">{env.subject}</p>
                        </td>
                        <td className="table-cell">
                          <StatusBadge status={env.status as any}/>
                        </td>
                        <td className="table-cell">
                          <div>
                            <p className="text-sm text-gray-700">{new Date(env.created_at).toLocaleDateString('en-IN')}</p>
                            <p className="text-xs text-gray-400 mt-0.5">{new Date(env.created_at).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',hour12:true})}</p>
                          </div>
                        </td>
                        <td className="table-cell text-right">
                          <Link
                            to={`/envelopes/${env.id}`}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700 px-2.5 py-1.5 rounded-lg hover:bg-brand-50 transition-colors"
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
        )}

        {/* Table card */}
        {tab === 'mine' && <div className="bg-white rounded-2xl border border-gray-100 shadow-card overflow-visible">

          {/* Toolbar */}
          <div className="px-5 py-4 border-b border-gray-100">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="font-semibold text-gray-900 text-[15px]">
                  {selectedFolder ? selectedFolder.name : hasFilters ? 'Filtered Envelopes' : 'All Envelopes'}
                </h2>
                <p className="text-xs text-gray-400 mt-0.5">
                  {shownEnvelopes.length === 0 ? 'No envelopes'
                    : `${(page-1)*PAGE_SIZE+1}–${Math.min(page*PAGE_SIZE, shownEnvelopes.length)} of ${shownEnvelopes.length}`}
                </p>
              </div>
              {(hasFilters || selectedFolderId) && (
                <button onClick={clearAllFilters} className="text-xs text-gray-400 hover:text-red-500 transition-colors flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-red-50">
                  Clear filters
                  <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-2 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 focus-within:border-brand-400 focus-within:bg-white transition-all min-w-[180px]">
                <svg className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
                <input className="bg-transparent border-none outline-none text-sm text-gray-800 w-full placeholder-gray-400" placeholder="Search envelopes..." value={searchQ} onChange={e => setSearchQ(e.target.value)}/>
                {searchQ && <button onClick={() => setSearchQ('')} className="text-gray-400 hover:text-gray-600 flex-shrink-0"><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg></button>}
              </div>
              <StatusDropdown value={statusF} counts={statusCounts} onChange={setStatusF}/>
              <RecipientDropdown value={recipF} onChange={setRecipF}/>
              <DateDropdown value={dateF} onChange={setDateF}/>
            </div>
          </div>

          {/* Bulk action bar */}
          {someSelected && (
            <div className="px-5 pb-3 pt-2">
              <div className="flex items-center gap-3 px-4 py-2.5 bg-brand-50 border border-brand-200 rounded-xl">
                <span className="text-sm font-semibold text-brand-700">{selectedIds.size} selected</span>
                <div className="h-4 w-px bg-brand-200"/>
                <button onClick={handleBulkExportCsv} className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 transition-colors">
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
                  Export CSV
                </button>
                <button onClick={() => setBulkDeleteModal(true)} className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-white border border-gray-200 text-red-600 hover:bg-red-50 hover:border-red-200 transition-colors">
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                  Delete
                </button>
                <button onClick={() => setBulkVoidModal(true)} className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-white border border-gray-200 text-amber-600 hover:bg-amber-50 hover:border-amber-200 transition-colors">
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636"/></svg>
                  Void
                </button>
                <button onClick={() => setBulkMoveModal(true)} className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-white border border-gray-200 text-indigo-600 hover:bg-indigo-50 hover:border-indigo-200 transition-colors">
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V7z"/></svg>
                  Move to Folder
                </button>
                <button onClick={() => setSelectedIds(new Set())} className="ml-auto text-xs text-brand-500 hover:text-brand-700 font-medium transition-colors">Clear selection</button>
              </div>
            </div>
          )}

          {/* Table */}
          {loading ? (
            <div className="divide-y divide-gray-50">
              {[220,180,260,200,240].map((w,i) => (
                <div key={i} className="flex items-center gap-4 px-4 py-3.5">
                  <div className="skeleton h-3.5 rounded flex-shrink-0" style={{width:w}}/>
                  <div className="skeleton h-5 w-20 rounded-full flex-shrink-0"/>
                  <div className="skeleton h-3.5 w-24 rounded flex-shrink-0"/>
                  <div className="skeleton h-3.5 w-12 rounded ml-auto flex-shrink-0"/>
                </div>
              ))}
            </div>
          ) : fetchError ? (
            <div className="empty-state">
              <div className="w-14 h-14 bg-red-50 rounded-2xl flex items-center justify-center mb-4 border border-red-100">
                <svg className="w-7 h-7 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"/></svg>
              </div>
              <p className="text-base font-semibold text-gray-800 mb-1">Failed to load documents</p>
              <p className="text-sm text-gray-400 mb-5">A temporary error occurred. Your documents are safe.</p>
              <button onClick={() => { setLoading(true); setFetchError(false); fetchEnvelopes(); }} className="btn-primary">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>
                Try Again
              </button>
            </div>
          ) : envelopes.length === 0 ? (
            <div className="empty-state">
              <div className="w-14 h-14 bg-gray-50 rounded-2xl flex items-center justify-center mb-4 border border-gray-100">
                <svg className="w-7 h-7 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
              </div>
              <p className="text-base font-semibold text-gray-800 mb-1">No envelopes yet</p>
              <p className="text-sm text-gray-400 mb-5 max-w-xs">Create your first envelope to start collecting signatures</p>
              <Link to="/envelopes/new" className="btn-primary"><svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4"/></svg>Create Envelope</Link>
            </div>
          ) : shownEnvelopes.length === 0 ? (
            <div className="empty-state">
              <div className="w-14 h-14 bg-gray-50 rounded-2xl flex items-center justify-center mb-4 border border-gray-100">
                {selectedFolder
                  ? <FolderDot color={selectedFolder.color} size={28}/>
                  : <svg className="w-7 h-7 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>}
              </div>
              <p className="text-base font-semibold text-gray-800 mb-1">
                {selectedFolder ? 'This folder is empty' : 'No envelopes match your filters'}
              </p>
              <p className="text-sm text-gray-400 mb-4">
                {selectedFolder
                  ? 'Move documents here via "Move to Folder" on any document'
                  : 'Try broadening your search or removing a filter'}
              </p>
              {!selectedFolder && (
                <button onClick={clearAllFilters} className="btn-secondary text-sm gap-1.5">
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
                  Clear all filters
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50/50">
                    <th className="w-10 px-4 py-3">
                      <input type="checkbox" className="rounded border-gray-300 text-brand-600 focus:ring-brand-500 cursor-pointer" checked={allVisibleSelected} onChange={toggleAll}/>
                    </th>
                    <th className="table-header-cell">Subject</th>
                    <th className="table-header-cell">Status</th>
                    <th className="table-header-cell">Last Change</th>
                    <th className="table-header-cell text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedEnvelopes.map(envelope => (
                    <tr key={envelope.id} className={`table-row ${selectedIds.has(envelope.id) ? 'bg-brand-50/40' : ''}`}>
                      <td className="w-10 px-4" onClick={e => e.stopPropagation()}>
                        <input type="checkbox" className="rounded border-gray-300 text-brand-600 focus:ring-brand-500 cursor-pointer" checked={selectedIds.has(envelope.id)} onChange={() => toggleOne(envelope.id)}/>
                      </td>
                      <td className="table-cell">
                        <div className="flex items-center gap-2.5">
                          {envelope.important && (
                            <svg className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" fill="currentColor" viewBox="0 0 24 24"><path d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z"/></svg>
                          )}
                          {envelope.folder_id && !selectedFolder && (
                            <FolderDot color={folders.find(f=>f.id===envelope.folder_id)?.color ?? '#16a34a'} size={12}/>
                          )}
                          <div>
                            <p className="font-medium text-gray-900 truncate max-w-[260px]">{envelope.subject}</p>
                            <p className="text-xs text-gray-400 mt-0.5 truncate max-w-[260px]">{envelope.recipient_names ? `To: ${envelope.recipient_names}` : '—'}</p>
                          </div>
                        </div>
                      </td>
                      <td className="table-cell"><StatusBadge status={envelope.status}/></td>
                      <td className="table-cell">
                        {(() => {
                          const d = new Date(envelope.updated_at || envelope.completed_at || envelope.created_at);
                          return (
                            <div>
                              <p className="text-sm text-gray-700">{d.toLocaleDateString('en-IN')}</p>
                              <p className="text-xs text-gray-400 mt-0.5">{d.toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',hour12:true})}</p>
                            </div>
                          );
                        })()}
                      </td>
                      <td className="table-cell text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {envelope.status === 'DRAFT' && envelope.sender_id === user?.id ? (
                            <Link to={`/envelopes/new?resume=${envelope.id}`} className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 hover:text-amber-700 px-2.5 py-1.5 rounded-lg hover:bg-amber-50 transition-colors">
                              Continue
                              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7"/></svg>
                            </Link>
                          ) : (
                            <Link to={`/envelopes/${envelope.id}`} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700 px-2.5 py-1.5 rounded-lg hover:bg-brand-50 transition-colors">
                              View
                              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7"/></svg>
                            </Link>
                          )}
                          <div>
                            <button
                              onClick={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                if (openMenu === envelope.id) {
                                  setOpenMenu(null); setMenuAnchor(null);
                                } else {
                                  setOpenMenu(envelope.id); setMenuAnchor(rect);
                                }
                              }}
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors"
                            >
                              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg>
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          {!loading && totalPages > 1 && (
            <div className="px-5 py-3 border-t border-gray-50 flex items-center justify-end gap-2 bg-gray-50/40 rounded-b-2xl">
              <span className="text-xs text-gray-500 mr-2">Page <span className="font-semibold text-gray-700">{page}</span> of <span className="font-semibold text-gray-700">{totalPages}</span></span>
              <button onClick={() => setPage(p=>Math.max(1,p-1))} disabled={page===1} className="w-7 h-7 flex items-center justify-center rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors">
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7"/></svg>
              </button>
              <button onClick={() => setPage(p=>Math.min(totalPages,p+1))} disabled={page===totalPages} className="w-7 h-7 flex items-center justify-center rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors">
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7"/></svg>
              </button>
            </div>
          )}
        </div>}
      </div>
    </Layout>
  );
}
