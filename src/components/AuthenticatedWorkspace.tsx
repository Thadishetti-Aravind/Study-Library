import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  Clock,
  ExternalLink,
  Folder,
  FolderOpen,
  FolderPlus,
  Globe,
  HardDrive,
  Home,
  LayoutGrid,
  List,
  LogOut,
  Menu,
  Pencil,
  RefreshCw,
  Search,
  Settings,
  Star,
  Trash2,
  Upload,
  X,
  AlertCircle,
  CheckCircle2,
  FileText,
} from 'lucide-react';
import type {
  ConfirmDialogState,
  DocumentKind,
  FolderKind,
  LibrarySnapshot,
  NavView,
  SortOption,
  StudyDocument,
  StudyFolder,
} from '../types';
import {
  DriveApiError,
  createDriveFolder,
  downloadDriveFileBlob,
  fetchLibrarySnapshot,
  moveDriveItem,
  renameDriveItem,
  trashDriveItem,
  updateDocumentMetadata,
} from '../services/googleDrive';
import { getConfiguredOAuthClientId } from '../services/googleAuth';
import {
  buildFolderBreadcrumb,
  filterAndSortDocuments,
  formatBytes,
  getDescendantFolderIds,
  getDriveOpenUrl,
  getFolderKindLabel,
  inferChildFolderKind,
  paginateItems,
} from '../utils/libraryModel';
import { BrandMark } from './BrandMark';
import { ConfirmDialog } from './ConfirmDialog';
import { DocumentCard } from './DocumentCard';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import {
  CreateFolderDialog,
  EditDocumentDetailsDialog,
  MoveDocumentDialog,
  RenameDialog,
} from './FolderDialogs';
import { MoodleImportModal } from './MoodleImportModal';
import { SetupGuidesSection } from './SetupGuidesSection';
import { UploadModal } from './UploadModal';

interface AuthenticatedWorkspaceProps {
  user: User;
  token: string;
  onDisconnect: () => void;
  onReconnect: () => void;
  onAuthExpired: (message?: string) => void;
}

const NAV_ITEMS: Array<{ id: NavView; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'all', label: 'All Documents', icon: FileText },
  { id: 'semesters', label: 'Semesters', icon: FolderOpen },
  { id: 'subjects', label: 'Subjects', icon: BookOpen },
  { id: 'favourites', label: 'Favourites', icon: Star },
  { id: 'recent', label: 'Recent Documents', icon: Clock },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const TYPE_FILTERS: Array<{ id: DocumentKind | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'pdf', label: 'PDF' },
  { id: 'ppt', label: 'Slides' },
  { id: 'doc', label: 'Word' },
  { id: 'sheet', label: 'Sheets' },
  { id: 'image', label: 'Images' },
  { id: 'text', label: 'Text' },
];

const PAGE_SIZE = 12;

export function AuthenticatedWorkspace({
  user,
  token,
  onDisconnect,
  onReconnect,
  onAuthExpired,
}: AuthenticatedWorkspaceProps) {
  const [nav, setNav] = useState<NavView>('home');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [snapshot, setSnapshot] = useState<LibrarySnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters, search, layout & pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<DocumentKind | 'all'>('all');
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [layoutMode, setLayoutMode] = useState<'grid' | 'list'>('grid');
  const [page, setPage] = useState(1);

  // Folder explorer state
  const [activeFolderId, setActiveFolderId] = useState<string>('');
  const [includeSubfolders, setIncludeSubfolders] = useState(false);

  // Modals & dialogs
  const [previewDoc, setPreviewDoc] = useState<StudyDocument | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadDefaultFolderId, setUploadDefaultFolderId] = useState<string | undefined>(undefined);
  const [moodleOpen, setMoodleOpen] = useState(false);
  const [createFolderOpen, setCreateFolderOpen] = useState(false);
  const [createFolderParentId, setCreateFolderParentId] = useState<string>('');
  const [renameItem, setRenameItem] = useState<{ id: string; name: string; isFolder: boolean } | null>(null);
  const [moveDoc, setMoveDoc] = useState<StudyDocument | null>(null);
  const [editDoc, setEditDoc] = useState<StudyDocument | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  // Transient feedback toast
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showToast = useCallback((text: string, type: 'success' | 'error' = 'success') => {
    setToast({ text, type });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  }, []);

  const handleApiError = useCallback(
    (err: unknown, fallback = 'Something went wrong.') => {
      if (err instanceof DriveApiError && err.status === 401) {
        onAuthExpired(err.message);
        return;
      }
      const message = err instanceof Error ? err.message : fallback;
      showToast(message, 'error');
    },
    [onAuthExpired, showToast]
  );

  const loadLibrary = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setLoadError(null);

      try {
        const data = await fetchLibrarySnapshot(token);
        setSnapshot(data);
        setActiveFolderId((prev) => {
          if (!prev) return data.rootFolderId;
          if (prev === data.rootFolderId) return prev;
          return data.folders.some((f) => f.id === prev) ? prev : data.rootFolderId;
        });
      } catch (err) {
        if (err instanceof DriveApiError && err.status === 401) {
          onAuthExpired(err.message);
          return;
        }
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Unable to connect to Google Drive. Check your connection and try again.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token, onAuthExpired]
  );

  useEffect(() => {
    loadLibrary(false);
  }, [loadLibrary]);

  // Reset pagination whenever filters change
  useEffect(() => {
    setPage(1);
  }, [searchQuery, kindFilter, sortBy, nav, activeFolderId]);

  const rootFolderId = snapshot?.rootFolderId || '';
  const folders = snapshot?.folders || [];
  const documents = snapshot?.documents || [];
  const storageQuota = snapshot?.storageQuota || null;

  const semesters = useMemo(
    () => folders.filter((f) => f.folderKind === 'semester' || f.parentId === rootFolderId),
    [folders, rootFolderId]
  );

  const subjects = useMemo(
    () => folders.filter((f) => f.folderKind === 'subject'),
    [folders]
  );

  const folderDocCountMap = useMemo(() => {
    const counts = new Map<string, number>();
    for (const folder of folders) {
      const descendants = getDescendantFolderIds(folder.id, folders);
      const count = documents.filter((d) => descendants.has(d.parentId)).length;
      counts.set(folder.id, count);
    }
    return counts;
  }, [folders, documents]);

  const recentlyOpened = useMemo(
    () =>
      [...documents]
        .filter((d) => Boolean(d.lastOpenedAt))
        .sort(
          (a, b) =>
            new Date(b.lastOpenedAt || 0).getTime() - new Date(a.lastOpenedAt || 0).getTime()
        )
        .slice(0, 8),
    [documents]
  );

  const recentlyUploaded = useMemo(() => documents.slice(0, 8), [documents]);

  const favouriteDocs = useMemo(
    () => filterAndSortDocuments(documents, { favouritesOnly: true, query: searchQuery, sortBy }),
    [documents, searchQuery, sortBy]
  );

  const filteredAllDocs = useMemo(
    () =>
      filterAndSortDocuments(documents, {
        query: searchQuery,
        kind: kindFilter,
        sortBy,
      }),
    [documents, searchQuery, kindFilter, sortBy]
  );

  const paginatedAllDocs = useMemo(
    () => paginateItems(filteredAllDocs, page, PAGE_SIZE),
    [filteredAllDocs, page]
  );

  // Active folder children & documents (for Semesters/Folders explorer)
  const currentExplorerFolderId = activeFolderId || rootFolderId;
  const explorerBreadcrumb = useMemo(
    () =>
      currentExplorerFolderId && rootFolderId
        ? buildFolderBreadcrumb(currentExplorerFolderId, rootFolderId, folders)
        : [],
    [currentExplorerFolderId, rootFolderId, folders]
  );
  const currentExplorerFolder = explorerBreadcrumb[explorerBreadcrumb.length - 1] || null;
  const childFolders = useMemo(
    () => folders.filter((f) => f.parentId === currentExplorerFolderId),
    [folders, currentExplorerFolderId]
  );
  const explorerDocs = useMemo(() => {
    const scopeDocs = includeSubfolders
      ? documents.filter((d) => {
          const descendants = getDescendantFolderIds(currentExplorerFolderId, folders);
          return descendants.has(d.parentId);
        })
      : documents.filter((d) => d.parentId === currentExplorerFolderId);
    return filterAndSortDocuments(scopeDocs, { query: searchQuery, kind: kindFilter, sortBy });
  }, [documents, folders, currentExplorerFolderId, includeSubfolders, searchQuery, kindFilter, sortBy]);

  // Actions
  const handlePreview = async (doc: StudyDocument) => {
    setPreviewDoc(doc);
    const nowIso = new Date().toISOString();
    // Optimistically stamp lastOpenedAt
    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            documents: prev.documents.map((d) =>
              d.id === doc.id ? { ...d, lastOpenedAt: nowIso } : d
            ),
          }
        : prev
    );
    try {
      await updateDocumentMetadata(token, doc.id, { lastOpenedAt: nowIso });
    } catch {
      // Non-blocking: preview continues seamlessly even if timestamp update fails
    }
  };

  const handleDownload = async (doc: StudyDocument) => {
    try {
      showToast(`Preparing download for ${doc.name}…`);
      const blob = await downloadDriveFileBlob(token, doc.id, doc.mimeType);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const isGoogleNative = doc.mimeType.startsWith('application/vnd.google-apps.');
      link.download = isGoogleNative && !doc.name.toLowerCase().endsWith('.pdf') ? `${doc.name}.pdf` : doc.name;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err) {
      handleApiError(err, 'Failed to download this file.');
    }
  };

  const handleToggleFavourite = async (doc: StudyDocument) => {
    const nextFav = !doc.favourite;
    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            documents: prev.documents.map((d) =>
              d.id === doc.id ? { ...d, favourite: nextFav } : d
            ),
          }
        : prev
    );
    if (previewDoc?.id === doc.id) {
      setPreviewDoc({ ...previewDoc, favourite: nextFav });
    }
    try {
      await updateDocumentMetadata(token, doc.id, { favourite: nextFav });
      showToast(nextFav ? 'Added to favourites' : 'Removed from favourites');
    } catch (err) {
      // Roll back on failure
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              documents: prev.documents.map((d) =>
                d.id === doc.id ? { ...d, favourite: doc.favourite } : d
              ),
            }
          : prev
      );
      handleApiError(err, 'Could not update favourite status.');
    }
  };

  const handleSaveNotes = async (doc: StudyDocument, notes: string) => {
    try {
      await updateDocumentMetadata(token, doc.id, { notes });
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              documents: prev.documents.map((d) => (d.id === doc.id ? { ...d, notes } : d)),
            }
          : prev
      );
      if (previewDoc?.id === doc.id) {
        setPreviewDoc({ ...previewDoc, notes });
      }
      showToast('Notes saved to Google Drive');
    } catch (err) {
      handleApiError(err, 'Could not save notes.');
      throw err;
    }
  };

  const handleCreateFolder = async (params: {
    name: string;
    parentId: string;
    folderKind: FolderKind;
  }) => {
    try {
      await createDriveFolder(token, params);
      showToast(`Created ${getFolderKindLabel(params.folderKind).toLowerCase()} "${params.name}"`);
      await loadLibrary(true);
    } catch (err) {
      handleApiError(err, 'Could not create folder.');
      throw err;
    }
  };

  const handleRenameSubmit = async (id: string, newName: string, isFolder: boolean) => {
    try {
      await renameDriveItem(token, id, newName, isFolder);
      showToast(`Renamed to "${newName}"`);
      await loadLibrary(true);
    } catch (err) {
      handleApiError(err, 'Could not rename item.');
      throw err;
    }
  };

  const handleMoveSubmit = async (doc: StudyDocument, toFolderId: string) => {
    try {
      await moveDriveItem(token, doc.id, doc.parentId, toFolderId);
      showToast(`Moved "${doc.name}"`);
      await loadLibrary(true);
    } catch (err) {
      handleApiError(err, 'Could not move document.');
      throw err;
    }
  };

  const handleEditDetailsSubmit = async (
    doc: StudyDocument,
    updates: { name: string; notes: string; favourite: boolean }
  ) => {
    try {
      await updateDocumentMetadata(token, doc.id, updates);
      showToast(`Updated "${updates.name}"`);
      await loadLibrary(true);
    } catch (err) {
      handleApiError(err, 'Could not update document details.');
      throw err;
    }
  };

  const requestDeleteDocument = (doc: StudyDocument) => {
    setConfirmDialog({
      title: `Move "${doc.name}" to Trash?`,
      description:
        'This removes the document from Study Library and moves its Google Drive copy to Trash. You can restore it from Google Drive Trash if you change your mind.',
      confirmLabel: 'Move to Trash',
      tone: 'danger',
      details: [
        doc.folderPath.length > 0 ? `Location: ${doc.folderPath.join(' / ')}` : 'Location: Study Library root',
        `Size: ${formatBytes(doc.sizeBytes)}`,
      ],
      onConfirm: async () => {
        try {
          await trashDriveItem(token, doc.id);
          if (previewDoc?.id === doc.id) setPreviewDoc(null);
          showToast(`Moved "${doc.name}" to Google Drive Trash`);
          await loadLibrary(true);
        } catch (err) {
          handleApiError(err, 'Failed to move file to Trash.');
        }
      },
    });
  };

  const requestDeleteFolder = (folder: StudyFolder) => {
    const insideCount = folderDocCountMap.get(folder.id) ?? 0;
    setConfirmDialog({
      title: `Move folder "${folder.name}" to Trash?`,
      description:
        'Moving this folder to Google Drive Trash will also hide all subfolders and files inside it from Study Library. You can restore it anytime from Google Drive Trash.',
      confirmLabel: 'Move folder to Trash',
      tone: 'danger',
      details: [
        `Type: ${getFolderKindLabel(folder.folderKind)}`,
        `Documents inside: ${insideCount}`,
      ],
      onConfirm: async () => {
        try {
          await trashDriveItem(token, folder.id);
          if (activeFolderId === folder.id) {
            setActiveFolderId(folder.parentId || rootFolderId);
          }
          showToast(`Moved folder "${folder.name}" to Google Drive Trash`);
          await loadLibrary(true);
        } catch (err) {
          handleApiError(err, 'Failed to move folder to Trash.');
        }
      },
    });
  };

  const requestDisconnect = () => {
    setConfirmDialog({
      title: 'Disconnect Google account?',
      description:
        'This signs you out of Study Library and clears your in-memory access token. Your documents remain safely stored in Google Drive.',
      confirmLabel: 'Disconnect',
      tone: 'danger',
      onConfirm: () => {
        onDisconnect();
      },
    });
  };

  const openFolderInExplorer = (folderId: string) => {
    setActiveFolderId(folderId);
    setNav('semesters');
    setSearchQuery('');
  };

  const openUploadForFolder = (folderId?: string) => {
    setUploadDefaultFolderId(folderId || currentExplorerFolderId || rootFolderId);
    setUploadOpen(true);
  };

  const openCreateFolderIn = (parentId: string) => {
    setCreateFolderParentId(parentId || rootFolderId);
    setCreateFolderOpen(true);
  };

  // Storage percentage
  const storagePercent =
    storageQuota && storageQuota.limit && storageQuota.limit > 0
      ? Math.min(100, Math.round((storageQuota.usage / storageQuota.limit) * 100))
      : null;

  const studyLibraryTotalBytes = useMemo(
    () => documents.reduce((acc, d) => acc + d.sizeBytes, 0),
    [documents]
  );

  const renderDocsCollection = (items: StudyDocument[]) => {
    if (layoutMode === 'list') {
      return (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          {items.map((doc) => (
            <DocumentCard
              key={doc.id}
              doc={doc}
              layout="list"
              onPreview={handlePreview}
              onDownload={handleDownload}
              onToggleFavourite={handleToggleFavourite}
              onRename={(d) => setRenameItem({ id: d.id, name: d.name, isFolder: false })}
              onEditDetails={setEditDoc}
              onMove={setMoveDoc}
              onDelete={requestDeleteDocument}
            />
          ))}
        </div>
      );
    }

    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {items.map((doc) => (
          <DocumentCard
            key={doc.id}
            doc={doc}
            layout="grid"
            onPreview={handlePreview}
            onDownload={handleDownload}
            onToggleFavourite={handleToggleFavourite}
            onRename={(d) => setRenameItem({ id: d.id, name: d.name, isFolder: false })}
            onEditDetails={setEditDoc}
            onMove={setMoveDoc}
            onDelete={requestDeleteDocument}
          />
        ))}
      </div>
    );
  };

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-5 py-5">
        <button
          type="button"
          onClick={() => {
            setNav('home');
            setMobileNavOpen(false);
          }}
          className="text-left"
        >
          <BrandMark />
        </button>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav aria-label="Primary navigation" className="flex-1 space-y-1 px-3 py-2">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = nav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setNav(item.id);
                setMobileNavOpen(false);
              }}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-blue-50 text-blue-800'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon
                className={`h-4.5 w-4.5 shrink-0 ${active ? 'text-blue-700' : 'text-slate-400'}`}
                aria-hidden="true"
              />
              <span>{item.label}</span>
              {item.id === 'favourites' && documents.some((d) => d.favourite) && (
                <span className="ml-auto font-mono text-xs text-slate-400 tabular-nums">
                  {documents.filter((d) => d.favourite).length}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Storage usage summary */}
      <div className="border-t border-slate-200 p-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
          <HardDrive className="h-4 w-4 text-blue-700" aria-hidden="true" />
          <span>Google Drive Storage</span>
        </div>
        {storageQuota ? (
          <div className="mt-2">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className={`h-full rounded-full transition-all ${
                  storagePercent !== null && storagePercent > 90 ? 'bg-red-600' : 'bg-blue-700'
                }`}
                style={{ width: `${storagePercent ?? 8}%` }}
              />
            </div>
            <p className="mt-1.5 font-mono text-[11px] text-slate-600 tabular-nums">
              {formatBytes(storageQuota.usage)}
              {storageQuota.limit ? ` of ${formatBytes(storageQuota.limit)}` : ' used'}
            </p>
          </div>
        ) : (
          <p className="mt-1.5 font-mono text-[11px] text-slate-500 tabular-nums">
            {formatBytes(studyLibraryTotalBytes)} in Study Library
          </p>
        )}

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-slate-900">
              {user.displayName || 'Google Account'}
            </p>
            <p className="truncate text-[11px] text-slate-500">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={requestDisconnect}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600"
            aria-label="Disconnect Google account"
            title="Disconnect"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:block lg:sticky lg:top-0 lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 h-full w-72 max-w-[82vw] border-r border-slate-200 bg-white shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact Sticky Top Header (well under 15% mobile height) */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="relative min-w-0 flex-1 max-w-lg">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (nav === 'settings' || nav === 'subjects') {
                    setNav('all');
                  }
                }}
                placeholder="Search by file, subject, semester, unit…"
                aria-label="Search documents"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => loadLibrary(true)}
              disabled={refreshing || loading}
              className="hidden rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 sm:inline-flex disabled:opacity-50"
              aria-label="Refresh library from Google Drive"
              title="Refresh from Google Drive"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setMoodleOpen(true)}
              disabled={!rootFolderId}
              className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 sm:inline-flex whitespace-nowrap shrink-0"
            >
              <Globe className="h-4 w-4 text-blue-700" />
              Import URL
            </button>
            <button
              type="button"
              onClick={() => openUploadForFolder()}
              disabled={!rootFolderId}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Upload className="h-4 w-4" />
              <span className="hidden sm:inline">Upload</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {loading ? (
            <div className="space-y-6">
              <div className="h-8 w-56 animate-pulse rounded-lg bg-slate-200" />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-24 animate-pulse rounded-xl bg-slate-200/80" />
                ))}
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-44 animate-pulse rounded-xl bg-slate-200/70" />
                ))}
              </div>
            </div>
          ) : loadError ? (
            <div className="mx-auto mt-10 max-w-lg rounded-2xl border border-red-200 bg-white p-8 text-center">
              <AlertCircle className="mx-auto h-9 w-9 text-red-600" />
              <h1 className="mt-3 text-lg font-semibold text-slate-900">
                Could not load your Google Drive library
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{loadError}</p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => loadLibrary(false)}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
                >
                  <RefreshCw className="h-4 w-4" /> Retry
                </button>
                <button
                  type="button"
                  onClick={onReconnect}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Reconnect Google Account
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* HOME / DASHBOARD */}
              {nav === 'home' && (
                <div className="space-y-8">
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                        Study Library
                      </h1>
                      <p className="mt-1 text-sm text-slate-600">
                        Stored directly in your Google Drive folder across laptop and mobile.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setMoodleOpen(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 sm:hidden"
                      >
                        <Globe className="h-4 w-4 text-blue-700" /> Import URL
                      </button>
                      <button
                        type="button"
                        onClick={() => openCreateFolderIn(rootFolderId)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <FolderPlus className="h-4 w-4 text-blue-700" /> New folder
                      </button>
                    </div>
                  </div>

                  {/* Clean horizontal metric strip */}
                  <section className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 lg:grid-cols-4">
                    <div className="bg-white p-5">
                      <p className="text-xs font-medium text-slate-500">Total documents</p>
                      <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                        {documents.length}
                      </p>
                    </div>
                    <div className="bg-white p-5">
                      <p className="text-xs font-medium text-slate-500">Semesters &amp; top folders</p>
                      <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                        {semesters.length}
                      </p>
                    </div>
                    <div className="bg-white p-5">
                      <p className="text-xs font-medium text-slate-500">Subjects</p>
                      <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                        {subjects.length}
                      </p>
                    </div>
                    <div className="bg-white p-5">
                      <p className="text-xs font-medium text-slate-500">Drive space used</p>
                      <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                        {storageQuota
                          ? formatBytes(storageQuota.usage)
                          : formatBytes(studyLibraryTotalBytes)}
                      </p>
                      {storageQuota?.limit && (
                        <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                          of {formatBytes(storageQuota.limit)}
                        </p>
                      )}
                    </div>
                  </section>

                  {/* Real Empty State for new libraries */}
                  {documents.length === 0 && folders.length === 0 ? (
                    <section className="rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center">
                      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                        <FolderOpen className="h-6 w-6" />
                      </div>
                      <h2 className="mt-4 text-lg font-semibold text-slate-900">
                        Your Google Drive library is ready
                      </h2>
                      <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-600">
                        A dedicated <strong>Study Library</strong> folder has been prepared in your
                        Google Drive. Start by creating your first semester or uploading a PDF,
                        slide deck, or lecture document.
                      </p>
                      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                        <button
                          type="button"
                          onClick={() => openUploadForFolder(rootFolderId)}
                          className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
                        >
                          <Upload className="h-4 w-4" /> Upload first document
                        </button>
                        <button
                          type="button"
                          onClick={() => openCreateFolderIn(rootFolderId)}
                          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <FolderPlus className="h-4 w-4" /> Create first semester
                        </button>
                        <button
                          type="button"
                          onClick={() => setMoodleOpen(true)}
                          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Globe className="h-4 w-4" /> Import from Moodle
                        </button>
                      </div>
                    </section>
                  ) : (
                    <>
                      {/* Search results override on Home when user types */}
                      {searchQuery.trim() ? (
                        <section className="space-y-4">
                          <div className="flex items-center justify-between">
                            <h2 className="text-base font-semibold text-slate-900">
                              Search results ({filteredAllDocs.length})
                            </h2>
                            <button
                              type="button"
                              onClick={() => setSearchQuery('')}
                              className="text-xs font-medium text-blue-700 hover:underline"
                            >
                              Clear search
                            </button>
                          </div>
                          {filteredAllDocs.length > 0 ? (
                            renderDocsCollection(filteredAllDocs.slice(0, 12))
                          ) : (
                            <p className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                              No documents match &ldquo;{searchQuery}&rdquo;.
                            </p>
                          )}
                        </section>
                      ) : (
                        <>
                          {/* Semesters Overview */}
                          {semesters.length > 0 && (
                            <section className="space-y-3">
                              <div className="flex items-center justify-between">
                                <h2 className="text-base font-semibold text-slate-900">
                                  Semesters &amp; folders
                                </h2>
                                <button
                                  type="button"
                                  onClick={() => setNav('semesters')}
                                  className="text-xs font-medium text-blue-700 hover:underline"
                                >
                                  Browse all
                                </button>
                              </div>
                              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                {semesters.slice(0, 8).map((folder) => {
                                  const count = folderDocCountMap.get(folder.id) ?? 0;
                                  return (
                                    <button
                                      key={folder.id}
                                      type="button"
                                      onClick={() => openFolderInExplorer(folder.id)}
                                      className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/40"
                                    >
                                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                                        <Folder className="h-5 w-5" aria-hidden="true" />
                                      </span>
                                      <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm font-semibold text-slate-900">
                                          {folder.name}
                                        </span>
                                        <span className="mt-0.5 block text-xs text-slate-500 tabular-nums">
                                          {count} {count === 1 ? 'document' : 'documents'}
                                        </span>
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            </section>
                          )}

                          {/* Quick Access to Subjects */}
                          {subjects.length > 0 && (
                            <section className="space-y-3">
                              <div className="flex items-center justify-between">
                                <h2 className="text-base font-semibold text-slate-900">Subjects</h2>
                                <button
                                  type="button"
                                  onClick={() => setNav('subjects')}
                                  className="text-xs font-medium text-blue-700 hover:underline"
                                >
                                  View all subjects
                                </button>
                              </div>
                              <div className="flex flex-wrap gap-2">
                                {subjects.slice(0, 10).map((sub) => (
                                  <button
                                    key={sub.id}
                                    type="button"
                                    onClick={() => openFolderInExplorer(sub.id)}
                                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:border-blue-300 hover:text-blue-700"
                                  >
                                    <BookOpen className="h-4 w-4 text-blue-600" aria-hidden="true" />
                                    <span>{sub.name}</span>
                                    <span className="font-mono text-xs text-slate-400 tabular-nums">
                                      {folderDocCountMap.get(sub.id) ?? 0}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            </section>
                          )}

                          {/* Recently Opened */}
                          {recentlyOpened.length > 0 && (
                            <section className="space-y-3">
                              <div className="flex items-center justify-between">
                                <h2 className="text-base font-semibold text-slate-900">
                                  Recently opened
                                </h2>
                                <button
                                  type="button"
                                  onClick={() => setNav('recent')}
                                  className="text-xs font-medium text-blue-700 hover:underline"
                                >
                                  See all recent
                                </button>
                              </div>
                              {renderDocsCollection(recentlyOpened.slice(0, 4))}
                            </section>
                          )}

                          {/* Favourites */}
                          {favouriteDocs.length > 0 && (
                            <section className="space-y-3">
                              <div className="flex items-center justify-between">
                                <h2 className="text-base font-semibold text-slate-900">
                                  Favourites
                                </h2>
                                <button
                                  type="button"
                                  onClick={() => setNav('favourites')}
                                  className="text-xs font-medium text-blue-700 hover:underline"
                                >
                                  View favourites
                                </button>
                              </div>
                              {renderDocsCollection(favouriteDocs.slice(0, 4))}
                            </section>
                          )}

                          {/* Recently Uploaded */}
                          {recentlyUploaded.length > 0 && (
                            <section className="space-y-3">
                              <div className="flex items-center justify-between">
                                <h2 className="text-base font-semibold text-slate-900">
                                  Recently uploaded
                                </h2>
                                <button
                                  type="button"
                                  onClick={() => setNav('all')}
                                  className="text-xs font-medium text-blue-700 hover:underline"
                                >
                                  All documents
                                </button>
                              </div>
                              {renderDocsCollection(recentlyUploaded.slice(0, 4))}
                            </section>
                          )}
                        </>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* ALL DOCUMENTS */}
              {nav === 'all' && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                        All Documents
                      </h1>
                      <p className="mt-1 text-sm text-slate-600 tabular-nums">
                        {filteredAllDocs.length} matching{' '}
                        {filteredAllDocs.length === 1 ? 'document' : 'documents'} in Google Drive
                      </p>
                    </div>
                  </div>

                  {/* Filter bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1">
                      {TYPE_FILTERS.map((tf) => (
                        <button
                          key={tf.id}
                          type="button"
                          onClick={() => setKindFilter(tf.id)}
                          className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                            kindFilter === tf.id
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {tf.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as SortOption)}
                        aria-label="Sort documents"
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
                      >
                        <option value="newest">Newest uploaded</option>
                        <option value="oldest">Oldest uploaded</option>
                        <option value="recentOpened">Recently opened</option>
                        <option value="name">Name (A–Z)</option>
                        <option value="size">Largest size</option>
                      </select>

                      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                        <button
                          type="button"
                          onClick={() => setLayoutMode('grid')}
                          className={`rounded-md p-1.5 ${
                            layoutMode === 'grid'
                              ? 'bg-slate-100 text-blue-700'
                              : 'text-slate-400 hover:text-slate-700'
                          }`}
                          aria-label="Grid view"
                        >
                          <LayoutGrid className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setLayoutMode('list')}
                          className={`rounded-md p-1.5 ${
                            layoutMode === 'list'
                              ? 'bg-slate-100 text-blue-700'
                              : 'text-slate-400 hover:text-slate-700'
                          }`}
                          aria-label="List view"
                        >
                          <List className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {paginatedAllDocs.items.length > 0 ? (
                    <>
                      {renderDocsCollection(paginatedAllDocs.items)}
                      {paginatedAllDocs.totalPages > 1 && (
                        <div className="flex items-center justify-between border-t border-slate-200 pt-4 text-sm text-slate-600">
                          <span className="font-mono text-xs tabular-nums">
                            Page {paginatedAllDocs.page} of {paginatedAllDocs.totalPages}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setPage((p) => Math.max(1, p - 1))}
                              disabled={paginatedAllDocs.page <= 1}
                              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                            >
                              Previous
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPage((p) => Math.min(paginatedAllDocs.totalPages, p + 1))
                              }
                              disabled={paginatedAllDocs.page >= paginatedAllDocs.totalPages}
                              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                            >
                              Next
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="rounded-xl border border-slate-200 bg-white p-12 text-center">
                      <p className="text-sm font-medium text-slate-900">No documents found</p>
                      <p className="mt-1 text-xs text-slate-500">
                        Try clearing filters or upload a new file directly to Google Drive.
                      </p>
                      <button
                        type="button"
                        onClick={() => openUploadForFolder()}
                        className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                      >
                        <Upload className="h-3.5 w-3.5" /> Upload document
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* SEMESTERS & FOLDERS EXPLORER */}
              {nav === 'semesters' && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-1 text-sm text-slate-500">
                        <button
                          type="button"
                          onClick={() => setActiveFolderId(rootFolderId)}
                          className={`hover:text-blue-700 ${
                            currentExplorerFolderId === rootFolderId
                              ? 'font-semibold text-slate-900'
                              : ''
                          }`}
                        >
                          Study Library
                        </button>
                        {explorerBreadcrumb.map((crumb, idx) => (
                          <span key={crumb.id} className="inline-flex items-center gap-1">
                            <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                            <button
                              type="button"
                              onClick={() => setActiveFolderId(crumb.id)}
                              className={`hover:text-blue-700 ${
                                idx === explorerBreadcrumb.length - 1
                                  ? 'font-semibold text-slate-900'
                                  : ''
                              }`}
                            >
                              {crumb.name}
                            </button>
                          </span>
                        ))}
                      </div>
                      <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
                        {currentExplorerFolder ? currentExplorerFolder.name : 'Semesters & Folders'}
                      </h1>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {currentExplorerFolder && (
                        <button
                          type="button"
                          onClick={() =>
                            setActiveFolderId(currentExplorerFolder.parentId || rootFolderId)
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <ArrowLeft className="h-3.5 w-3.5" /> Up
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openCreateFolderIn(currentExplorerFolderId)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <FolderPlus className="h-4 w-4 text-blue-700" />
                        New {getFolderKindLabel(inferChildFolderKind(currentExplorerFolder?.folderKind ?? 'root')).toLowerCase()}
                      </button>
                      <button
                        type="button"
                        onClick={() => openUploadForFolder(currentExplorerFolderId)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                      >
                        <Upload className="h-4 w-4" /> Upload here
                      </button>
                    </div>
                  </div>

                  {/* Child folders */}
                  {childFolders.length > 0 && (
                    <section className="space-y-3">
                      <h2 className="text-sm font-semibold text-slate-700">
                        Folders ({childFolders.length})
                      </h2>
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                        {childFolders.map((folder) => {
                          const docCount = folderDocCountMap.get(folder.id) ?? 0;
                          return (
                            <div
                              key={folder.id}
                              className="group flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3.5 transition-colors hover:border-blue-300"
                            >
                              <button
                                type="button"
                                onClick={() => setActiveFolderId(folder.id)}
                                className="flex min-w-0 flex-1 items-center gap-3 text-left"
                              >
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                                  <Folder className="h-4.5 w-4.5" aria-hidden="true" />
                                </span>
                                <span className="min-w-0">
                                  <span className="block truncate text-sm font-semibold text-slate-900 group-hover:text-blue-700">
                                    {folder.name}
                                  </span>
                                  <span className="block text-xs text-slate-500">
                                    {getFolderKindLabel(folder.folderKind)} ·{' '}
                                    <span className="tabular-nums">{docCount}</span>
                                  </span>
                                </span>
                              </button>
                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRenameItem({
                                      id: folder.id,
                                      name: folder.name,
                                      isFolder: true,
                                    })
                                  }
                                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                  aria-label={`Rename folder ${folder.name}`}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => requestDeleteFolder(folder)}
                                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                  aria-label={`Move folder ${folder.name} to Trash`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {/* Documents inside active folder */}
                  <section className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-sm font-semibold text-slate-700">
                        Documents ({explorerDocs.length})
                      </h2>
                      <label className="inline-flex items-center gap-2 text-xs text-slate-600">
                        <input
                          type="checkbox"
                          checked={includeSubfolders}
                          onChange={(e) => setIncludeSubfolders(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700"
                        />
                        Include subfolders
                      </label>
                    </div>
                    {explorerDocs.length > 0 ? (
                      renderDocsCollection(explorerDocs)
                    ) : (
                      <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
                        <p className="text-sm font-medium text-slate-800">
                          {childFolders.length > 0
                            ? 'No files directly inside this folder yet.'
                            : 'This folder is empty.'}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Create subfolders for subjects or units, or upload documents directly here.
                        </p>
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* SUBJECTS VIEW */}
              {nav === 'subjects' && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <h1 className="text-2xl font-bold tracking-tight text-slate-900">Subjects</h1>
                      <p className="mt-1 text-sm text-slate-600">
                        Jump straight into any subject across your semesters.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openCreateFolderIn(semesters[0]?.id || rootFolderId)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                    >
                      <FolderPlus className="h-4 w-4" /> New subject
                    </button>
                  </div>

                  {subjects.length > 0 ? (
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {subjects.map((sub) => {
                        const parentSem = folders.find((f) => f.id === sub.parentId);
                        const unitCount = folders.filter((f) => f.parentId === sub.id).length;
                        const docCount = folderDocCountMap.get(sub.id) ?? 0;
                        return (
                          <div
                            key={sub.id}
                            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-blue-300"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <button
                                type="button"
                                onClick={() => openFolderInExplorer(sub.id)}
                                className="min-w-0 flex-1 text-left"
                              >
                                <p className="text-xs font-medium text-blue-700">
                                  {parentSem?.name || 'Study Library'}
                                </p>
                                <h2 className="mt-1 truncate text-base font-semibold text-slate-900">
                                  {sub.name}
                                </h2>
                                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                                  {unitCount} {unitCount === 1 ? 'unit/folder' : 'units/folders'} ·{' '}
                                  {docCount} {docCount === 1 ? 'document' : 'documents'}
                                </p>
                              </button>
                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRenameItem({ id: sub.id, name: sub.name, isFolder: true })
                                  }
                                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                  aria-label={`Rename subject ${sub.name}`}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => requestDeleteFolder(sub)}
                                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                  aria-label={`Move subject ${sub.name} to Trash`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                            <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3">
                              <button
                                type="button"
                                onClick={() => openFolderInExplorer(sub.id)}
                                className="text-xs font-semibold text-blue-700 hover:underline"
                              >
                                Open folder
                              </button>
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                              <button
                                type="button"
                                onClick={() => openUploadForFolder(sub.id)}
                                className="text-xs font-medium text-slate-600 hover:text-slate-900"
                              >
                                Upload here
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-slate-200 bg-white p-12 text-center">
                      <BookOpen className="mx-auto h-8 w-8 text-slate-400" />
                      <h2 className="mt-3 text-base font-semibold text-slate-900">
                        No subjects created yet
                      </h2>
                      <p className="mt-1 text-sm text-slate-500">
                        Organize your courses inside semesters for fast access during revision.
                      </p>
                      <button
                        type="button"
                        onClick={() => openCreateFolderIn(semesters[0]?.id || rootFolderId)}
                        className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                      >
                        <FolderPlus className="h-4 w-4" /> Create first subject
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* FAVOURITES VIEW */}
              {nav === 'favourites' && (
                <div className="space-y-6">
                  <div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900">Favourites</h1>
                    <p className="mt-1 text-sm text-slate-600">
                      Quick access to starred notes, formula sheets, and exam decks.
                    </p>
                  </div>
                  {favouriteDocs.length > 0 ? (
                    renderDocsCollection(favouriteDocs)
                  ) : (
                    <div className="rounded-xl border border-slate-200 bg-white p-12 text-center">
                      <Star className="mx-auto h-8 w-8 text-slate-300" />
                      <h2 className="mt-3 text-base font-semibold text-slate-900">
                        No favourite documents yet
                      </h2>
                      <p className="mt-1 text-sm text-slate-500">
                        Click the star icon on any document card or preview bar to pin it here.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* RECENT DOCUMENTS VIEW */}
              {nav === 'recent' && (
                <div className="space-y-8">
                  <div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                      Recent Documents
                    </h1>
                    <p className="mt-1 text-sm text-slate-600">
                      Jump back into what you recently opened or uploaded.
                    </p>
                  </div>

                  <section className="space-y-3">
                    <h2 className="text-base font-semibold text-slate-900">Recently opened</h2>
                    {recentlyOpened.length > 0 ? (
                      renderDocsCollection(recentlyOpened)
                    ) : (
                      <p className="rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
                        Documents you preview inside Study Library will appear here automatically.
                      </p>
                    )}
                  </section>

                  <section className="space-y-3">
                    <h2 className="text-base font-semibold text-slate-900">Recently uploaded</h2>
                    {recentlyUploaded.length > 0 ? (
                      renderDocsCollection(recentlyUploaded)
                    ) : (
                      <p className="rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
                        No documents uploaded yet.
                      </p>
                    )}
                  </section>
                </div>
              )}

              {/* SETTINGS & GUIDES */}
              {nav === 'settings' && (
                <div className="max-w-4xl space-y-6">
                  <div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900">Settings</h1>
                    <p className="mt-1 text-sm text-slate-600">
                      Manage your Google Drive connection, storage usage, and device setup.
                    </p>
                  </div>

                  <section className="rounded-xl border border-slate-200 bg-white p-6">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <p className="text-xs font-medium text-slate-500">Connected Google account</p>
                        <p className="mt-1 text-base font-semibold text-slate-900">
                          {user.displayName || 'Google User'}
                        </p>
                        <p className="text-sm text-slate-600">{user.email}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {snapshot?.rootFolderLink && (
                          <a
                            href={getDriveOpenUrl(rootFolderId, snapshot.rootFolderLink)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <ExternalLink className="h-4 w-4" /> Open Drive folder
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={onReconnect}
                          className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Switch account
                        </button>
                        <button
                          type="button"
                          onClick={requestDisconnect}
                          className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-sm font-medium text-red-700 hover:bg-red-100"
                        >
                          Disconnect
                        </button>
                      </div>
                    </div>

                    {storageQuota && (
                      <div className="mt-5 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-3">
                        <div>
                          <p className="text-xs text-slate-500">Total account usage</p>
                          <p className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                            {formatBytes(storageQuota.usage)}
                            {storageQuota.limit ? ` / ${formatBytes(storageQuota.limit)}` : ''}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-slate-500">Study Library files</p>
                          <p className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                            {formatBytes(studyLibraryTotalBytes)} ({documents.length} files)
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-slate-500">Google Drive Trash</p>
                          <p className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                            {formatBytes(storageQuota.usageInDriveTrash)}
                          </p>
                        </div>
                      </div>
                    )}
                  </section>

                  <SetupGuidesSection oauthClientId={getConfiguredOAuthClientId()} />
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Document Previewer */}
      <DocumentPreviewModal
        doc={previewDoc}
        token={token}
        onClose={() => setPreviewDoc(null)}
        onDownload={handleDownload}
        onToggleFavourite={handleToggleFavourite}
        onSaveNotes={handleSaveNotes}
        onAuthExpired={() => onAuthExpired()}
      />

      {/* Upload Modal */}
      {rootFolderId && (
        <UploadModal
          open={uploadOpen}
          token={token}
          rootFolderId={rootFolderId}
          folders={folders}
          defaultFolderId={uploadDefaultFolderId}
          onClose={() => setUploadOpen(false)}
          onUploaded={async () => {
            showToast('Document(s) saved permanently to Google Drive');
            await loadLibrary(true);
          }}
          onFolderCreated={(created) => {
            setSnapshot((prev) =>
              prev ? { ...prev, folders: [...prev.folders, created] } : prev
            );
          }}
          onAuthExpired={() => onAuthExpired()}
        />
      )}

      {/* Import from Moodle / URL Modal */}
      {rootFolderId && (
        <MoodleImportModal
          open={moodleOpen}
          token={token}
          rootFolderId={rootFolderId}
          folders={folders}
          defaultFolderId={currentExplorerFolderId}
          onClose={() => setMoodleOpen(false)}
          onImported={async () => {
            showToast('Imported document saved to Google Drive');
            await loadLibrary(true);
          }}
          onSwitchToManualUpload={(destFolderId) => openUploadForFolder(destFolderId)}
          onAuthExpired={() => onAuthExpired()}
        />
      )}

      {/* Folder & File Management Dialogs */}
      {rootFolderId && (
        <>
          <CreateFolderDialog
            open={createFolderOpen}
            rootFolderId={rootFolderId}
            folders={folders}
            defaultParentId={createFolderParentId || rootFolderId}
            onClose={() => setCreateFolderOpen(false)}
            onSubmit={handleCreateFolder}
          />
          <RenameDialog
            item={renameItem}
            onClose={() => setRenameItem(null)}
            onSubmit={handleRenameSubmit}
          />
          <MoveDocumentDialog
            doc={moveDoc}
            rootFolderId={rootFolderId}
            folders={folders}
            onClose={() => setMoveDoc(null)}
            onSubmit={handleMoveSubmit}
          />
          <EditDocumentDetailsDialog
            doc={editDoc}
            onClose={() => setEditDoc(null)}
            onSubmit={handleEditDetailsSubmit}
          />
        </>
      )}

      {/* Explicit Confirmation Dialog for Destructive Operations */}
      <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />

      {/* Transient Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 flex max-w-sm items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium shadow-lg ${
            toast.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-900'
              : 'border-slate-200 bg-white text-slate-900'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="h-4.5 w-4.5 shrink-0 text-red-600" />
          ) : (
            <CheckCircle2 className="h-4.5 w-4.5 shrink-0 text-emerald-600" />
          )}
          <span className="leading-snug">{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="ml-1 rounded p-0.5 text-slate-400 hover:text-slate-700"
            aria-label="Dismiss notification"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
