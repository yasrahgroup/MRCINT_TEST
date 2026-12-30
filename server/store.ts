import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type {
  AdminUserRecord,
  AuditLog,
  DatabaseState,
  SafeAdminUser,
  UserRole,
} from '../shared/types.ts';
import {
  getCmsRevisionFromNeon,
  loadCmsStateFromNeon,
  persistCmsDiffToNeon,
} from './neonCms.ts';
import { getDatabaseUrl, isNeonConfigured } from './neonDb.ts';
import { createInitialSeed } from './seed.ts';

const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
const BUNDLED_DB_FILE = path.resolve(process.cwd(), 'data', 'mrc-db.json');
const DATA_DIR = IS_SERVERLESS ? path.join(os.tmpdir(), 'mrc-data') : path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'mrc-db.json');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

function ensureDirs(): boolean {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(UPLOADS_DIR)) {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    }
    return true;
  } catch (err) {
    const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
    if (code === 'EROFS' || code === 'EACCES') {
      return false;
    }
    throw err;
  }
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, expectedHash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function sanitizeUser(user: AdminUserRecord): SafeAdminUser {
  const { passwordHash: _ph, passwordSalt: _ps, ...safe } = user;
  return safe;
}

export function generateId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
}

class MrcStore {
  private state: DatabaseState;
  private seedTemplate: DatabaseState;
  private lock: Promise<void> = Promise.resolve();
  private readOnlyWarned = false;
  private neonLoadedForUrl: string | null = null;
  private neonRevision: string | null = null;
  private syncPromise: Promise<void> | null = null;

  constructor() {
    this.seedTemplate = this.loadReadOnlySeedTemplate();
    if (isNeonConfigured()) {
      // Do not write to local disk or os.tmpdir() when Neon PostgreSQL is configured
      this.state = structuredClone(this.seedTemplate);
    } else {
      ensureDirs();
      this.state = this.loadLocal();
    }
  }

  private tryReadDbFile(filePath: string): DatabaseState | null {
    if (!fs.existsSync(filePath)) return null;
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw) as DatabaseState;
      if (parsed && parsed.meta && Array.isArray(parsed.products)) {
        const nowMs = Date.now();
        parsed.sessions = (parsed.sessions || []).filter(
          (s) => new Date(s.expiresAt).getTime() > nowMs
        );
        return parsed;
      }
    } catch (err) {
      console.error(`Failed to read database file at ${filePath}:`, err);
      if (filePath === DB_FILE && !IS_SERVERLESS && !isNeonConfigured()) {
        const backupPath = `${DB_FILE}.corrupt.${Date.now()}`;
        try {
          fs.copyFileSync(DB_FILE, backupPath);
        } catch {
          // ignore backup failure
        }
      }
    }
    return null;
  }

  private loadReadOnlySeedTemplate(): DatabaseState {
    const bundled = this.tryReadDbFile(BUNDLED_DB_FILE);
    if (bundled) return bundled;
    return createInitialSeed();
  }

  private loadLocal(): DatabaseState {
    const existing = this.tryReadDbFile(DB_FILE);
    if (existing) return existing;

    if (IS_SERVERLESS) {
      return structuredClone(this.seedTemplate);
    }

    const seeded = createInitialSeed();
    this.persistSync(seeded);
    return seeded;
  }

  private persistSync(nextState: DatabaseState): void {
    if (isNeonConfigured()) {
      return;
    }
    if (!ensureDirs()) {
      if (!this.readOnlyWarned) {
        this.readOnlyWarned = true;
        console.warn('[store] Filesystem is read-only; operating in memory for local JSON store.');
      }
      return;
    }
    try {
      const tmpFile = `${DB_FILE}.tmp.${process.pid}.${Date.now()}`;
      fs.writeFileSync(tmpFile, JSON.stringify(nextState, null, 2), 'utf8');
      fs.renameSync(tmpFile, DB_FILE);
    } catch (err) {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
      if (code === 'EROFS' || code === 'EACCES') {
        if (!this.readOnlyWarned) {
          this.readOnlyWarned = true;
          console.warn('[store] Filesystem is read-only; operating in memory for local JSON store.');
        }
        return;
      }
      throw err;
    }
  }

  public isUsingNeon(): boolean {
    return isNeonConfigured();
  }

  public isNeonSynced(): boolean {
    const url = getDatabaseUrl();
    return Boolean(url && this.neonLoadedForUrl === url);
  }

  public async ensureFresh(force = false): Promise<void> {
    const url = getDatabaseUrl();
    if (!url) return;

    if (this.syncPromise) {
      await this.syncPromise;
      if (!force) return;
    }

    this.syncPromise = (async () => {
      const needsFullLoad = force || this.neonLoadedForUrl !== url || this.neonRevision === null;
      if (!needsFullLoad) {
        const remoteRev = await getCmsRevisionFromNeon();
        if (remoteRev && remoteRev === this.neonRevision) {
          return;
        }
      }
      const loaded = await loadCmsStateFromNeon(this.seedTemplate);
      this.state = loaded.state;
      this.neonRevision = loaded.revision;
      this.neonLoadedForUrl = url;
    })();

    try {
      await this.syncPromise;
    } finally {
      this.syncPromise = null;
    }
  }

  public getState(): DatabaseState {
    return this.state;
  }

  public async mutate<T>(fn: (draft: DatabaseState) => T | Promise<T>): Promise<T> {
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    const prev = this.lock;
    this.lock = prev.then(() => next);
    await prev;

    try {
      if (isNeonConfigured()) {
        await this.ensureFresh();
        const before = structuredClone(this.state);
        const snapshot = structuredClone(this.state);
        const result = await fn(snapshot);
        const nextRev = await persistCmsDiffToNeon(before, snapshot);
        if (nextRev) {
          this.neonRevision = nextRev;
        }
        this.state = snapshot;
        return result;
      }

      const snapshot = structuredClone(this.state);
      const result = await fn(snapshot);
      this.persistSync(snapshot);
      this.state = snapshot;
      return result;
    } finally {
      release();
    }
  }

  public nextRfqReference(draft: DatabaseState): string {
    const year = new Date().getFullYear();
    if (draft.meta.counterYear !== year) {
      draft.meta.counterYear = year;
      draft.meta.rfqCounter = 0;
      draft.meta.enquiryCounter = 0;
    }
    draft.meta.rfqCounter += 1;
    const seq = String(draft.meta.rfqCounter).padStart(6, '0');
    return `MRC-RFQ-${year}-${seq}`;
  }

  public nextEnquiryReference(draft: DatabaseState): string {
    const year = new Date().getFullYear();
    if (draft.meta.counterYear !== year) {
      draft.meta.counterYear = year;
      draft.meta.rfqCounter = 0;
      draft.meta.enquiryCounter = 0;
    }
    draft.meta.enquiryCounter += 1;
    const seq = String(draft.meta.enquiryCounter).padStart(6, '0');
    return `MRC-ENQ-${year}-${seq}`;
  }

  public appendAudit(
    draft: DatabaseState,
    actor: SafeAdminUser | { name: string; email: string; role: UserRole },
    action: string,
    entityType: string,
    summary: string,
    entityId?: string
  ): void {
    const entry: AuditLog = {
      id: generateId('audit'),
      actorName: actor.name,
      actorEmail: actor.email,
      actorRole: actor.role,
      action,
      entityType,
      entityId,
      summary,
      createdAt: new Date().toISOString(),
    };
    draft.auditLogs.unshift(entry);
    if (draft.auditLogs.length > 500) {
      draft.auditLogs = draft.auditLogs.slice(0, 500);
    }
  }
}

export const store = new MrcStore();
