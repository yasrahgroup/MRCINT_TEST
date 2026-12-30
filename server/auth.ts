import crypto from 'node:crypto';
import type { SessionRecord, UserRole } from '../shared/types.ts';

export const SESSION_INACTIVITY_MS = 60 * 60 * 1000;
export const SESSION_TOUCH_THROTTLE_MS = 60 * 1000;

export function createSessionExpiry(nowMs: number = Date.now()): string {
  return new Date(nowMs + SESSION_INACTIVITY_MS).toISOString();
}

export function isSessionExpired(session: SessionRecord | undefined, nowMs: number = Date.now()): boolean {
  if (!session) return true;
  const expiresMs = new Date(session.expiresAt).getTime();
  if (!Number.isFinite(expiresMs) || expiresMs <= nowMs) {
    return true;
  }
  if (session.lastActivityAt) {
    const lastActiveMs = new Date(session.lastActivityAt).getTime();
    if (!Number.isFinite(lastActiveMs) || lastActiveMs + SESSION_INACTIVITY_MS <= nowMs) {
      return true;
    }
  }
  return false;
}

export function shouldTouchSession(session: SessionRecord, nowMs: number = Date.now()): boolean {
  if (!session.lastActivityAt) return true;
  const lastActiveMs = new Date(session.lastActivityAt).getTime();
  if (!Number.isFinite(lastActiveMs)) return true;
  return nowMs - lastActiveMs >= SESSION_TOUCH_THROTTLE_MS;
}

export function touchSessionRecord(session: SessionRecord, nowMs: number = Date.now()): SessionRecord {
  return {
    ...session,
    lastActivityAt: new Date(nowMs).toISOString(),
    expiresAt: createSessionExpiry(nowMs),
  };
}

export interface SignedSessionPayload {
  uid: string;
  email: string;
  name: string;
  role: UserRole;
  iat: number;
  exp: number;
}

export function deriveSessionSigningKey(secretMaterial: string): Buffer {
  return crypto.createHash('sha256').update(`mrc-cms-session:v1:${secretMaterial}`).digest();
}

export function signStatelessSessionToken(payload: SignedSessionPayload, secretMaterial: string): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', deriveSessionSigningKey(secretMaterial))
    .update(body)
    .digest('base64url');
  return `v1.${body}.${sig}`;
}

export function parseStatelessSessionPayload(token: string): SignedSessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  try {
    const raw = Buffer.from(parts[1], 'base64url').toString('utf8');
    const parsed = JSON.parse(raw) as Partial<SignedSessionPayload>;
    if (
      !parsed ||
      typeof parsed.uid !== 'string' ||
      typeof parsed.email !== 'string' ||
      typeof parsed.name !== 'string' ||
      typeof parsed.role !== 'string' ||
      typeof parsed.iat !== 'number' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    return parsed as SignedSessionPayload;
  } catch {
    return null;
  }
}

export function verifyStatelessSessionToken(
  token: string,
  secretMaterial: string,
  nowMs: number = Date.now()
): SignedSessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  const payload = parseStatelessSessionPayload(token);
  if (!payload || payload.exp <= nowMs) return null;
  if (!secretMaterial) return null;

  const expectedSig = crypto
    .createHmac('sha256', deriveSessionSigningKey(secretMaterial))
    .update(parts[1])
    .digest();
  let actualSig: Buffer;
  try {
    actualSig = Buffer.from(parts[2], 'base64url');
  } catch {
    return null;
  }
  if (actualSig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(actualSig, expectedSig)) return null;
  return payload;
}
