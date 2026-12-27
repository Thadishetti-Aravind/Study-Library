import { useRef, useState } from 'react';
import {
  CheckCircle2,
  FolderPlus,
  Loader2,
  RotateCcw,
  Upload,
  X,
  AlertCircle,
} from 'lucide-react';
import type { StudyFolder } from '../types';
import {
  formatBytes,
  formatFolderOptionLabel,
  inferChildFolderKind,
} from '../utils/libraryModel';
import {
  createDriveFolder,
  startResumableUpload,
  type ResumableUploadHandle,
} from '../services/googleDrive';

interface QueueItem {
  id: string;
  file: File;
  progress: number;
  status: 'queued' | 'uploading' | 'done' | 'error' | 'cancelled';
  error?: string;
}

interface UploadModalProps {
  open: boolean;
  token: string;
  rootFolderId: string;
  folders: StudyFolder[];
  defaultFolderId?: string;
  onClose: () => void;
  onUploaded: () => Promise<void>;
  onFolderCreated: (folder: StudyFolder) => void;
  onAuthExpired: () => void;
}

export function UploadModal({
  open,
  token,
  rootFolderId,
  folders,
  defaultFolderId,
  onClose,
  onUploaded,
  onFolderCreated,
  onAuthExpired,
}: UploadModalProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const activeHandles = useRef<Map<string, ResumableUploadHandle>>(new Map());

  const [targetFolderId, setTargetFolderId] = useState<string>(defaultFolderId || rootFolderId);
  const [notes, setNotes] = useState('');
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [dragging, setDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  // Quick inline folder creation (e.g. create Semester -> Subject -> Unit while uploading)
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [folderError, setFolderError] = useState<string | null>(null);

  if (!open) return null;

  const selectedFolder = folders.find((f) => f.id === targetFolderId);
  const nextKind = inferChildFolderKind(selectedFolder?.folderKind ?? 'root');

  const addFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const additions: QueueItem[] = Array.from(fileList).map((file, idx) => ({
      id: `${Date.now()}-${idx}-${file.name}`,
      file,
      progress: 0,
      status: 'queued',
    }));
    setQueue((prev) => [...prev, ...additions]);
  };

  const removeItem = (id: string) => {
    activeHandles.current.get(id)?.cancel();
    activeHandles.current.delete(id);
    setQueue((prev) => prev.filter((item) => item.id !== id));
  };

  const handleQuickCreateFolder = async () => {
    if (!newFolderName.trim()) {
      setFolderError('Enter a folder name.');
      return;
    }
    setCreatingFolder(true);
    setFolderError(null);
    try {
      const created = await createDriveFolder(token, {
        name: newFolderName,
        parentId: targetFolderId || rootFolderId,
        folderKind: nextKind,
      });
      onFolderCreated(created);
      setTargetFolderId(created.id);
      setNewFolderName('');
      setShowNewFolder(false);
    } catch (err: any) {
      if (err?.status === 401) {
        onAuthExpired();
        return;
      }
      setFolderError(err?.message || 'Could not create folder.');
    } finally {
      setCreatingFolder(false);
    }
  };

  const runUploadForItem = async (item: QueueItem) => {
    setQueue((prev) =>
      prev.map((q) => (q.id === item.id ? { ...q, status: 'uploading', progress: 0, error: undefined } : q))
    );

    const handle = startResumableUpload(token, item.file, {
      fileName: item.file.name,
      mimeType: item.file.type || 'application/octet-stream',
      parentId: targetFolderId || rootFolderId,
      notes: notes.trim() || undefined,
      onProgress: (pct) => {
        setQueue((prev) => prev.map((q) => (q.id === item.id ? { ...q, progress: pct } : q)));
      },
    });
    activeHandles.current.set(item.id, handle);

    try {
      await handle.promise;
      activeHandles.current.delete(item.id);
      setQueue((prev) =>
        prev.map((q) => (q.id === item.id ? { ...q, status: 'done', progress: 100 } : q))
      );
      return true;
    } catch (err: any) {
      activeHandles.current.delete(item.id);
      if (err?.code === 'CANCELLED') {
        setQueue((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, status: 'cancelled', error: 'Cancelled' } : q))
        );
        return false;
      }
      if (err?.status === 401) {
        onAuthExpired();
        return false;
      }
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id
            ? {
                ...q,
                status: 'error',
                error: err?.message || 'Upload failed. Please retry.',
              }
            : q
        )
      );
      return false;
    }
  };

  const handleStartUpload = async () => {
    const pending = queue.filter((q) => q.status === 'queued' || q.status === 'error' || q.status === 'cancelled');
    if (pending.length === 0) return;

    setIsUploading(true);
    let anySucceeded = false;
    for (const item of pending) {
      const ok = await runUploadForItem(item);
      if (ok) anySucceeded = true;
    }
    setIsUploading(false);

    if (anySucceeded) {
      await onUploaded();
    }
  };

  const handleClose = () => {
    if (isUploading) {
      for (const handle of activeHandles.current.values()) {
        handle.cancel();
      }
      activeHandles.current.clear();
    }
    setQueue([]);
    setNotes('');
    setShowNewFolder(false);
    setNewFolderName('');
    setFolderError(null);
    onClose();
  };

  const pendingCount = queue.filter(
    (q) => q.status === 'queued' || q.status === 'error' || q.status === 'cancelled'
  ).length;
  const doneCount = queue.filter((q) => q.status === 'done').length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id="upload-modal-title" className="text-base font-semibold text-slate-900">
              Upload documents to Google Drive
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Files stream directly from your browser into your Study Library folder.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close upload dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {/* Destination Folder Selector */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="upload-folder-select" className="text-sm font-medium text-slate-800">
                Save into folder (Semester / Subject / Unit)
              </label>
              <button
                type="button"
                onClick={() => {
                  setShowNewFolder((v) => !v);
                  setFolderError(null);
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline underline-offset-2"
              >
                <FolderPlus className="h-3.5 w-3.5" /> New {nextKind}
              </button>
            </div>
            <select
              id="upload-folder-select"
              value={targetFolderId}
              onChange={(e) => setTargetFolderId(e.target.value)}
              disabled={isUploading}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-50"
            >
              <option value={rootFolderId}>Study Library (Root folder)</option>
              {folders.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {formatFolderOptionLabel(folder, rootFolderId, folders)}
                </option>
              ))}
            </select>

            {showNewFolder && (
              <div className="mt-2.5 flex flex-col gap-2 rounded-lg bg-slate-50 p-3 sm:flex-row">
                <input
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder={
                    nextKind === 'semester'
                      ? 'e.g. Semester 3'
                      : nextKind === 'subject'
                        ? 'e.g. Data Structures'
                        : nextKind === 'unit'
                          ? 'e.g. Unit 1'
                          : 'Folder name'
                  }
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-blue-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleQuickCreateFolder}
                  disabled={creatingFolder}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {creatingFolder && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Create {nextKind}
                </button>
              </div>
            )}
            {folderError && <p className="mt-1 text-xs text-red-600">{folderError}</p>}
          </div>

          {/* Drop Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              addFiles(e.dataTransfer.files);
            }}
            className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
              dragging
                ? 'border-blue-500 bg-blue-50'
                : 'border-slate-300 bg-slate-50/70 hover:border-blue-400'
            }`}
          >
            <Upload className="mx-auto h-7 w-7 text-blue-700" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-slate-900">
              Drag and drop PDFs, slides, Word docs, or images here
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Select multiple files at once · Resumable upload handles large files cleanly
            </p>
            <input
              ref={inputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={isUploading}
              className="mt-4 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
            >
              Browse files
            </button>
          </div>

          {/* Optional notes */}
          <div>
            <label htmlFor="upload-notes" className="text-sm font-medium text-slate-800">
              Notes or description <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <input
              id="upload-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Midterm revision deck, professor's solved examples"
              disabled={isUploading}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          {/* Upload Queue */}
          {queue.length > 0 && (
            <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
              {queue.map((item) => (
                <li key={item.id} className="px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900">
                        {item.file.name}
                      </p>
                      <p className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono tabular-nums">
                          {formatBytes(item.file.size)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {item.status === 'done'
                            ? 'Saved to Google Drive'
                            : item.status === 'uploading'
                              ? `Uploading ${item.progress}%`
                              : item.status === 'error'
                                ? 'Failed'
                                : item.status === 'cancelled'
                                  ? 'Cancelled'
                                  : 'Ready'}
                        </span>
                      </p>
                      {item.error && (
                        <p className="mt-1 flex items-center gap-1 text-xs text-red-600">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                          <span>{item.error}</span>
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {item.status === 'done' && (
                        <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-label="Uploaded" />
                      )}
                      {item.status === 'error' && !isUploading && (
                        <button
                          type="button"
                          onClick={() => runUploadForItem(item)}
                          className="rounded p-1 text-blue-700 hover:bg-blue-50"
                          aria-label={`Retry uploading ${item.file.name}`}
                        >
                          <RotateCcw className="h-4 w-4" />
                        </button>
                      )}
                      {item.status !== 'done' && (
                        <button
                          type="button"
                          onClick={() => removeItem(item.id)}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          aria-label={`Remove ${item.file.name}`}
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                  {(item.status === 'uploading' || item.status === 'done') && (
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full transition-all duration-150 ${
                          item.status === 'done' ? 'bg-emerald-600' : 'bg-blue-600'
                        }`}
                        style={{ width: `${item.progress}%` }}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <p className="text-xs text-slate-500">
            {doneCount > 0 && pendingCount === 0
              ? `${doneCount} file(s) saved permanently to Google Drive.`
              : 'After upload finishes, you can safely delete device copies.'}
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              {doneCount > 0 && pendingCount === 0 ? 'Done' : 'Cancel'}
            </button>
            {pendingCount > 0 && (
              <button
                type="button"
                onClick={handleStartUpload}
                disabled={isUploading}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {isUploading && <Loader2 className="h-4 w-4 animate-spin" />}
                Upload {pendingCount} {pendingCount === 1 ? 'file' : 'files'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
