import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DRIVE_FOLDER_MIME,
  buildFolderBreadcrumb,
  buildLibraryHierarchy,
  classifyDocumentKind,
  escapeDriveQueryString,
  filterAndSortDocuments,
  formatBytes,
  getDescendantFolderIds,
  inferChildFolderKind,
  paginateItems,
  sanitizeFileName,
  serializeDocAppProps,
  validateImportUrl,
  type RawDriveFile,
} from './libraryModel';

test('classifyDocumentKind handles MIME types and filename extensions', () => {
  assert.equal(classifyDocumentKind('application/pdf', 'notes.bin'), 'pdf');
  assert.equal(
    classifyDocumentKind(
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'slides.pptx'
    ),
    'ppt'
  );
  assert.equal(classifyDocumentKind('application/octet-stream', 'chapter2.docx'), 'doc');
  assert.equal(classifyDocumentKind('application/octet-stream', 'marks.xlsx'), 'sheet');
  assert.equal(classifyDocumentKind('image/png', 'diagram.png'), 'image');
  assert.equal(classifyDocumentKind('text/plain', 'readme.txt'), 'text');
  assert.equal(classifyDocumentKind('application/octet-stream', 'archive.xyz'), 'other');
});

test('formatBytes formats human-readable file sizes', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(5 * 1024 * 1024), '5.0 MB');
  assert.equal(formatBytes(2.4 * 1024 * 1024 * 1024), '2.4 GB');
});

test('escapeDriveQueryString escapes backslashes and single quotes', () => {
  assert.equal(escapeDriveQueryString("Data's \\ Lab"), "Data\\'s \\\\ Lab");
});

test('serializeDocAppProps keeps values compact within Drive limits', () => {
  const longUrl = 'https://moodle.university.edu/files/' + 'a'.repeat(200);
  const props = serializeDocAppProps({
    favourite: true,
    lastOpenedAt: '2026-12-27T01:00:00.000Z',
    sourceUrl: longUrl,
  });
  assert.equal(props.slManaged, '1');
  assert.equal(props.slFav, '1');
  for (const [key, value] of Object.entries(props)) {
    assert.ok(key.length + value.length <= 124, `${key}=${value} exceeds 124 chars`);
  }
});

test('buildLibraryHierarchy resolves Semester → Subject → Unit → Document paths and excludes trashed items', () => {
  const rootId = 'root-1';
  const raw: RawDriveFile[] = [
    {
      id: 'sem-3',
      name: 'Semester 3',
      mimeType: DRIVE_FOLDER_MIME,
      parents: [rootId],
      appProperties: { slFolderKind: 'semester' },
    },
    {
      id: 'sub-ds',
      name: 'Data Structures',
      mimeType: DRIVE_FOLDER_MIME,
      parents: ['sem-3'],
      appProperties: { slFolderKind: 'subject' },
    },
    {
      id: 'unit-1',
      name: 'Unit 1',
      mimeType: DRIVE_FOLDER_MIME,
      parents: ['sub-ds'],
      appProperties: { slFolderKind: 'unit' },
    },
    {
      id: 'custom-lab',
      name: 'Lab Solutions',
      mimeType: DRIVE_FOLDER_MIME,
      parents: ['unit-1'],
      appProperties: { slFolderKind: 'folder' },
    },
    {
      id: 'doc-1',
      name: 'Trees.pdf',
      mimeType: 'application/pdf',
      size: '204800',
      parents: ['custom-lab'],
      createdTime: '2026-12-20T10:00:00Z',
      description: 'Binary trees & AVL rotations',
      appProperties: { slFav: '1', slLastOpen: '2026-12-26T08:00:00Z' },
    },
    {
      id: 'doc-trashed',
      name: 'Old.pdf',
      mimeType: 'application/pdf',
      parents: ['unit-1'],
      trashed: true,
    },
  ];

  const { folders, documents } = buildLibraryHierarchy(rootId, raw);
  assert.equal(folders.length, 4);
  assert.equal(documents.length, 1);

  const doc = documents[0];
  assert.equal(doc.semesterName, 'Semester 3');
  assert.equal(doc.subjectName, 'Data Structures');
  assert.equal(doc.unitName, 'Unit 1');
  assert.deepEqual(doc.folderPath, ['Semester 3', 'Data Structures', 'Unit 1', 'Lab Solutions']);
  assert.equal(doc.favourite, true);
  assert.equal(doc.notes, 'Binary trees & AVL rotations');

  const descendants = getDescendantFolderIds('sub-ds', folders);
  assert.ok(descendants.has('sub-ds'));
  assert.ok(descendants.has('unit-1'));
  assert.ok(descendants.has('custom-lab'));
  assert.equal(descendants.has('sem-3'), false);

  const trail = buildFolderBreadcrumb('custom-lab', rootId, folders);
  assert.deepEqual(
    trail.map((f) => f.name),
    ['Semester 3', 'Data Structures', 'Unit 1', 'Lab Solutions']
  );
});

test('filterAndSortDocuments supports query, kind, favourites, and sorting', () => {
  const { documents } = buildLibraryHierarchy('root', [
    {
      id: 'f1',
      name: 'Semester 2',
      mimeType: DRIVE_FOLDER_MIME,
      parents: ['root'],
      appProperties: { slFolderKind: 'semester' },
    },
    {
      id: 's1',
      name: 'Operating Systems',
      mimeType: DRIVE_FOLDER_MIME,
      parents: ['f1'],
      appProperties: { slFolderKind: 'subject' },
    },
    {
      id: 'd1',
      name: 'Scheduling.pdf',
      mimeType: 'application/pdf',
      size: '500',
      parents: ['s1'],
      createdTime: '2026-10-01T00:00:00Z',
      appProperties: { slFav: '1' },
    },
    {
      id: 'd2',
      name: 'Deadlocks.pptx',
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      size: '2500',
      parents: ['s1'],
      createdTime: '2026-11-01T00:00:00Z',
      appProperties: { slFav: '0' },
    },
  ]);

  assert.equal(filterAndSortDocuments(documents, { query: 'operating' }).length, 2);
  assert.equal(filterAndSortDocuments(documents, { query: 'deadlock' }).length, 1);
  assert.equal(filterAndSortDocuments(documents, { kind: 'pdf' }).length, 1);
  assert.equal(filterAndSortDocuments(documents, { favouritesOnly: true }).length, 1);
  assert.equal(filterAndSortDocuments(documents, { sortBy: 'size' })[0].id, 'd2');
  assert.equal(filterAndSortDocuments(documents, { sortBy: 'name' })[0].id, 'd2');
});

test('paginateItems clamps pages safely', () => {
  const items = [1, 2, 3, 4, 5];
  const p2 = paginateItems(items, 2, 2);
  assert.deepEqual(p2.items, [3, 4]);
  assert.equal(p2.totalPages, 3);
  const clamped = paginateItems(items, 99, 2);
  assert.deepEqual(clamped.items, [5]);
  assert.equal(clamped.page, 3);
});

test('validateImportUrl accepts public http/https URLs and blocks private/non-http schemes', () => {
  const ok = validateImportUrl('https://ocw.mit.edu/courses/intro/lecture-1.pdf');
  assert.equal(ok.ok, true);
  assert.equal(ok.suggestedName, 'lecture-1.pdf');

  assert.equal(validateImportUrl('javascript:alert(1)').ok, false);
  assert.equal(validateImportUrl('http://localhost:8080/secret.pdf').ok, false);
  assert.equal(validateImportUrl('http://127.0.0.1/file.pdf').ok, false);
  assert.equal(validateImportUrl('http://192.168.1.5/file.pdf').ok, false);
  assert.equal(validateImportUrl('http://169.254.169.254/latest/meta-data').ok, false);
});

test('inferChildFolderKind and sanitizeFileName behave predictably', () => {
  assert.equal(inferChildFolderKind('root'), 'semester');
  assert.equal(inferChildFolderKind('semester'), 'subject');
  assert.equal(inferChildFolderKind('subject'), 'unit');
  assert.equal(inferChildFolderKind('unit'), 'folder');
  assert.equal(sanitizeFileName('Unit 1: Intro/Overview?.pdf'), 'Unit 1_ Intro_Overview_.pdf');
});
