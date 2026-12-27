export type DocumentKind = 'pdf' | 'ppt' | 'doc' | 'sheet' | 'image' | 'text' | 'other';

export type FolderKind = 'semester' | 'subject' | 'unit' | 'folder';

export type NavView =
  | 'home'
  | 'all'
  | 'semesters'
  | 'subjects'
  | 'favourites'
  | 'recent'
  | 'settings';

export type SortOption = 'newest' | 'oldest' | 'name' | 'size' | 'recentOpened';

export interface StudyFolder {
  id: string;
  name: string;
  parentId: string;
  folderKind: FolderKind;
  createdTime?: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface StudyDocument {
  id: string;
  name: string;
  mimeType: string;
  kind: DocumentKind;
  sizeBytes: number;
  parentId: string;
  createdTime: string;
  modifiedTime: string;
  webViewLink?: string;
  webContentLink?: string;
  favourite: boolean;
  lastOpenedAt?: string;
  notes: string;
  sourceUrl?: string;
  /** Resolved hierarchy labels for fast display and search */
  semesterId?: string;
  semesterName?: string;
  subjectId?: string;
  subjectName?: string;
  unitId?: string;
  unitName?: string;
  folderPath: string[];
  folderIdPath: string[];
}

export interface StorageQuotaInfo {
  usage: number;
  limit: number | null;
  usageInDrive: number;
  usageInDriveTrash: number;
}

export interface LibrarySnapshot {
  rootFolderId: string;
  rootFolderLink?: string;
  folders: StudyFolder[];
  documents: StudyDocument[];
  storageQuota: StorageQuotaInfo | null;
  loadedAt: string;
}

export interface UploadTask {
  id: string;
  fileName: string;
  sizeBytes: number;
  mimeType: string;
  targetFolderId: string;
  targetLabel: string;
  progress: number; // 0..100
  status: 'queued' | 'uploading' | 'done' | 'error' | 'cancelled';
  error?: string;
  sourceFile?: File;
}

export interface ConfirmDialogState {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  details?: string[];
  onConfirm: () => Promise<void> | void;
}
