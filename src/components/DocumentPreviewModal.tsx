import { useCallback, useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Loader2,
  Maximize2,
  Minimize2,
  RefreshCw,
  Search,
  Star,
  StickyNote,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { StudyDocument } from '../types';
import { DriveApiError, downloadDriveFileBlob } from '../services/googleDrive';
import {
  formatBytes,
  formatShortDate,
  getDocumentKindLabel,
  getDriveOpenUrl,
  getEmbedPreviewUrl,
} from '../utils/libraryModel';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

interface DocumentPreviewModalProps {
  doc: StudyDocument | null;
  token: string;
  onClose: () => void;
  onDownload: (doc: StudyDocument) => void;
  onToggleFavourite: (doc: StudyDocument) => void;
  onSaveNotes: (doc: StudyDocument, notes: string) => Promise<void>;
  onAuthExpired: () => void;
}

interface PdfMatch {
  pageNumber: number;
  snippet: string;
}

export function DocumentPreviewModal({
  doc,
  token,
  onClose,
  onDownload,
  onToggleFavourite,
  onSaveNotes,
  onAuthExpired,
}: DocumentPreviewModalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // PDF state
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [scale, setScale] = useState(1.2);
  const [useDriveFallback, setUseDriveFallback] = useState(false);
  const [pdfPageTexts, setPdfPageTexts] = useState<string[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [matches, setMatches] = useState<PdfMatch[]>([]);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);

  // Image / Text state
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [imageZoom, setImageZoom] = useState(1);

  // Notes drawer
  const [notesOpen, setNotesOpen] = useState(false);
  const [draftNotes, setDraftNotes] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesSavedToast, setNotesSavedToast] = useState(false);

  // Sync notes draft whenever document changes
  useEffect(() => {
    setDraftNotes(doc?.notes || '');
    setNotesSavedToast(false);
    setUseDriveFallback(false);
    setSearchQuery('');
    setMatches([]);
    setSearchOpen(false);
    setImageZoom(1);
    setScale(window.innerWidth < 640 ? 0.75 : 1.15);
    setCurrentPage(1);
    setPageInput('1');
  }, [doc?.id]);

  // Listen to native fullscreen changes
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Load document content in memory (never written to disk)
  useEffect(() => {
    if (!doc) return;
    const abort = new AbortController();
    let activeBlobUrl: string | null = null;
    let activeTask: pdfjsLib.PDFDocumentLoadingTask | null = null;

    setError(null);
    setPdfDoc(null);
    setNumPages(0);
    setPdfPageTexts([]);
    setTextContent(null);
    setBlobUrl(null);

    const isGoogleNative = doc.mimeType.startsWith('application/vnd.google-apps.');
    const shouldLoadViaPdfJs =
      !useDriveFallback && (doc.kind === 'pdf' || isGoogleNative);

    if (doc.kind === 'ppt' || doc.kind === 'doc' || doc.kind === 'sheet') {
      if (!isGoogleNative) {
        // Office formats use Google Drive's high-fidelity embedded preview directly
        setLoading(false);
        return () => abort.abort();
      }
    }

    if (doc.kind === 'other' && !isGoogleNative) {
      setLoading(false);
      return () => abort.abort();
    }

    if (shouldLoadViaPdfJs || doc.kind === 'image' || doc.kind === 'text') {
      setLoading(true);
      downloadDriveFileBlob(token, doc.id, doc.mimeType, abort.signal)
        .then(async (blob) => {
          if (abort.signal.aborted) return;

          if (shouldLoadViaPdfJs) {
            const buffer = await blob.arrayBuffer();
            const loadingTask = pdfjsLib.getDocument({ data: buffer });
            activeTask = loadingTask;
            const loaded = await loadingTask.promise;
            if (abort.signal.aborted) {
              await loadingTask.destroy();
              return;
            }
            setPdfDoc(loaded);
            setNumPages(loaded.numPages);
            setCurrentPage(1);
            setPageInput('1');
            setLoading(false);

            // Lazily extract text for fast in-PDF search (up to first 120 pages)
            const cap = Math.min(loaded.numPages, 120);
            const texts: string[] = [];
            for (let p = 1; p <= cap; p++) {
              if (abort.signal.aborted) break;
              try {
                const page = await loaded.getPage(p);
                const tc = await page.getTextContent();
                const joined = tc.items
                  .map((item) => ('str' in item ? item.str : ''))
                  .join(' ');
                texts.push(joined);
              } catch {
                texts.push('');
              }
            }
            if (!abort.signal.aborted) {
              setPdfPageTexts(texts);
            }
          } else if (doc.kind === 'image') {
            activeBlobUrl = URL.createObjectURL(blob);
            setBlobUrl(activeBlobUrl);
            setLoading(false);
          } else if (doc.kind === 'text') {
            const content = await blob.text();
            setTextContent(content.slice(0, 400_000));
            setLoading(false);
          }
        })
        .catch((err) => {
          if (abort.signal.aborted) return;
          if (err instanceof DriveApiError && err.status === 401) {
            onAuthExpired();
            return;
          }
          setError(
            err instanceof Error
              ? err.message
              : 'Could not load this document preview. You can switch to the Drive viewer or download it.'
          );
          setLoading(false);
        });
    }

    return () => {
      abort.abort();
      if (activeBlobUrl) URL.revokeObjectURL(activeBlobUrl);
      if (activeTask) {
        activeTask.destroy().catch(() => {});
      }
    };
  }, [doc?.id, doc?.kind, doc?.mimeType, token, useDriveFallback, reloadNonce, onAuthExpired]);

  // Render active PDF page onto canvas
  useEffect(() => {
    if (!pdfDoc || !canvasRef.current || useDriveFallback) return;
    let cancelled = false;

    const renderPage = async () => {
      try {
        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
          renderTaskRef.current = null;
        }
        const page = await pdfDoc.getPage(currentPage);
        if (cancelled || !canvasRef.current) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const task = page.render({
          canvas,
          canvasContext: ctx,
          viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
        });
        renderTaskRef.current = task;
        await task.promise;
        renderTaskRef.current = null;
      } catch (err: any) {
        if (err?.name !== 'RenderingCancelledException' && !cancelled) {
          setError('Failed to render this PDF page. Try switching to the Google Drive viewer.');
        }
      }
    };

    renderPage();
    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
    };
  }, [pdfDoc, currentPage, scale, useDriveFallback]);

  // Compute PDF search matches
  useEffect(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || doc?.kind !== 'pdf' || pdfPageTexts.length === 0) {
      setMatches([]);
      setActiveMatchIdx(0);
      return;
    }
    const found: PdfMatch[] = [];
    pdfPageTexts.forEach((text, index) => {
      const lower = text.toLowerCase();
      const idx = lower.indexOf(q);
      if (idx !== -1) {
        const start = Math.max(0, idx - 32);
        const end = Math.min(text.length, idx + q.length + 48);
        found.push({
          pageNumber: index + 1,
          snippet: text.slice(start, end),
        });
      }
    });
    setMatches(found);
    setActiveMatchIdx(0);
    if (found.length > 0) {
      setCurrentPage(found[0].pageNumber);
      setPageInput(String(found[0].pageNumber));
    }
  }, [searchQuery, pdfPageTexts, doc?.kind]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!doc) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');
      if (e.key === 'Escape') {
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        } else {
          onClose();
        }
      } else if (!isInput && pdfDoc) {
        if (e.key === 'ArrowRight' || e.key === 'PageDown') {
          setCurrentPage((p) => {
            const next = Math.min(numPages, p + 1);
            setPageInput(String(next));
            return next;
          });
        } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
          setCurrentPage((p) => {
            const next = Math.max(1, p - 1);
            setPageInput(String(next));
            return next;
          });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [doc, onClose, pdfDoc, numPages]);

  const toggleFullscreen = useCallback(async () => {
    if (!containerRef.current) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await containerRef.current.requestFullscreen();
      }
    } catch {
      // Fallback: CSS fullscreen state
      setIsFullscreen((v) => !v);
    }
  }, []);

  if (!doc) return null;

  const isGoogleNative = doc.mimeType.startsWith('application/vnd.google-apps.');
  const isPdfMode = (doc.kind === 'pdf' || isGoogleNative) && !useDriveFallback;
  const isDriveEmbedMode =
    useDriveFallback ||
    (!isGoogleNative && (doc.kind === 'ppt' || doc.kind === 'doc' || doc.kind === 'sheet'));
  const textMatchCount =
    doc.kind === 'text' && searchQuery.trim() && textContent
      ? textContent.toLowerCase().split(searchQuery.trim().toLowerCase()).length - 1
      : 0;

  const jumpToPage = (target: number) => {
    const clamped = Math.min(Math.max(1, target), Math.max(1, numPages));
    setCurrentPage(clamped);
    setPageInput(String(clamped));
  };

  const handleStepMatch = (delta: number) => {
    if (matches.length === 0) return;
    const nextIdx = (activeMatchIdx + delta + matches.length) % matches.length;
    setActiveMatchIdx(nextIdx);
    jumpToPage(matches[nextIdx].pageNumber);
  };

  const handleNotesSave = async () => {
    setSavingNotes(true);
    try {
      await onSaveNotes(doc, draftNotes);
      setNotesSavedToast(true);
      window.setTimeout(() => setNotesSavedToast(false), 2000);
    } finally {
      setSavingNotes(false);
    }
  };

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 flex flex-col bg-slate-900/75 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={`Previewing ${doc.name}`}
    >
      {/* Top Preview Toolbar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold text-slate-900 sm:text-base">
            {doc.name}
          </h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-slate-500">
            <span>{getDocumentKindLabel(doc.kind)}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{formatBytes(doc.sizeBytes)}</span>
            {doc.folderPath.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate max-w-[260px]">{doc.folderPath.join(' / ')}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{formatShortDate(doc.createdTime)}</span>
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {(isPdfMode || doc.kind === 'text') && (
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              className={`rounded-lg p-2 transition-colors ${
                searchOpen
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
              aria-label="Search inside document"
              title="Search text"
            >
              <Search className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setNotesOpen((v) => !v)}
            className={`rounded-lg p-2 transition-colors ${
              notesOpen
                ? 'bg-blue-50 text-blue-700'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
            aria-label="Toggle document notes"
            title="Notes"
          >
            <StickyNote className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onToggleFavourite(doc)}
            className={`rounded-lg p-2 transition-colors hover:bg-slate-100 ${
              doc.favourite ? 'text-amber-500' : 'text-slate-600 hover:text-amber-500'
            }`}
            aria-label={doc.favourite ? 'Remove from favourites' : 'Add to favourites'}
            title="Favourite"
          >
            <Star className="h-4 w-4" fill={doc.favourite ? 'currentColor' : 'none'} />
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="hidden rounded-lg p-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 sm:inline-flex"
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            title="Fullscreen"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
          <a
            href={getDriveOpenUrl(doc.id, doc.webViewLink)}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 md:inline-flex whitespace-nowrap shrink-0"
          >
            <ExternalLink className="h-3.5 w-3.5" /> Open in Drive
          </a>
          <button
            type="button"
            onClick={() => onDownload(doc)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Download</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="ml-1 rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close preview"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Secondary Controls Strip (PDF / Search / Image Zoom / Fallback Switch) */}
      {(isPdfMode || searchOpen || doc.kind === 'image' || isDriveEmbedMode) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-700 sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            {isPdfMode && numPages > 0 && (
              <>
                <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-1 py-0.5">
                  <button
                    type="button"
                    onClick={() => jumpToPage(currentPage - 1)}
                    disabled={currentPage <= 1}
                    className="rounded p-1 hover:bg-slate-100 disabled:opacity-35"
                    aria-label="Previous page"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const parsed = Number.parseInt(pageInput, 10);
                      if (!Number.isNaN(parsed)) jumpToPage(parsed);
                    }}
                    className="inline-flex items-center gap-1 px-1"
                  >
                    <input
                      type="text"
                      inputMode="numeric"
                      value={pageInput}
                      onChange={(e) => setPageInput(e.target.value)}
                      aria-label="Current page number"
                      className="w-10 rounded border border-slate-200 bg-slate-50 py-0.5 text-center font-mono text-xs tabular-nums"
                    />
                    <span className="font-mono text-slate-500 tabular-nums">/ {numPages}</span>
                  </form>
                  <button
                    type="button"
                    onClick={() => jumpToPage(currentPage + 1)}
                    disabled={currentPage >= numPages}
                    className="rounded p-1 hover:bg-slate-100 disabled:opacity-35"
                    aria-label="Next page"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-1 py-0.5">
                  <button
                    type="button"
                    onClick={() => setScale((s) => Math.max(0.5, Number((s - 0.15).toFixed(2))))}
                    className="rounded p-1 hover:bg-slate-100"
                    aria-label="Zoom out"
                  >
                    <ZoomOut className="h-4 w-4" />
                  </button>
                  <span className="min-w-[44px] text-center font-mono tabular-nums">
                    {Math.round(scale * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setScale((s) => Math.min(2.5, Number((s + 0.15).toFixed(2))))}
                    className="rounded p-1 hover:bg-slate-100"
                    aria-label="Zoom in"
                  >
                    <ZoomIn className="h-4 w-4" />
                  </button>
                </div>
              </>
            )}

            {doc.kind === 'image' && (
              <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-1 py-0.5">
                <button
                  type="button"
                  onClick={() => setImageZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  className="rounded p-1 hover:bg-slate-100"
                  aria-label="Zoom out image"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>
                <span className="min-w-[44px] text-center font-mono tabular-nums">
                  {Math.round(imageZoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setImageZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                  className="rounded p-1 hover:bg-slate-100"
                  aria-label="Zoom in image"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
              </div>
            )}

            {searchOpen && (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1">
                <Search className="h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Find text…"
                  aria-label="Find text in document"
                  className="w-36 bg-transparent text-xs outline-none sm:w-48"
                  autoFocus
                />
                {doc.kind === 'pdf' && searchQuery.trim() && (
                  <>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {matches.length > 0 ? `${activeMatchIdx + 1}/${matches.length} pgs` : '0 found'}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleStepMatch(-1)}
                      disabled={matches.length === 0}
                      className="rounded p-0.5 hover:bg-slate-100 disabled:opacity-40"
                      aria-label="Previous match"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStepMatch(1)}
                      disabled={matches.length === 0}
                      className="rounded p-0.5 hover:bg-slate-100 disabled:opacity-40"
                      aria-label="Next match"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
                {doc.kind === 'text' && searchQuery.trim() && (
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {textMatchCount} matches
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            {(doc.kind === 'pdf' || isGoogleNative) && (
              <button
                type="button"
                onClick={() => setUseDriveFallback((v) => !v)}
                className="font-medium text-blue-700 hover:underline underline-offset-2 whitespace-nowrap shrink-0"
              >
                {useDriveFallback ? 'Use built-in PDF viewer' : 'Switch to Google Drive viewer'}
              </button>
            )}
            {isDriveEmbedMode && !isPdfMode && (
              <span className="text-slate-500">
                Using Google Drive preview — if blank, click Open in Drive or Download.
              </span>
            )}
          </div>
        </div>
      )}

      {/* Main Content Area + Optional Notes Side Panel */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden bg-slate-200/75">
        <div className="flex-1 overflow-auto p-4 sm:p-6">
          {loading ? (
            <div className="flex h-full min-h-[320px] flex-col items-center justify-center gap-3 text-slate-600">
              <Loader2 className="h-7 w-7 animate-spin text-blue-700" />
              <p className="text-sm font-medium">Loading preview from Google Drive…</p>
            </div>
          ) : error ? (
            <div className="mx-auto mt-10 max-w-md rounded-xl border border-red-200 bg-white p-6 text-center shadow-sm">
              <AlertCircle className="mx-auto h-8 w-8 text-red-600" />
              <h3 className="mt-3 text-base font-semibold text-slate-900">Preview unavailable</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{error}</p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Retry
                </button>
                {(doc.kind === 'pdf' || isGoogleNative) && !useDriveFallback && (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setUseDriveFallback(true);
                    }}
                    className="rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                  >
                    Try Drive viewer
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onDownload(doc)}
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Download file
                </button>
              </div>
            </div>
          ) : isPdfMode && pdfDoc ? (
            <div className="flex flex-col items-center">
              <div className="overflow-auto rounded-lg border border-slate-300/80 bg-white shadow-sm max-w-full">
                <canvas ref={canvasRef} className="block" />
              </div>
              {numPages > 1 && (
                <p className="mt-3 text-xs text-slate-600">
                  Page {currentPage} of {numPages} · Use arrow keys or the toolbar to navigate
                </p>
              )}
            </div>
          ) : isDriveEmbedMode ? (
            <div className="mx-auto flex h-full min-h-[540px] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <iframe
                title={`Google Drive preview of ${doc.name}`}
                src={getEmbedPreviewUrl(doc.id)}
                className="h-full min-h-[540px] w-full flex-1 border-0"
                allow="autoplay; fullscreen"
              />
            </div>
          ) : doc.kind === 'image' && blobUrl ? (
            <div className="flex min-h-full items-center justify-center">
              <img
                src={blobUrl}
                alt={doc.name}
                style={{ width: `${Math.round(imageZoom * 100)}%`, maxWidth: 'none' }}
                className="rounded-lg border border-slate-200 bg-white object-contain shadow-sm"
              />
            </div>
          ) : doc.kind === 'text' && textContent !== null ? (
            <div className="mx-auto max-w-4xl rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
              <pre className="whitespace-pre-wrap break-words font-mono text-[13px] leading-relaxed text-slate-800">
                {textContent}
              </pre>
            </div>
          ) : (
            <div className="mx-auto mt-12 max-w-md rounded-xl border border-slate-200 bg-white p-7 text-center shadow-sm">
              <AlertCircle className="mx-auto h-9 w-9 text-slate-400" />
              <h3 className="mt-3 text-base font-semibold text-slate-900">
                In-app preview isn&apos;t available for this format
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                This file type ({doc.mimeType || 'unknown format'}) cannot be rendered directly
                inside the browser. You can open it in Google Drive or download it to view on your
                device.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <a
                  href={getDriveOpenUrl(doc.id, doc.webViewLink)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  <ExternalLink className="h-4 w-4" /> Open in Drive
                </a>
                <button
                  type="button"
                  onClick={() => onDownload(doc)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
                >
                  <Download className="h-4 w-4" /> Download
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Optional Notes Panel */}
        {notesOpen && (
          <aside className="flex w-80 shrink-0 flex-col border-l border-slate-200 bg-white p-5 max-sm:absolute max-sm:inset-y-0 max-sm:right-0 max-sm:shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Document Notes</h3>
              <button
                type="button"
                onClick={() => setNotesOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close notes panel"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Saved directly in this file&apos;s Google Drive description.
            </p>
            <textarea
              value={draftNotes}
              onChange={(e) => setDraftNotes(e.target.value)}
              placeholder="Key formulas, exam topics, page bookmarks…"
              rows={8}
              className="mt-3 flex-1 resize-none rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
            />
            <div className="mt-3 flex items-center justify-between gap-2">
              <span className="text-xs text-emerald-700">
                {notesSavedToast ? 'Saved to Drive' : ''}
              </span>
              <button
                type="button"
                onClick={handleNotesSave}
                disabled={savingNotes}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {savingNotes && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save notes
              </button>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
