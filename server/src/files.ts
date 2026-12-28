import { createHmac, timingSafeEqual } from 'node:crypto';
import { resolve, sep, extname } from 'node:path';
import { realpathSync } from 'node:fs';

export interface FileTokenPayload {
  uid: string;
  run: string;
  item: string;
  exp: number;
}

function sign(encoded: string, secret: string): string {
  return createHmac('sha256', secret).update(encoded).digest('base64url');
}

export function signFileToken(payload: Omit<FileTokenPayload, 'exp'>, secret: string, ttlSeconds: number): string {
  const full: FileTokenPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = sign(encoded, secret);
  return `${encoded}.${sig}`;
}

export function verifyFileToken(token: string, secret: string): FileTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expected = sign(encoded, secret);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Partial<FileTokenPayload>;
    if (!data.uid || !data.run || !data.item || typeof data.exp !== 'number') return null;
    if (data.exp <= Math.floor(Date.now() / 1000)) return null;
    return {
      uid: data.uid,
      run: data.run,
      item: data.item,
      exp: data.exp,
    };
  } catch {
    return null;
  }
}

/**
 * SEC5: Safely map item_name (e.g. "files/WSE101/handbook.pdf") to a file inside storageRoot.
 * Rejects absolute paths, null bytes, path traversal (".."), and symlink escapes.
 */
export function resolveSafeStoragePath(storageRoot: string, itemName: string): string | null {
  if (!itemName || itemName.includes('\0')) return null;
  let relative = itemName.replace(/^\/+/, '');
  if (relative.startsWith('files/')) {
    relative = relative.slice('files/'.length);
  }
  if (!relative || relative.includes('..') || relative.includes('\\') || relative.startsWith('/')) {
    return null;
  }
  const rootResolved = realpathSync(storageRoot);
  const candidate = resolve(rootResolved, relative);
  if (!candidate.startsWith(rootResolved + sep)) {
    return null;
  }
  try {
    const realCandidate = realpathSync(candidate);
    if (!realCandidate.startsWith(rootResolved + sep)) {
      return null;
    }
    return realCandidate;
  } catch {
    return null;
  }
}

export function getMimeType(filePath: string): string {
  switch (extname(filePath).toLowerCase()) {
    case '.pdf':
      return 'application/pdf';
    case '.mp4':
      return 'video/mp4';
    case '.webm':
      return 'video/webm';
    default:
      return 'application/octet-stream';
  }
}

export interface ByteRange {
  start: number;
  end: number;
}

export function parseHttpRange(header: string | undefined, fileSize: number): ByteRange | null | 'invalid' {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return 'invalid';
  const startStr = match[1];
  const endStr = match[2];
  if (startStr === '' && endStr === '') return 'invalid';

  if (startStr === '') {
    const suffix = Number(endStr);
    if (!Number.isInteger(suffix) || suffix <= 0) return 'invalid';
    return { start: Math.max(0, fileSize - suffix), end: fileSize - 1 };
  }

  const start = Number(startStr);
  const end = endStr === '' ? fileSize - 1 : Number(endStr);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start > end || start >= fileSize) {
    return 'invalid';
  }
  return { start, end: Math.min(end, fileSize - 1) };
}
