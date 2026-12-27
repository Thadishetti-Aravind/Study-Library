import { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import type { FolderKind, StudyDocument, StudyFolder } from '../types';
import {
  formatFolderOptionLabel,
  getFolderKindLabel,
  inferChildFolderKind,
} from '../utils/libraryModel';

interface CreateFolderDialogProps {
  open: boolean;
  rootFolderId: string;
  folders: StudyFolder[];
  defaultParentId: string;
  onClose: () => void;
  onSubmit: (params: { name: string; parentId: string; folderKind: FolderKind }) => Promise<void>;
}

export function CreateFolderDialog({
  open,
  rootFolderId,
  folders,
  defaultParentId,
  onClose,
  onSubmit,
}: CreateFolderDialogProps) {
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState(defaultParentId || rootFolderId);
  const [folderKind, setFolderKind] = useState<FolderKind>('folder');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      const pid = defaultParentId || rootFolderId;
      setParentId(pid);
      const parent = folders.find((f) => f.id === pid);
      setFolderKind(inferChildFolderKind(parent?.folderKind ?? 'root'));
      setName('');
      setError(null);
    }
  }, [open, defaultParentId, rootFolderId, folders]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please enter a name.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ name: name.trim(), parentId, folderKind });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Could not create folder.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-folder-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <div className="flex items-center justify-between">
          <h2 id="create-folder-title" className="text-base font-semibold text-slate-900">
            Create new {getFolderKindLabel(folderKind).toLowerCase()}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div>
            <label htmlFor="new-folder-name" className="text-sm font-medium text-slate-800">
              Name
            </label>
            <input
              id="new-folder-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                folderKind === 'semester'
                  ? 'e.g. Semester 3'
                  : folderKind === 'subject'
                    ? 'e.g. Data Structures'
                    : folderKind === 'unit'
                      ? 'e.g. Unit 1'
                      : 'e.g. Lab Manuals'
              }
              autoFocus
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="new-folder-kind" className="text-sm font-medium text-slate-800">
              Folder type
            </label>
            <select
              id="new-folder-kind"
              value={folderKind}
              onChange={(e) => setFolderKind(e.target.value as FolderKind)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            >
              <option value="semester">Semester</option>
              <option value="subject">Subject</option>
              <option value="unit">Unit</option>
              <option value="folder">Custom folder</option>
            </select>
          </div>

          <div>
            <label htmlFor="new-folder-parent" className="text-sm font-medium text-slate-800">
              Inside location
            </label>
            <select
              id="new-folder-parent"
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            >
              <option value={rootFolderId}>Study Library (Root)</option>
              {folders.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {formatFolderOptionLabel(folder, rootFolderId, folders)}
                </option>
              ))}
            </select>
          </div>

          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>

        <div className="mt-6 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Create folder
          </button>
        </div>
      </form>
    </div>
  );
}

interface RenameDialogProps {
  item: { id: string; name: string; isFolder: boolean } | null;
  onClose: () => void;
  onSubmit: (id: string, newName: string, isFolder: boolean) => Promise<void>;
}

export function RenameDialog({ item, onClose, onSubmit }: RenameDialogProps) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (item) {
      setName(item.name);
      setError(null);
    }
  }, [item]);

  if (!item) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Name cannot be empty.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit(item.id, name.trim(), item.isFolder);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Could not rename item.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rename-dialog-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <div className="flex items-center justify-between">
          <h2 id="rename-dialog-title" className="text-base font-semibold text-slate-900">
            Rename {item.isFolder ? 'folder' : 'file'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close rename dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <label htmlFor="rename-input" className="mt-4 block text-sm font-medium text-slate-800">
          New name
        </label>
        <input
          id="rename-input"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
          className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
        />
        {error && <p className="mt-1.5 text-xs text-red-600">{error}</p>}

        <div className="mt-6 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Save name
          </button>
        </div>
      </form>
    </div>
  );
}

interface MoveDocumentDialogProps {
  doc: StudyDocument | null;
  rootFolderId: string;
  folders: StudyFolder[];
  onClose: () => void;
  onSubmit: (doc: StudyDocument, toFolderId: string) => Promise<void>;
}

export function MoveDocumentDialog({
  doc,
  rootFolderId,
  folders,
  onClose,
  onSubmit,
}: MoveDocumentDialogProps) {
  const [targetId, setTargetId] = useState(rootFolderId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (doc) {
      setTargetId(doc.parentId || rootFolderId);
      setError(null);
    }
  }, [doc, rootFolderId]);

  if (!doc) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSubmit(doc, targetId);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Could not move document.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="move-doc-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <div className="flex items-center justify-between">
          <h2 id="move-doc-title" className="text-base font-semibold text-slate-900">
            Move document
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close move dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-1 truncate text-xs text-slate-500">{doc.name}</p>

        <label htmlFor="move-folder-select" className="mt-4 block text-sm font-medium text-slate-800">
          Destination folder
        </label>
        <select
          id="move-folder-select"
          value={targetId}
          onChange={(e) => setTargetId(e.target.value)}
          className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
        >
          <option value={rootFolderId}>Study Library (Root)</option>
          {folders.map((folder) => (
            <option key={folder.id} value={folder.id}>
              {formatFolderOptionLabel(folder, rootFolderId, folders)}
            </option>
          ))}
        </select>
        {error && <p className="mt-1.5 text-xs text-red-600">{error}</p>}

        <div className="mt-6 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || targetId === doc.parentId}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Move here
          </button>
        </div>
      </form>
    </div>
  );
}

interface EditDocumentDetailsDialogProps {
  doc: StudyDocument | null;
  onClose: () => void;
  onSubmit: (
    doc: StudyDocument,
    updates: { name: string; notes: string; favourite: boolean }
  ) => Promise<void>;
}

export function EditDocumentDetailsDialog({
  doc,
  onClose,
  onSubmit,
}: EditDocumentDetailsDialogProps) {
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [favourite, setFavourite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (doc) {
      setName(doc.name);
      setNotes(doc.notes);
      setFavourite(doc.favourite);
      setError(null);
    }
  }, [doc]);

  if (!doc) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Document name cannot be empty.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit(doc, { name: name.trim(), notes, favourite });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Could not update details.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-details-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <div className="flex items-center justify-between">
          <h2 id="edit-details-title" className="text-base font-semibold text-slate-900">
            Edit document details
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close edit details dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div>
            <label htmlFor="edit-doc-name" className="text-sm font-medium text-slate-800">
              File name
            </label>
            <input
              id="edit-doc-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="edit-doc-notes" className="text-sm font-medium text-slate-800">
              Notes / description
            </label>
            <textarea
              id="edit-doc-notes"
              rows={4}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Important chapters, exam weightage, or quick summary…"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          <label className="flex items-center gap-2.5 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={favourite}
              onChange={(e) => setFavourite(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            Mark as favourite
          </label>
          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>

        <div className="mt-6 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Save changes
          </button>
        </div>
      </form>
    </div>
  );
}
