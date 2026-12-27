import { useEffect, useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  Eye,
  File,
  FileSpreadsheet,
  FileText,
  FolderInput,
  Image as ImageIcon,
  MoreVertical,
  Pencil,
  Presentation,
  Star,
  Trash2,
} from 'lucide-react';
import type { DocumentKind, StudyDocument } from '../types';
import {
  formatBytes,
  formatShortDate,
  getDocumentKindLabel,
  getDriveOpenUrl,
} from '../utils/libraryModel';

interface DocumentCardProps {
  doc: StudyDocument;
  layout?: 'grid' | 'list';
  onPreview: (doc: StudyDocument) => void;
  onDownload: (doc: StudyDocument) => void;
  onToggleFavourite: (doc: StudyDocument) => void;
  onRename: (doc: StudyDocument) => void;
  onEditDetails: (doc: StudyDocument) => void;
  onMove: (doc: StudyDocument) => void;
  onDelete: (doc: StudyDocument) => void;
}

export function DocumentKindIcon({
  kind,
  className = 'h-5 w-5',
}: {
  kind: DocumentKind;
  className?: string;
}) {
  switch (kind) {
    case 'pdf':
      return <FileText className={`${className} text-red-600`} aria-hidden="true" />;
    case 'ppt':
      return <Presentation className={`${className} text-amber-600`} aria-hidden="true" />;
    case 'doc':
      return <FileText className={`${className} text-blue-700`} aria-hidden="true" />;
    case 'sheet':
      return <FileSpreadsheet className={`${className} text-emerald-600`} aria-hidden="true" />;
    case 'image':
      return <ImageIcon className={`${className} text-indigo-600`} aria-hidden="true" />;
    case 'text':
      return <FileText className={`${className} text-slate-600`} aria-hidden="true" />;
    default:
      return <File className={`${className} text-slate-500`} aria-hidden="true" />;
  }
}

export function DocumentCard({
  doc,
  layout = 'grid',
  onPreview,
  onDownload,
  onToggleFavourite,
  onRename,
  onEditDetails,
  onMove,
  onDelete,
}: DocumentCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  const hierarchyLabel =
    doc.folderPath.length > 0 ? doc.folderPath.join(' / ') : 'Study Library root';
  const kindLabel = getDocumentKindLabel(doc.kind);

  const actionMenu = (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setMenuOpen((v) => !v);
        }}
        className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
        aria-label={`More actions for ${doc.name}`}
        aria-expanded={menuOpen}
      >
        <MoreVertical className="h-4 w-4" />
      </button>
      {menuOpen && (
        <div
          className="absolute right-0 z-20 mt-1 w-48 rounded-xl border border-slate-200 bg-white py-1.5 shadow-lg"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onPreview(doc);
            }}
            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
          >
            <Eye className="h-4 w-4 text-slate-400" /> Preview
          </button>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onDownload(doc);
            }}
            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4 text-slate-400" /> Download
          </button>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onEditDetails(doc);
            }}
            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
          >
            <Pencil className="h-4 w-4 text-slate-400" /> Edit details &amp; notes
          </button>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onRename(doc);
            }}
            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
          >
            <FileText className="h-4 w-4 text-slate-400" /> Rename file
          </button>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onMove(doc);
            }}
            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
          >
            <FolderInput className="h-4 w-4 text-slate-400" /> Move to folder
          </button>
          <a
            href={getDriveOpenUrl(doc.id, doc.webViewLink)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setMenuOpen(false)}
            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
          >
            <ExternalLink className="h-4 w-4 text-slate-400" /> Open in Drive
          </a>
          <div className="my-1 border-t border-slate-100" />
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onDelete(doc);
            }}
            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm text-red-600 hover:bg-red-50"
          >
            <Trash2 className="h-4 w-4" /> Move to Trash
          </button>
        </div>
      )}
    </div>
  );

  if (layout === 'list') {
    return (
      <div className="group flex flex-col gap-3 border-b border-slate-200/80 px-4 py-3.5 transition-colors last:border-b-0 hover:bg-slate-50/80 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={() => onPreview(doc)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100">
            <DocumentKindIcon kind={doc.kind} className="h-4.5 w-4.5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-slate-900 group-hover:text-blue-700">
              {doc.name}
            </span>
            <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500">
              <span>{kindLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{hierarchyLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{formatBytes(doc.sizeBytes)}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{formatShortDate(doc.createdTime)}</span>
            </span>
          </span>
        </button>

        <div className="flex items-center justify-end gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onToggleFavourite(doc)}
            className={`rounded-lg p-1.5 transition-colors hover:bg-slate-100 ${
              doc.favourite ? 'text-amber-500' : 'text-slate-400 hover:text-amber-500'
            }`}
            aria-label={doc.favourite ? `Remove ${doc.name} from favourites` : `Add ${doc.name} to favourites`}
          >
            <Star className="h-4 w-4" fill={doc.favourite ? 'currentColor' : 'none'} />
          </button>
          <button
            type="button"
            onClick={() => onPreview(doc)}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-50 whitespace-nowrap shrink-0"
          >
            <Eye className="h-3.5 w-3.5" /> Preview
          </button>
          <button
            type="button"
            onClick={() => onDownload(doc)}
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
            aria-label={`Download ${doc.name}`}
          >
            <Download className="h-4 w-4" />
          </button>
          {actionMenu}
        </div>
      </div>
    );
  }

  return (
    <article className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-blue-300">
      <div>
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={() => onPreview(doc)}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 transition-colors group-hover:bg-blue-50"
            aria-label={`Preview ${doc.name}`}
          >
            <DocumentKindIcon kind={doc.kind} className="h-5 w-5" />
          </button>
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => onToggleFavourite(doc)}
              className={`rounded-lg p-1.5 transition-colors hover:bg-slate-100 ${
                doc.favourite ? 'text-amber-500' : 'text-slate-400 hover:text-amber-500'
              }`}
              aria-label={
                doc.favourite ? `Remove ${doc.name} from favourites` : `Add ${doc.name} to favourites`
              }
            >
              <Star className="h-4 w-4" fill={doc.favourite ? 'currentColor' : 'none'} />
            </button>
            {actionMenu}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onPreview(doc)}
          className="mt-3 block w-full text-left"
        >
          <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-slate-900 group-hover:text-blue-700">
            {doc.name}
          </h3>
        </button>

        <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-xs text-slate-500">
          <span>{kindLabel}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{formatBytes(doc.sizeBytes)}</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{formatShortDate(doc.createdTime)}</span>
        </p>

        <p className="mt-1 truncate text-xs text-slate-500" title={hierarchyLabel}>
          {hierarchyLabel}
        </p>

        {doc.notes && (
          <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600">{doc.notes}</p>
        )}
      </div>

      <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3">
        <button
          type="button"
          onClick={() => onPreview(doc)}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 whitespace-nowrap shrink-0"
        >
          <Eye className="h-3.5 w-3.5" /> Preview
        </button>
        <button
          type="button"
          onClick={() => onDownload(doc)}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          aria-label={`Download ${doc.name}`}
        >
          <Download className="h-3.5 w-3.5" /> Download
        </button>
      </div>
    </article>
  );
}
