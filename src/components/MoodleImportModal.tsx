import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Globe,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import type { StudyFolder } from '../types';
import {
  formatFolderOptionLabel,
  sanitizeFileName,
  validateImportUrl,
} from '../utils/libraryModel';
import { startResumableUpload } from '../services/googleDrive';

interface MoodleImportModalProps {
  open: boolean;
  token: string;
  rootFolderId: string;
  folders: StudyFolder[];
  defaultFolderId?: string;
  onClose: () => void;
  onImported: () => Promise<void>;
  onSwitchToManualUpload: (folderId: string) => void;
  onAuthExpired: () => void;
}

export function MoodleImportModal({
  open,
  token,
  rootFolderId,
  folders,
  defaultFolderId,
  onClose,
  onImported,
  onSwitchToManualUpload,
  onAuthExpired,
}: MoodleImportModalProps) {
  const [url, setUrl] = useState('');
  const [customName, setCustomName] = useState('');
  const [targetFolderId, setTargetFolderId] = useState(defaultFolderId || rootFolderId);
  const [notes, setNotes] = useState('');

  const [phase, setPhase] = useState<'idle' | 'fetching' | 'uploading' | 'done' | 'error'>('idle');
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [requiresManualLogin, setRequiresManualLogin] = useState(false);
  const [savedName, setSavedName] = useState<string | null>(null);

  if (!open) return null;

  const resetAndClose = () => {
    setUrl('');
    setCustomName('');
    setNotes('');
    setPhase('idle');
    setProgress(0);
    setErrorMsg(null);
    setRequiresManualLogin(false);
    setSavedName(null);
    onClose();
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setRequiresManualLogin(false);

    const validation = validateImportUrl(url);
    if (!validation.ok || !validation.normalizedUrl) {
      setErrorMsg(validation.reason || 'Enter a valid document URL.');
      setPhase('error');
      return;
    }

    setPhase('fetching');
    setProgress(0);

    try {
      const proxyRes = await fetch('/api/moodle-proxy', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ url: validation.normalizedUrl }),
      });

      if (!proxyRes.ok) {
        if (proxyRes.status === 404 || proxyRes.status === 405) {
          setRequiresManualLogin(true);
          setErrorMsg(
            'Direct URL fetching requires the backend server, which is not available on static hosts like GitHub Pages. Please download the file from Moodle and upload it manually to save it permanently to Google Drive.'
          );
          setPhase('error');
          return;
        }
        let payload: { error?: string; code?: string } = {};
        try {
          payload = await proxyRes.json();
        } catch {
          // ignore
        }
        if (proxyRes.status === 401 && payload.code === 'UNAUTHENTICATED') {
          onAuthExpired();
          return;
        }
        if (payload.code === 'AUTH_REQUIRED') {
          setRequiresManualLogin(true);
        }
        setErrorMsg(
          payload.error || 'Could not fetch a downloadable file from that link.'
        );
        setPhase('error');
        return;
      }

      const headerFilename = proxyRes.headers.get('X-Study-Library-Filename');
      const headerMime =
        proxyRes.headers.get('X-Study-Library-Content-Type') ||
        proxyRes.headers.get('Content-Type') ||
        'application/octet-stream';

      const decodedHeaderName = headerFilename ? decodeURIComponent(headerFilename) : '';
      const finalName = sanitizeFileName(
        customName.trim() || decodedHeaderName || validation.suggestedName || 'imported-document'
      );

      const blob = await proxyRes.blob();
      if (blob.size === 0) {
        setErrorMsg('The URL returned an empty file. Please download and upload it manually.');
        setPhase('error');
        return;
      }

      setPhase('uploading');
      const handle = startResumableUpload(token, blob, {
        fileName: finalName,
        mimeType: headerMime.split(';')[0].trim() || 'application/octet-stream',
        parentId: targetFolderId || rootFolderId,
        notes: notes.trim() || `Imported from URL: ${validation.normalizedUrl}`,
        sourceUrl: validation.normalizedUrl,
        onProgress: (pct) => setProgress(pct),
      });

      await handle.promise;
      setSavedName(finalName);
      setPhase('done');
      await onImported();
    } catch (err: any) {
      if (err?.status === 401) {
        onAuthExpired();
        return;
      }
      setErrorMsg(
        err?.message ||
          'Import failed due to a network issue. Verify the link or download and upload the file manually.'
      );
      setPhase('error');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="moodle-modal-title"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
              <Globe className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 id="moodle-modal-title" className="text-base font-semibold text-slate-900">
                Import from Moodle / Document URL
              </h2>
              <p className="text-xs text-slate-500">
                Saves a permanent copy to Google Drive so it stays available offline from Moodle.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close Moodle import dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleImport} className="space-y-4 p-6">
          <div>
            <label htmlFor="moodle-url-input" className="text-sm font-medium text-slate-800">
              Direct document URL
            </label>
            <input
              id="moodle-url-input"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://moodle.yourcollege.edu/.../lecture-notes.pdf"
              required
              disabled={phase === 'fetching' || phase === 'uploading'}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="moodle-filename" className="text-sm font-medium text-slate-800">
              Save as filename <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <input
              id="moodle-filename"
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="Auto-detected from the link if left blank"
              disabled={phase === 'fetching' || phase === 'uploading'}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="moodle-folder" className="text-sm font-medium text-slate-800">
              Target folder
            </label>
            <select
              id="moodle-folder"
              value={targetFolderId}
              onChange={(e) => setTargetFolderId(e.target.value)}
              disabled={phase === 'fetching' || phase === 'uploading'}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value={rootFolderId}>Study Library (Root folder)</option>
              {folders.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {formatFolderOptionLabel(folder, rootFolderId, folders)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="moodle-notes" className="text-sm font-medium text-slate-800">
              Notes <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <input
              id="moodle-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Week 4 handout"
              disabled={phase === 'fetching' || phase === 'uploading'}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          {(phase === 'fetching' || phase === 'uploading') && (
            <div className="rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-900">
              <div className="flex items-center gap-2 font-medium">
                <Loader2 className="h-4 w-4 animate-spin text-blue-700" />
                {phase === 'fetching'
                  ? 'Fetching document from the source link…'
                  : `Saving permanently to Google Drive (${progress}%)…`}
              </div>
              {phase === 'uploading' && (
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-blue-100">
                  <div
                    className="h-full bg-blue-700 transition-all duration-150"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              )}
            </div>
          )}

          {phase === 'done' && (
            <div className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4.5 w-4.5 shrink-0 text-emerald-600" />
              <div>
                <p className="font-semibold">Imported and saved to Google Drive</p>
                <p className="mt-0.5 text-xs text-emerald-800">
                  {savedName} is now stored permanently in Study Library and will stay accessible
                  even if Moodle goes offline.
                </p>
              </div>
            </div>
          )}

          {phase === 'error' && errorMsg && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <div>
                  <p className="leading-relaxed">{errorMsg}</p>
                  {requiresManualLogin && (
                    <button
                      type="button"
                      onClick={() => {
                        const dest = targetFolderId;
                        resetAndClose();
                        onSwitchToManualUpload(dest);
                      }}
                      className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 border border-blue-200 hover:bg-blue-50"
                    >
                      <Upload className="h-3.5 w-3.5" /> Switch to Manual Upload
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          <p className="text-xs leading-relaxed text-slate-500">
            Note: Study Library never bypasses college logins. If a Moodle link requires your
            student sign-in, download it once while signed in and upload it manually.
          </p>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={resetAndClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              {phase === 'done' ? 'Done' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={phase === 'fetching' || phase === 'uploading'}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
            >
              {(phase === 'fetching' || phase === 'uploading') && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              Import to Drive
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
