import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { listLocalLibraryFiles, readLocalLibraryFile, safeLibraryRelativePath } from './local-library.js';

test('validates local Library paths and rejects traversal and Windows separators', () => {
  assert.equal(safeLibraryRelativePath(''), '');
  assert.equal(safeLibraryRelativePath('/reports/2026/'), 'reports/2026');
  assert.equal(safeLibraryRelativePath('../secret'), null);
  assert.equal(safeLibraryRelativePath('reports/../../secret'), null);
  assert.equal(safeLibraryRelativePath('reports\\secret.txt'), null);
  assert.equal(safeLibraryRelativePath('C:secret.txt'), null);
  assert.equal(safeLibraryRelativePath('reports\u0000secret'), null);
});

test('lists regular files and directories in one isolated Library root', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'fgb-library-list-'));
  await fs.mkdir(path.join(root, 'reports'));
  await fs.writeFile(path.join(root, 'brief.md'), 'hello');
  const files = await listLocalLibraryFiles(root);
  assert.equal(files.length, 2);
  assert.equal(files[0].name, 'reports');
  assert.equal(files[0].isDir, true);
  assert.equal(files[1].name, 'brief.md');
  assert.equal(files[1].size, 5);
  await fs.rm(root, { recursive: true, force: true });
});

test('does not list or follow symlinks in the Library', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'fgb-library-link-'));
  const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'fgb-library-outside-'));
  await fs.writeFile(path.join(outside, 'secret.txt'), 'secret');
  await fs.symlink(outside, path.join(root, 'linked-folder'), 'dir');
  await assert.rejects(listLocalLibraryFiles(root, 'linked-folder'), /Symbolic links/);
  assert.deepEqual(await listLocalLibraryFiles(root), []);
  await fs.rm(root, { recursive: true, force: true });
  await fs.rm(outside, { recursive: true, force: true });
});

test('downloads only regular files and enforces a size limit', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'fgb-library-read-'));
  await fs.writeFile(path.join(root, 'notes.txt'), 'local content');
  assert.equal((await readLocalLibraryFile(root, 'notes.txt')).toString('utf8'), 'local content');
  await assert.rejects(readLocalLibraryFile(root, 'notes.txt', 3), /too large/);
  await fs.mkdir(path.join(root, 'folder'));
  await assert.rejects(readLocalLibraryFile(root, 'folder'), /regular files/);
  await fs.rm(root, { recursive: true, force: true });
});
