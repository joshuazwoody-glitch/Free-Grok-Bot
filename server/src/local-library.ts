import { lstat, mkdir, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import type { LibraryFile } from './types.js';

export function safeLibraryRelativePath(value: string | undefined): string | null {
  const rel = (value ?? '').replace(/^\/+|\/+$/g, '');
  if (!rel) return '';
  if (rel.includes('\\') || rel.includes(':') || /[\0\n\r]/.test(rel)) return null;
  const parts = rel.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..')) return null;
  return rel;
}

function resolveInside(root: string, relative: string): string {
  const base = path.resolve(root);
  const full = path.resolve(base, relative);
  if (full !== base && !full.startsWith(base + path.sep)) throw new Error('Path is outside the Bot Library.');
  return full;
}

/** Reject symlinks at every path segment so a Bot cannot expose host files through a Library link. */
async function assertNoSymlink(root: string, relative: string, allowMissingLeaf = false): Promise<string> {
  const base = path.resolve(root);
  const rootInfo = await lstat(base);
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) throw new Error('The Bot Library root must be a real directory.');
  const full = resolveInside(base, relative);
  const parts = relative ? relative.split('/') : [];
  let current = base;
  for (let i = 0; i < parts.length; i++) {
    current = path.join(current, parts[i]);
    let info;
    try { info = await lstat(current); }
    catch (error: any) {
      if (allowMissingLeaf && i === parts.length - 1 && error?.code === 'ENOENT') return full;
      throw error;
    }
    if (info.isSymbolicLink()) throw new Error('Symbolic links are not allowed in the Bot Library.');
    if (i < parts.length - 1 && !info.isDirectory()) throw new Error('A Library path component is not a directory.');
  }
  return full;
}

export async function listLocalLibraryFiles(root: string, relative = ''): Promise<LibraryFile[]> {
  const rel = safeLibraryRelativePath(relative);
  if (rel === null) throw new Error('Invalid Library path.');
  await mkdir(root, { recursive: true });
  const target = await assertNoSymlink(root, rel, true);
  await mkdir(path.dirname(target), { recursive: true });
  let entries;
  try { entries = await readdir(target, { withFileTypes: true }); }
  catch (error: any) {
    if (error?.code === 'ENOENT') return [];
    throw error;
  }
  const files: LibraryFile[] = [];
  for (const entry of entries) {
    if (entry.name === '.' || entry.name === '..') continue;
    const child = path.join(target, entry.name);
    const info = await lstat(child);
    if (info.isSymbolicLink() || (!info.isDirectory() && !info.isFile())) continue;
    files.push({
      name: entry.name,
      size: info.isFile() ? info.size : 0,
      modifiedAt: info.mtimeMs,
      isDir: info.isDirectory(),
    });
  }
  return files.sort((a, b) => Number(b.isDir) - Number(a.isDir) || b.modifiedAt - a.modifiedAt || a.name.localeCompare(b.name));
}

export async function readLocalLibraryFile(root: string, relative: string, maxBytes = 50 * 1024 * 1024): Promise<Buffer> {
  const rel = safeLibraryRelativePath(relative);
  if (!rel) throw new Error('Invalid Library file path.');
  const full = await assertNoSymlink(root, rel);
  const info = await lstat(full);
  if (info.isSymbolicLink() || !info.isFile()) throw new Error('Only regular files can be downloaded.');
  if (info.size > maxBytes) throw new Error(`This file is too large to download through the app (limit ${Math.floor(maxBytes / 1024 / 1024)} MB).`);
  return readFile(full);
}
