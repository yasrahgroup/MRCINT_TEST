import type { SessionRecord } from '../shared/types.ts';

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
