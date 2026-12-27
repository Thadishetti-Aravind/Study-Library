import type {
  DocumentKind,
  FolderKind,
  SortOption,
  StudyDocument,
  StudyFolder,
} from '../types';

export const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';
export const ROOT_FOLDER_NAME = 'Study Library';

const EXT_KIND_MAP: Record<string, DocumentKind> = {
  pdf: 'pdf',
  ppt: 'ppt',
  pptx: 'ppt',
  pps: 'ppt',
  ppsx: 'ppt',
  odp: 'ppt',
  doc: 'doc',
  docx: 'doc',
  odt: 'doc',
  rtf: 'doc',
  xls: 'sheet',
  xlsx: 'sheet',
  ods: 'sheet',
  csv: 'sheet',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  bmp: 'image',
  svg: 'image',
  txt: 'text',
  md: 'text',
  markdown: 'text',
  json: 'text',
  log: 'text',
  xml: 'text',
  html: 'text',
  htm: 'text',
  c: 'text',
  cpp: 'text',
  java: 'text',
  py: 'text',
  js: 'text',
  ts: 'text',
  sql: 'text',
};

export function classifyDocumentKind(mimeType: string, fileName: string): DocumentKind {
  const mime = (mimeType || '').toLowerCase();
  if (mime === 'application/pdf') return 'pdf';
  if (
    mime === 'application/vnd.google-apps.presentation' ||
    mime.includes('presentation') ||
    mime.includes('powerpoint')
  ) {
    return 'ppt';
  }
  if (
    mime === 'application/vnd.google-apps.document' ||
    mime.includes('wordprocessingml') ||
    mime === 'application/msword' ||
    mime === 'application/vnd.oasis.opendocument.text' ||
    mime === 'application/rtf'
  ) {
    return 'doc';
  }
  if (
    mime === 'application/vnd.google-apps.spreadsheet' ||
    mime.includes('spreadsheet') ||
    mime.includes('excel') ||
    mime === 'text/csv'
  ) {
    return 'sheet';
  }
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('text/') || mime === 'application/json' || mime === 'application/xml') {
    return 'text';
  }

  const dotIdx = fileName.lastIndexOf('.');
  if (dotIdx !== -1 && dotIdx < fileName.length - 1) {
    const ext = fileName.slice(dotIdx + 1).toLowerCase();
    if (EXT_KIND_MAP[ext]) return EXT_KIND_MAP[ext];
  }

  return 'other';
}

export function getDocumentKindLabel(kind: DocumentKind): string {
  switch (kind) {
    case 'pdf':
      return 'PDF';
    case 'ppt':
      return 'Slides';
    case 'doc':
      return 'Word';
    case 'sheet':
      return 'Sheet';
    case 'image':
      return 'Image';
    case 'text':
      return 'Text';
    default:
      return 'File';
  }
}

export function getFolderKindLabel(kind: FolderKind): string {
  switch (kind) {
    case 'semester':
      return 'Semester';
    case 'subject':
      return 'Subject';
    case 'unit':
      return 'Unit';
    default:
      return 'Folder';
  }
}

export function inferChildFolderKind(parentKind: FolderKind | 'root'): FolderKind {
  switch (parentKind) {
    case 'root':
      return 'semester';
    case 'semester':
      return 'subject';
    case 'subject':
      return 'unit';
    default:
      return 'folder';
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unitIdx = 0;
  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx += 1;
  }
  const precision = unitIdx === 0 ? 0 : value >= 100 ? 0 : 1;
  return `${value.toFixed(precision)} ${units[unitIdx]}`;
}

export function formatShortDate(isoDate?: string): string {
  if (!isoDate) return '—';
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function escapeDriveQueryString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export interface CompactAppProps {
  slFav?: string;
  slLastOpen?: string;
  slFolderKind?: string;
  slManaged?: string;
  slSrc?: string;
}

export function serializeDocAppProps(input: {
  favourite?: boolean;
  lastOpenedAt?: string;
  sourceUrl?: string;
}): Record<string, string> {
  const props: Record<string, string> = { slManaged: '1' };
  if (typeof input.favourite === 'boolean') {
    props.slFav = input.favourite ? '1' : '0';
  }
  if (input.lastOpenedAt) {
    props.slLastOpen = input.lastOpenedAt.slice(0, 32);
  }
  if (input.sourceUrl) {
    // Keep well within Google Drive's 124-byte key+value appProperties limit
    const maxLen = 100;
    props.slSrc = input.sourceUrl.slice(0, maxLen);
  }
  return props;
}

export function serializeFolderAppProps(folderKind: FolderKind): Record<string, string> {
  return {
    slManaged: '1',
    slFolderKind: folderKind,
  };
}

export function parseFolderKind(appProps?: Record<string, string>, depth = 0): FolderKind {
  const raw = appProps?.slFolderKind;
  if (raw === 'semester' || raw === 'subject' || raw === 'unit' || raw === 'folder') {
    return raw;
  }
  if (depth === 1) return 'semester';
  if (depth === 2) return 'subject';
  if (depth === 3) return 'unit';
  return 'folder';
}

export function sanitizeFolderName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').slice(0, 120);
}

export function sanitizeFileName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, ' ');
  return cleaned.slice(0, 180) || 'untitled-document';
}

export interface RawDriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  parents?: string[];
  createdTime?: string;
  modifiedTime?: string;
  webViewLink?: string;
  webContentLink?: string;
  description?: string;
  appProperties?: Record<string, string>;
  trashed?: boolean;
}

/**
 * Resolves a flat list of Drive folders and files inside the Study Library root
 * into typed StudyFolder[] and StudyDocument[] with full semester/subject/unit paths.
 */
export function buildLibraryHierarchy(
  rootFolderId: string,
  rawItems: RawDriveFile[]
): { folders: StudyFolder[]; documents: StudyDocument[] } {
  const activeItems = rawItems.filter((item) => !item.trashed && item.id !== rootFolderId);

  const rawFolders = new Map<string, RawDriveFile>();
  const rawDocs: RawDriveFile[] = [];

  for (const item of activeItems) {
    if (item.mimeType === DRIVE_FOLDER_MIME) {
      rawFolders.set(item.id, item);
    } else {
      rawDocs.push(item);
    }
  }

  // Build parent chain from any folder id up to (but not including) rootFolderId
  const getChain = (folderId: string): RawDriveFile[] => {
    const chain: RawDriveFile[] = [];
    const visited = new Set<string>();
    let currentId: string | undefined = folderId;

    while (currentId && currentId !== rootFolderId && !visited.has(currentId)) {
      visited.add(currentId);
      const node = rawFolders.get(currentId);
      if (!node) break;
      chain.unshift(node);
      currentId = node.parents?.[0];
    }
    return chain;
  };

  const folders: StudyFolder[] = [];
  for (const raw of rawFolders.values()) {
    const chain = getChain(raw.id);
    const parentId = raw.parents?.[0] ?? rootFolderId;
    folders.push({
      id: raw.id,
      name: raw.name,
      parentId,
      folderKind: parseFolderKind(raw.appProperties, chain.length),
      createdTime: raw.createdTime,
      modifiedTime: raw.modifiedTime,
      webViewLink: raw.webViewLink,
    });
  }

  // Sort folders naturally (e.g., Semester 1, Semester 2, Semester 10)
  const naturalCompare = (a: string, b: string) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  folders.sort((a, b) => naturalCompare(a.name, b.name));

  const documents: StudyDocument[] = rawDocs.map((raw) => {
    const parentId = raw.parents?.[0] ?? rootFolderId;
    const chain = parentId === rootFolderId ? [] : getChain(parentId);
    const folderPath = chain.map((f) => f.name);
    const folderIdPath = chain.map((f) => f.id);

    const semesterNode = chain.find((f, idx) => parseFolderKind(f.appProperties, idx + 1) === 'semester');
    const subjectNode = chain.find((f, idx) => parseFolderKind(f.appProperties, idx + 1) === 'subject');
    const unitNode = chain.find((f, idx) => parseFolderKind(f.appProperties, idx + 1) === 'unit');

    return {
      id: raw.id,
      name: raw.name,
      mimeType: raw.mimeType,
      kind: classifyDocumentKind(raw.mimeType, raw.name),
      sizeBytes: Number(raw.size ?? 0) || 0,
      parentId,
      createdTime: raw.createdTime || raw.modifiedTime || new Date().toISOString(),
      modifiedTime: raw.modifiedTime || raw.createdTime || new Date().toISOString(),
      webViewLink: raw.webViewLink,
      webContentLink: raw.webContentLink,
      favourite: raw.appProperties?.slFav === '1',
      lastOpenedAt: raw.appProperties?.slLastOpen || undefined,
      notes: raw.description || '',
      sourceUrl: raw.appProperties?.slSrc || undefined,
      semesterId: semesterNode?.id,
      semesterName: semesterNode?.name,
      subjectId: subjectNode?.id,
      subjectName: subjectNode?.name,
      unitId: unitNode?.id,
      unitName: unitNode?.name,
      folderPath,
      folderIdPath,
    };
  });

  documents.sort((a, b) => new Date(b.createdTime).getTime() - new Date(a.createdTime).getTime());

  return { folders, documents };
}

export function getDescendantFolderIds(rootId: string, folders: StudyFolder[]): Set<string> {
  const result = new Set<string>([rootId]);
  let added = true;
  while (added) {
    added = false;
    for (const folder of folders) {
      if (result.has(folder.parentId) && !result.has(folder.id)) {
        result.add(folder.id);
        added = true;
      }
    }
  }
  return result;
}

export function buildFolderBreadcrumb(
  folderId: string,
  rootFolderId: string,
  folders: StudyFolder[]
): StudyFolder[] {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const trail: StudyFolder[] = [];
  const visited = new Set<string>();
  let current: string | undefined = folderId;

  while (current && current !== rootFolderId && !visited.has(current)) {
    visited.add(current);
    const folder = byId.get(current);
    if (!folder) break;
    trail.unshift(folder);
    current = folder.parentId;
  }
  return trail;
}

export function formatFolderOptionLabel(
  folder: StudyFolder,
  rootFolderId: string,
  folders: StudyFolder[]
): string {
  const trail = buildFolderBreadcrumb(folder.id, rootFolderId, folders);
  return trail.map((f) => f.name).join(' / ');
}

export interface DocumentFilterOptions {
  query?: string;
  kind?: DocumentKind | 'all';
  semesterId?: string;
  subjectId?: string;
  unitId?: string;
  folderId?: string;
  favouritesOnly?: boolean;
  sortBy?: SortOption;
}

export function filterAndSortDocuments(
  documents: StudyDocument[],
  options: DocumentFilterOptions
): StudyDocument[] {
  const q = (options.query || '').trim().toLowerCase();

  let list = documents.filter((doc) => {
    if (options.favouritesOnly && !doc.favourite) return false;
    if (options.kind && options.kind !== 'all' && doc.kind !== options.kind) return false;
    if (options.semesterId && doc.semesterId !== options.semesterId) return false;
    if (options.subjectId && doc.subjectId !== options.subjectId) return false;
    if (options.unitId && doc.unitId !== options.unitId) return false;
    if (options.folderId && !doc.folderIdPath.includes(options.folderId) && doc.parentId !== options.folderId) {
      return false;
    }

    if (q) {
      const haystack = [
        doc.name,
        doc.semesterName,
        doc.subjectName,
        doc.unitName,
        doc.notes,
        getDocumentKindLabel(doc.kind),
        ...doc.folderPath,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    }

    return true;
  });

  const sortBy = options.sortBy || 'newest';
  list = [...list].sort((a, b) => {
    switch (sortBy) {
      case 'oldest':
        return new Date(a.createdTime).getTime() - new Date(b.createdTime).getTime();
      case 'name':
        return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
      case 'size':
        return b.sizeBytes - a.sizeBytes;
      case 'recentOpened': {
        const at = a.lastOpenedAt ? new Date(a.lastOpenedAt).getTime() : 0;
        const bt = b.lastOpenedAt ? new Date(b.lastOpenedAt).getTime() : 0;
        if (bt !== at) return bt - at;
        return new Date(b.createdTime).getTime() - new Date(a.createdTime).getTime();
      }
      case 'newest':
      default:
        return new Date(b.createdTime).getTime() - new Date(a.createdTime).getTime();
    }
  });

  return list;
}

export function paginateItems<T>(items: T[], page: number, pageSize: number): {
  items: T[];
  page: number;
  totalPages: number;
  totalItems: number;
} {
  const safePageSize = Math.max(1, pageSize);
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize));
  const clampedPage = Math.min(Math.max(1, page), totalPages);
  const start = (clampedPage - 1) * safePageSize;
  return {
    items: items.slice(start, start + safePageSize),
    page: clampedPage,
    totalPages,
    totalItems,
  };
}

export interface UrlValidationResult {
  ok: boolean;
  reason?: string;
  normalizedUrl?: string;
  suggestedName?: string;
}

const PRIVATE_IPV4_REGEX =
  /^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.)/;

export function validateImportUrl(rawUrl: string): UrlValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, reason: 'Please enter a direct document URL.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: 'Enter a valid web address starting with https:// or http://.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, reason: 'Only http:// and https:// document links are supported.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.local') ||
    host === 'metadata.google.internal' ||
    PRIVATE_IPV4_REGEX.test(host)
  ) {
    return {
      ok: false,
      reason: 'Private or local network links cannot be imported directly. Please download the file and upload it manually.',
    };
  }

  const segments = parsed.pathname.split('/').filter(Boolean);
  const lastSegment = segments.length > 0 ? decodeURIComponent(segments[segments.length - 1]) : '';
  const hasExtension = /\.[a-z0-9]{2,6}$/i.test(lastSegment);
  const suggestedName = hasExtension ? sanitizeFileName(lastSegment) : undefined;

  return {
    ok: true,
    normalizedUrl: parsed.toString(),
    suggestedName,
  };
}

export function getEmbedPreviewUrl(fileId: string): string {
  return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`;
}

export function getDriveOpenUrl(fileId: string, webViewLink?: string): string {
  if (webViewLink && /^https:\/\//i.test(webViewLink)) {
    return webViewLink;
  }
  return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view`;
}
