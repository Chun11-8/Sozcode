import { createHmac, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  name: string;
  iat: number;
  exp: number;
}

export interface AuthedRequest extends Request {
  user?: AccessTokenPayload;
}

function b64urlEncode(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function b64urlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

function signHmac(data: string, secret: string): string {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function createAccessToken(
  user: { userId: string; email: string; fullName: string },
  secret: string,
  ttlSeconds: number
): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = b64urlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64urlEncode(
    JSON.stringify({
      sub: user.userId,
      email: user.email,
      name: user.fullName,
      iat: nowSec,
      exp: nowSec + ttlSeconds,
    } satisfies AccessTokenPayload)
  );
  const body = `${header}.${payload}`;
  const sig = signHmac(body, secret);
  return `${body}.${sig}`;
}

export function verifyAccessToken(token: string, secret: string): AccessTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, sig] = parts;
  if (!header || !payload || !sig) return null;
  const expected = signHmac(`${header}.${payload}`, secret);
  if (!safeEqualString(sig, expected)) return null;
  try {
    const parsedHeader = JSON.parse(b64urlDecode(header)) as { alg?: string; typ?: string };
    if (parsedHeader.alg !== 'HS256') return null;
    const data = JSON.parse(b64urlDecode(payload)) as Partial<AccessTokenPayload>;
    if (!data.sub || !data.exp || typeof data.exp !== 'number') return null;
    if (data.exp <= Math.floor(Date.now() / 1000)) return null;
    return {
      sub: data.sub,
      email: data.email ?? '',
      name: data.name ?? '',
      iat: data.iat ?? 0,
      exp: data.exp,
    };
  } catch {
    return null;
  }
}

export function generateRefreshToken(): string {
  return randomBytes(48).toString('base64url');
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function requireAuth(secret: string) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Please sign in again.' });
      return;
    }
    const token = header.slice(7).trim();
    const payload = verifyAccessToken(token, secret);
    if (!payload) {
      res.status(401).json({ error: 'Please sign in again.' });
      return;
    }
    req.user = payload;
    next();
  };
}
