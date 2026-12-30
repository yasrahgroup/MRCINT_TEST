import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AdminUserRecord,
  AuditLog,
  DatabaseState,
  SafeAdminUser,
  UserRole,
} from '../shared/types.ts';
import { createInitialSeed } from './seed.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'mrc-db.json');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

function ensureDirs(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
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
  private lock: Promise<void> = Promise.resolve();

  constructor() {
    ensureDirs();
    this.state = this.load();
  }

  private load(): DatabaseState {
    if (fs.existsSync(DB_FILE)) {
      try {
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        const parsed = JSON.parse(raw) as DatabaseState;
        if (parsed && parsed.meta && Array.isArray(parsed.products)) {
          // Prune expired sessions on boot
          const nowMs = Date.now();
          parsed.sessions = (parsed.sessions || []).filter(
            (s) => new Date(s.expiresAt).getTime() > nowMs
          );
          return parsed;
        }
      } catch (err) {
        console.error('Failed to read existing database file; keeping backup and initializing seed.', err);
        const backupPath = `${DB_FILE}.corrupt.${Date.now()}`;
        try {
          fs.copyFileSync(DB_FILE, backupPath);
        } catch {
          // ignore backup failure
        }
      }
    }
    const seeded = createInitialSeed();
    this.persistSync(seeded);
    return seeded;
  }

  private persistSync(nextState: DatabaseState): void {
    ensureDirs();
    const tmpFile = `${DB_FILE}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmpFile, JSON.stringify(nextState, null, 2), 'utf8');
    fs.renameSync(tmpFile, DB_FILE);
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
