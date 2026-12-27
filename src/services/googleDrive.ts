import type {
  FolderKind,
  LibrarySnapshot,
  StorageQuotaInfo,
  StudyFolder,
} from '../types';
import {
  DRIVE_FOLDER_MIME,
  ROOT_FOLDER_NAME,
  buildLibraryHierarchy,
  escapeDriveQueryString,
  sanitizeFileName,
  sanitizeFolderName,
  serializeDocAppProps,
  serializeFolderAppProps,
  type RawDriveFile,
} from '../utils/libraryModel';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const FILE_FIELDS =
  'id,name,mimeType,size,parents,createdTime,modifiedTime,webViewLink,webContentLink,description,appProperties,trashed';

export class DriveApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 500, code = 'DRIVE_ERROR') {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
    this.code = code;
  }
}

async function parseDriveError(res: Response): Promise<DriveApiError> {
  let detail = '';
  let reason = '';
  try {
    const json = await res.json();
    detail = json?.error?.message || '';
    reason = json?.error?.errors?.[0]?.reason || '';
  } catch {
    detail = res.statusText || '';
  }

  if (res.status === 401) {
    return new DriveApiError(
      'Your Google Drive session has expired. Please reconnect your Google account to continue.',
      401,
      'AUTH_EXPIRED'
    );
  }
  if (reason === 'storageQuotaExceeded' || detail.toLowerCase().includes('quota')) {
    return new DriveApiError(
      'Your Google Drive storage is full. Free up space in Google Drive and try again.',
      res.status,
      'STORAGE_FULL'
    );
  }
  if (res.status === 404) {
    return new DriveApiError(
      'This file or folder could not be found in Google Drive. It may have been deleted or moved.',
      404,
      'NOT_FOUND'
    );
  }
  if (res.status === 403) {
    return new DriveApiError(
      detail || 'Permission denied by Google Drive. Reconnect your account and verify Study Library has access.',
      403,
      reason || 'FORBIDDEN'
    );
  }
  return new DriveApiError(
    detail || `Google Drive request failed (HTTP ${res.status}).`,
    res.status,
    reason || 'DRIVE_ERROR'
  );
}

async function driveFetch(
  token: string,
  url: string,
  init: RequestInit = {}
): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.headers || {}),
      },
    });
  } catch {
    throw new DriveApiError(
      'Network connection interrupted while reaching Google Drive. Check your internet and retry.',
      0,
      'NETWORK_ERROR'
    );
  }
  if (!res.ok) {
    throw await parseDriveError(res);
  }
  return res;
}

export async function fetchStorageQuota(token: string): Promise<StorageQuotaInfo | null> {
  try {
    const res = await driveFetch(
      token,
      `${DRIVE_API}/about?fields=storageQuota(limit,usage,usageInDrive,usageInDriveTrash)`
    );
    const data = await res.json();
    const q = data?.storageQuota;
    if (!q) return null;
    return {
      usage: Number(q.usage ?? 0) || 0,
      limit: q.limit !== undefined && q.limit !== null ? Number(q.limit) : null,
      usageInDrive: Number(q.usageInDrive ?? 0) || 0,
      usageInDriveTrash: Number(q.usageInDriveTrash ?? 0) || 0,
    };
  } catch (err) {
    if (err instanceof DriveApiError && err.status === 401) throw err;
    return null;
  }
}

export async function ensureRootFolder(
  token: string
): Promise<{ id: string; webViewLink?: string }> {
  const escaped = escapeDriveQueryString(ROOT_FOLDER_NAME);
  const query = `name = '${escaped}' and mimeType = '${DRIVE_FOLDER_MIME}' and 'root' in parents and trashed = false`;
  const listRes = await driveFetch(
    token,
    `${DRIVE_API}/files?q=${encodeURIComponent(query)}&fields=files(id,name,webViewLink,appProperties)&pageSize=10`
  );
  const listJson = await listRes.json();
  const existing = (listJson.files as RawDriveFile[] | undefined)?.find(
    (f) => f.appProperties?.slFolderKind === 'root' || f.name === ROOT_FOLDER_NAME
  );

  if (existing) {
    return { id: existing.id, webViewLink: existing.webViewLink };
  }

  const createRes = await driveFetch(token, `${DRIVE_API}/files?fields=id,webViewLink`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: ROOT_FOLDER_NAME,
      mimeType: DRIVE_FOLDER_MIME,
      parents: ['root'],
      description: 'Dedicated cloud folder managed by Study Library for academic documents.',
      appProperties: {
        slManaged: '1',
        slFolderKind: 'root',
      },
    }),
  });
  const created = await createRes.json();
  return { id: created.id, webViewLink: created.webViewLink };
}

/**
 * Loads all folders and document metadata inside the dedicated Study Library folder.
 * Uses batched breadth-first traversal so unrelated Drive files are never scanned
 * and document contents are never downloaded on dashboard load.
 */
export async function fetchLibrarySnapshot(token: string): Promise<LibrarySnapshot> {
  const [root, storageQuota] = await Promise.all([
    ensureRootFolder(token),
    fetchStorageQuota(token),
  ]);

  const collected = new Map<string, RawDriveFile>();
  const visitedFolderIds = new Set<string>([root.id]);
  let frontier: string[] = [root.id];

  while (frontier.length > 0) {
    const batch = frontier.slice(0, 15);
    frontier = frontier.slice(15);

    const parentClause = batch
      .map((id) => `'${escapeDriveQueryString(id)}' in parents`)
      .join(' or ');
    const query = `(${parentClause}) and trashed = false`;

    let pageToken: string | undefined;
    do {
      const params = new URLSearchParams({
        q: query,
        fields: `nextPageToken,files(${FILE_FIELDS})`,
        pageSize: '100',
        orderBy: 'folder,name_natural',
      });
      if (pageToken) params.set('pageToken', pageToken);

      const res = await driveFetch(token, `${DRIVE_API}/files?${params.toString()}`);
      const json = await res.json();
      const files = (json.files as RawDriveFile[] | undefined) ?? [];

      for (const file of files) {
        if (!collected.has(file.id)) {
          collected.set(file.id, file);
        }
        if (file.mimeType === DRIVE_FOLDER_MIME && !visitedFolderIds.has(file.id)) {
          visitedFolderIds.add(file.id);
          frontier.push(file.id);
        }
      }

      pageToken = json.nextPageToken;
    } while (pageToken);
  }

  const { folders, documents } = buildLibraryHierarchy(root.id, Array.from(collected.values()));

  return {
    rootFolderId: root.id,
    rootFolderLink: root.webViewLink,
    folders,
    documents,
    storageQuota,
    loadedAt: new Date().toISOString(),
  };
}

export async function createDriveFolder(
  token: string,
  params: { name: string; parentId: string; folderKind: FolderKind }
): Promise<StudyFolder> {
  const safeName = sanitizeFolderName(params.name);
  if (!safeName) {
    throw new DriveApiError('Folder name cannot be empty.', 400, 'INVALID_NAME');
  }

  const res = await driveFetch(token, `${DRIVE_API}/files?fields=${FILE_FIELDS}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: safeName,
      mimeType: DRIVE_FOLDER_MIME,
      parents: [params.parentId],
      appProperties: serializeFolderAppProps(params.folderKind),
    }),
  });
  const created = (await res.json()) as RawDriveFile;
  return {
    id: created.id,
    name: created.name,
    parentId: params.parentId,
    folderKind: params.folderKind,
    createdTime: created.createdTime,
    modifiedTime: created.modifiedTime,
    webViewLink: created.webViewLink,
  };
}

export async function renameDriveItem(
  token: string,
  fileId: string,
  newName: string,
  isFolder = false
): Promise<void> {
  const cleaned = isFolder ? sanitizeFolderName(newName) : sanitizeFileName(newName);
  if (!cleaned) {
    throw new DriveApiError('Name cannot be empty.', 400, 'INVALID_NAME');
  }
  await driveFetch(token, `${DRIVE_API}/files/${encodeURIComponent(fileId)}?fields=id,name`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: cleaned }),
  });
}

export async function moveDriveItem(
  token: string,
  fileId: string,
  fromParentId: string,
  toParentId: string
): Promise<void> {
  if (fromParentId === toParentId) return;
  const params = new URLSearchParams({
    addParents: toParentId,
    removeParents: fromParentId,
    fields: 'id,parents',
  });
  await driveFetch(token, `${DRIVE_API}/files/${encodeURIComponent(fileId)}?${params.toString()}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
}

export async function updateDocumentMetadata(
  token: string,
  fileId: string,
  updates: {
    name?: string;
    notes?: string;
    favourite?: boolean;
    lastOpenedAt?: string;
    sourceUrl?: string;
  }
): Promise<void> {
  const body: Record<string, unknown> = {};
  if (typeof updates.name === 'string') {
    body.name = sanitizeFileName(updates.name);
  }
  if (typeof updates.notes === 'string') {
    body.description = updates.notes.slice(0, 4000);
  }
  if (
    typeof updates.favourite === 'boolean' ||
    typeof updates.lastOpenedAt === 'string' ||
    typeof updates.sourceUrl === 'string'
  ) {
    body.appProperties = serializeDocAppProps({
      favourite: updates.favourite,
      lastOpenedAt: updates.lastOpenedAt,
      sourceUrl: updates.sourceUrl,
    });
  }

  await driveFetch(token, `${DRIVE_API}/files/${encodeURIComponent(fileId)}?fields=${FILE_FIELDS}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/**
 * Moves a file or folder to Google Drive Trash (reversible, safe default).
 */
export async function trashDriveItem(token: string, fileId: string): Promise<void> {
  await driveFetch(token, `${DRIVE_API}/files/${encodeURIComponent(fileId)}?fields=id,trashed`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ trashed: true }),
  });
}

export async function downloadDriveFileBlob(
  token: string,
  fileId: string,
  mimeType: string,
  signal?: AbortSignal
): Promise<Blob> {
  // Handle Google Workspace native files by exporting to PDF/PPTX/DOCX/XLSX for preview/download
  let url = `${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`;
  if (mimeType === 'application/vnd.google-apps.document') {
    url = `${DRIVE_API}/files/${encodeURIComponent(fileId)}/export?mimeType=application/pdf`;
  } else if (mimeType === 'application/vnd.google-apps.presentation') {
    url = `${DRIVE_API}/files/${encodeURIComponent(fileId)}/export?mimeType=application/pdf`;
  } else if (mimeType === 'application/vnd.google-apps.spreadsheet') {
    url = `${DRIVE_API}/files/${encodeURIComponent(fileId)}/export?mimeType=application/pdf`;
  }

  const res = await driveFetch(token, url, { method: 'GET', signal });
  return res.blob();
}

export interface ResumableUploadHandle {
  promise: Promise<RawDriveFile>;
  cancel: () => void;
}

/**
 * Uploads a file directly from the browser to Google Drive using the Resumable Upload API.
 * Reports accurate byte-level upload progress and supports cancellation.
 */
export function startResumableUpload(
  token: string,
  file: Blob,
  options: {
    fileName: string;
    mimeType: string;
    parentId: string;
    notes?: string;
    sourceUrl?: string;
    onProgress?: (percent: number) => void;
  }
): ResumableUploadHandle {
  let xhr: XMLHttpRequest | null = null;
  let cancelled = false;

  const promise = (async (): Promise<RawDriveFile> => {
    const metadata = {
      name: sanitizeFileName(options.fileName),
      parents: [options.parentId],
      description: options.notes ? options.notes.slice(0, 4000) : '',
      appProperties: serializeDocAppProps({
        favourite: false,
        sourceUrl: options.sourceUrl,
      }),
    };

    const mimeType = options.mimeType || 'application/octet-stream';

    // Step 1: Initiate resumable upload session
    const initRes = await driveFetch(
      token,
      `${DRIVE_UPLOAD_API}/files?uploadType=resumable&fields=${FILE_FIELDS}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': mimeType,
          'X-Upload-Content-Length': String(file.size),
        },
        body: JSON.stringify(metadata),
      }
    );

    const uploadUrl = initRes.headers.get('Location');
    if (!uploadUrl) {
      throw new DriveApiError(
        'Google Drive did not return an upload session URL. Please retry.',
        502,
        'NO_UPLOAD_URL'
      );
    }

    if (cancelled) {
      throw new DriveApiError('Upload cancelled.', 499, 'CANCELLED');
    }

    // Step 2: PUT bytes directly to Google Drive with live progress
    return new Promise<RawDriveFile>((resolve, reject) => {
      xhr = new XMLHttpRequest();
      xhr.open('PUT', uploadUrl, true);
      xhr.setRequestHeader('Content-Type', mimeType);

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          const pct = Math.min(99, Math.round((event.loaded / event.total) * 100));
          options.onProgress?.(pct);
        }
      };

      xhr.onload = () => {
        if (xhr && xhr.status >= 200 && xhr.status < 300) {
          try {
            options.onProgress?.(100);
            const parsed = JSON.parse(xhr.responseText) as RawDriveFile;
            resolve(parsed);
          } catch {
            reject(
              new DriveApiError(
                'Upload completed, but the Drive response could not be read. Refresh the library to verify.',
                502,
                'INVALID_RESPONSE'
              )
            );
          }
        } else if (xhr?.status === 401) {
          reject(
            new DriveApiError(
              'Your Google Drive session expired during upload. Please reconnect and retry.',
              401,
              'AUTH_EXPIRED'
            )
          );
        } else {
          let message = `Upload failed (HTTP ${xhr?.status ?? 0}).`;
          try {
            const errJson = JSON.parse(xhr?.responseText || '{}');
            const reason = errJson?.error?.errors?.[0]?.reason;
            if (reason === 'storageQuotaExceeded') {
              message = 'Your Google Drive storage is full. Free up space and retry.';
            } else if (errJson?.error?.message) {
              message = errJson.error.message;
            }
          } catch {
            // keep default
          }
          reject(new DriveApiError(message, xhr?.status ?? 500, 'UPLOAD_FAILED'));
        }
      };

      xhr.onerror = () => {
        reject(
          new DriveApiError(
            'Upload interrupted due to a network issue. No partial file was saved as complete.',
            0,
            'NETWORK_ERROR'
          )
        );
      };

      xhr.onabort = () => {
        reject(new DriveApiError('Upload cancelled.', 499, 'CANCELLED'));
      };

      xhr.send(file);
    });
  })();

  return {
    promise,
    cancel: () => {
      cancelled = true;
      xhr?.abort();
    },
  };
}
