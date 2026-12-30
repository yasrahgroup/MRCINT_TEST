import crypto from 'crypto';
import type {
  AdminUserRecord,
  AuditLog,
  BannerConfig,
  BannerSlide,
  CmsPage,
  DatabaseState,
  EmailSettings,
  MediaAsset,
  NavigationItem,
  Product,
  ProductCategory,
  ServiceItem,
  SessionRecord,
  ThemeSettings,
  WebsiteSettings,
} from '../shared/types.ts';
import {
  formatDbErrorMessage,
  getDatabaseUrl,
  getNeonHttpPool,
  isNeonConfigured,
  withTransaction,
  type DbClientLike,
  type DbPoolLike,
} from './neonDb.ts';

export type CmsCollectionName =
  | 'users'
  | 'categories'
  | 'products'
  | 'services'
  | 'banners'
  | 'pages'
  | 'navigation'
  | 'media';

const CMS_COLLECTIONS: CmsCollectionName[] = [
  'users',
  'categories',
  'products',
  'services',
  'banners',
  'pages',
  'navigation',
  'media',
];

const BOOTSTRAP_CMS_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS cms_singletons (
    key VARCHAR(80) PRIMARY KEY,
    data JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS cms_records (
    collection VARCHAR(40) NOT NULL,
    record_id VARCHAR(120) NOT NULL,
    slug VARCHAR(200),
    status VARCHAR(24),
    display_order INT NOT NULL DEFAULT 0,
    data JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (collection, record_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_cms_records_collection_order ON cms_records(collection, status, display_order)`,
  `CREATE INDEX IF NOT EXISTS idx_cms_records_collection_slug ON cms_records(collection, slug)`,
  `CREATE TABLE IF NOT EXISTS cms_sessions (
    token_hash VARCHAR(128) PRIMARY KEY,
    user_id VARCHAR(120) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_activity_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_cms_sessions_expires_at ON cms_sessions(expires_at)`,
  `CREATE INDEX IF NOT EXISTS idx_cms_sessions_user_id ON cms_sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS cms_audit_logs (
    id VARCHAR(120) PRIMARY KEY,
    actor_name VARCHAR(120) NOT NULL,
    actor_email VARCHAR(180) NOT NULL,
    actor_role VARCHAR(40) NOT NULL,
    action VARCHAR(40) NOT NULL,
    entity_type VARCHAR(40) NOT NULL,
    entity_id VARCHAR(120),
    summary TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_cms_audit_logs_created_at ON cms_audit_logs(created_at DESC)`,
];

let cmsSchemaEnsuredForUrl: string | null = null;
let cmsSchemaPromise: Promise<void> | null = null;
let cmsAuditHasLegacyResourceCols = false;

function extractCode(err: unknown): string {
  if (typeof err === 'object' && err !== null) {
    if ('code' in err && (err as { code?: unknown }).code) {
      return String((err as { code?: unknown }).code);
    }
    if ('cause' in err) {
      return extractCode((err as { cause?: unknown }).cause);
    }
  }
  return '';
}

function isPgSqlError(err: unknown): boolean {
  const code = extractCode(err);
  return /^[0-9A-Z]{5}$/.test(code) && code !== 'ETIMEDOUT';
}

async function cmsCoreTablesExist(pool: DbPoolLike): Promise<boolean> {
  try {
    const res = await pool.query<Record<string, unknown>>(
      `SELECT
         to_regclass('public.cms_singletons') AS singletons,
         to_regclass('public.cms_records') AS records,
         to_regclass('public.cms_sessions') AS sessions,
         to_regclass('public.cms_audit_logs') AS audit_logs`
    );
    const row = res.rows[0];
    if (!row) return false;
    return Boolean(row.singletons && row.records && row.sessions && row.audit_logs);
  } catch (err) {
    const code = extractCode(err);
    if (!code || code === '28P01' || code === '3D000' || !isPgSqlError(err)) {
      throw err;
    }
    return false;
  }
}

async function ensureCmsCompatibilityColumns(pool: DbPoolLike): Promise<void> {
  const colRes = await pool.query<{ table_name: string; column_name: string }>(
    `SELECT table_name, column_name
     FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name IN ('cms_sessions', 'cms_audit_logs')`
  );
  const colsByTable = new Map<string, Set<string>>();
  for (const row of colRes.rows) {
    const t = String(row.table_name);
    if (!colsByTable.has(t)) colsByTable.set(t, new Set());
    colsByTable.get(t)!.add(String(row.column_name));
  }

  const sessionCols = colsByTable.get('cms_sessions') || new Set();
  if (!sessionCols.has('last_activity_at')) {
    await pool.query(
      `ALTER TABLE cms_sessions ADD COLUMN IF NOT EXISTS last_activity_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
    );
  }

  // Drop legacy foreign key constraints on cms_sessions (e.g., cms_sessions_user_id_fkey)
  // that reference a pre-existing users table instead of cms_records (collection = 'users').
  const fkRes = await pool.query<{ conname: string }>(
    `SELECT c.conname
     FROM pg_constraint c
     WHERE c.conrelid = to_regclass('public.cms_sessions')
       AND c.contype = 'f'
       AND c.confrelid IS DISTINCT FROM to_regclass('public.cms_records')`
  );
  for (const row of fkRes.rows) {
    const conName = String(row.conname || '');
    if (/^[a-zA-Z0-9_]+$/.test(conName)) {
      await pool.query(`ALTER TABLE cms_sessions DROP CONSTRAINT IF EXISTS "${conName}"`);
    }
  }

  const auditCols = colsByTable.get('cms_audit_logs') || new Set();
  const hasResourceCols = auditCols.has('resource_type') && auditCols.has('resource_id');
  cmsAuditHasLegacyResourceCols = hasResourceCols;

  if (!auditCols.has('entity_type')) {
    await pool.query(
      `ALTER TABLE cms_audit_logs ADD COLUMN IF NOT EXISTS entity_type VARCHAR(40) NOT NULL DEFAULT 'SYSTEM'`
    );
  }
  if (!auditCols.has('entity_id')) {
    await pool.query(
      `ALTER TABLE cms_audit_logs ADD COLUMN IF NOT EXISTS entity_id VARCHAR(120)`
    );
  }
  if (hasResourceCols && !auditCols.has('entity_type')) {
    await pool.query(
      `UPDATE cms_audit_logs
       SET entity_type = COALESCE(NULLIF(resource_type, ''), 'SYSTEM'),
           entity_id = COALESCE(entity_id, resource_id)
       WHERE entity_type = 'SYSTEM' AND resource_type IS NOT NULL`
    );
  }
}

export async function ensureCmsSchema(poolOverride?: DbPoolLike): Promise<void> {
  if (poolOverride) {
    for (const stmt of BOOTSTRAP_CMS_STATEMENTS) {
      await poolOverride.query(stmt);
    }
    return;
  }

  const url = getDatabaseUrl();
  if (!url) return;
  if (cmsSchemaEnsuredForUrl === url) return;
  if (cmsSchemaPromise) return cmsSchemaPromise;

  const pool = getNeonHttpPool();
  cmsSchemaPromise = (async () => {
    try {
      const exists = await cmsCoreTablesExist(pool);
      if (!exists) {
        for (const stmt of BOOTSTRAP_CMS_STATEMENTS) {
          await pool.query(stmt);
        }
      }
      await ensureCmsCompatibilityColumns(pool);
      cmsSchemaEnsuredForUrl = url;
    } catch (err) {
      console.error(`[neon-cms] ensureCmsSchema failed: ${formatDbErrorMessage(err)}`);
      throw err;
    } finally {
      cmsSchemaPromise = null;
    }
  })();

  return cmsSchemaPromise;
}

export function resetCmsSchemaCache(): void {
  cmsSchemaEnsuredForUrl = null;
  cmsSchemaPromise = null;
  cmsAuditHasLegacyResourceCols = false;
}

async function insertAuditLogRow(client: DbClientLike, log: AuditLog, useLegacyResourceCols: boolean): Promise<void> {
  const actorName = log.actorName || 'System';
  const actorEmail = log.actorEmail || '';
  const actorRole = log.actorRole || '';
  const action = log.action || 'EVENT';
  const entityType = log.entityType || 'SYSTEM';
  const summary = log.summary || '';
  const createdAt = log.createdAt || new Date().toISOString();

  if (useLegacyResourceCols) {
    await client.query(
      `INSERT INTO cms_audit_logs (id, actor_name, actor_email, actor_role, action, entity_type, entity_id, resource_type, resource_id, summary, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::timestamptz)
       ON CONFLICT (id) DO NOTHING`,
      [
        log.id,
        actorName,
        actorEmail,
        actorRole,
        action,
        entityType,
        log.entityId || null,
        entityType,
        log.entityId || '',
        summary,
        createdAt,
      ]
    );
    return;
  }
  await client.query(
    `INSERT INTO cms_audit_logs (id, actor_name, actor_email, actor_role, action, entity_type, entity_id, summary, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::timestamptz)
     ON CONFLICT (id) DO NOTHING`,
    [
      log.id,
      actorName,
      actorEmail,
      actorRole,
      action,
      entityType,
      log.entityId || null,
      summary,
      createdAt,
    ]
  );
}

function getRecordMeta(collection: CmsCollectionName, item: unknown): {
  id: string;
  slug: string | null;
  status: string | null;
  displayOrder: number;
} {
  const rec = item as Record<string, unknown>;
  const id = String(rec.id || '');
  const slug = typeof rec.slug === 'string' && rec.slug.trim() ? rec.slug.trim() : null;
  const status =
    typeof rec.status === 'string'
      ? rec.status
      : collection === 'users'
        ? rec.active === false
          ? 'INACTIVE'
          : 'ACTIVE'
        : collection === 'navigation'
          ? rec.visible === false
            ? 'HIDDEN'
            : 'VISIBLE'
          : null;
  const displayOrder =
    typeof rec.displayOrder === 'number' && Number.isFinite(rec.displayOrder)
      ? Math.trunc(rec.displayOrder)
      : 0;
  return { id, slug, status, displayOrder };
}

function getCollectionArray(state: DatabaseState, collection: CmsCollectionName): unknown[] {
  return state[collection] as unknown[];
}

function extractSingletons(state: DatabaseState): Record<string, unknown> {
  return {
    meta: state.meta,
    banner_config: state.bannerConfig,
    theme: state.theme,
    settings: state.settings,
    email_settings: state.emailSettings,
  };
}

function parseJsonValue<T>(val: unknown, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  return val as T;
}

function newRevisionId(): string {
  return `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
}

async function upsertSingleton(client: DbClientLike, key: string, data: unknown): Promise<void> {
  await client.query(
    `INSERT INTO cms_singletons (key, data, updated_at)
     VALUES ($1, $2::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE
     SET data = EXCLUDED.data, updated_at = NOW()`,
    [key, JSON.stringify(data)]
  );
}

async function upsertRecord(
  client: DbClientLike,
  collection: CmsCollectionName,
  item: unknown
): Promise<void> {
  const { id, slug, status, displayOrder } = getRecordMeta(collection, item);
  if (!id) return;
  await client.query(
    `INSERT INTO cms_records (collection, record_id, slug, status, display_order, data, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, NOW())
     ON CONFLICT (collection, record_id) DO UPDATE
     SET slug = EXCLUDED.slug,
         status = EXCLUDED.status,
         display_order = EXCLUDED.display_order,
         data = EXCLUDED.data,
         updated_at = NOW()`,
    [collection, id, slug, status, displayOrder, JSON.stringify(item)]
  );
}

export async function migrateSeedStateToNeonIfNeeded(
  seedState: DatabaseState,
  poolOverride?: DbPoolLike
): Promise<{ migrated: boolean; revision: string }> {
  const pool = poolOverride || getNeonHttpPool();
  await ensureCmsSchema(poolOverride);

  const markerRes = await pool.query<{ data: unknown }>(
    `SELECT data FROM cms_singletons WHERE key = 'migration_v1' LIMIT 1`
  );
  if (markerRes.rows.length > 0) {
    const revRes = await pool.query<{ data: unknown }>(
      `SELECT data FROM cms_singletons WHERE key = 'revision' LIMIT 1`
    );
    const revObj = parseJsonValue<{ rev?: string }>(revRes.rows[0]?.data, {});
    return { migrated: false, revision: revObj.rev || '0' };
  }

  // Only seed collections that are completely empty so existing data is never overwritten
  const existingCountsRes = await pool.query<{ collection: string; cnt: string | number }>(
    `SELECT collection, COUNT(*)::int AS cnt FROM cms_records GROUP BY collection`
  );
  const existingCounts = new Map<string, number>();
  for (const row of existingCountsRes.rows) {
    existingCounts.set(String(row.collection), Number(row.cnt || 0));
  }

  const revision = newRevisionId();
  await withTransaction(pool, async (client) => {
    const singletons = extractSingletons(seedState);
    for (const [key, data] of Object.entries(singletons)) {
      await client.query(
        `INSERT INTO cms_singletons (key, data, updated_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (key) DO NOTHING`,
        [key, JSON.stringify(data)]
      );
    }

    for (const collection of CMS_COLLECTIONS) {
      if ((existingCounts.get(collection) || 0) > 0) continue;
      for (const item of getCollectionArray(seedState, collection)) {
        const { id, slug, status, displayOrder } = getRecordMeta(collection, item);
        if (!id) continue;
        await client.query(
          `INSERT INTO cms_records (collection, record_id, slug, status, display_order, data, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb, NOW())
           ON CONFLICT (collection, record_id) DO NOTHING`,
          [collection, id, slug, status, displayOrder, JSON.stringify(item)]
        );
      }
    }

    const useLegacy = !poolOverride && cmsAuditHasLegacyResourceCols;
    for (const log of seedState.auditLogs.slice(0, 100)) {
      await insertAuditLogRow(client, log, useLegacy);
    }

    await client.query(
      `INSERT INTO cms_singletons (key, data, updated_at)
       VALUES ('migration_v1', $1::jsonb, NOW())
       ON CONFLICT (key) DO NOTHING`,
      [JSON.stringify({ version: 1, migratedAt: new Date().toISOString() })]
    );
    await upsertSingleton(client, 'revision', { rev: revision, updatedAt: new Date().toISOString() });
  });

  return { migrated: true, revision };
}

export async function getCmsRevisionFromNeon(poolOverride?: DbPoolLike): Promise<string | null> {
  if (!poolOverride && !isNeonConfigured()) return null;
  const pool = poolOverride || getNeonHttpPool();
  await ensureCmsSchema(poolOverride);
  const res = await pool.query<{ data: unknown }>(
    `SELECT data FROM cms_singletons WHERE key = 'revision' LIMIT 1`
  );
  if (res.rows.length === 0) return null;
  const parsed = parseJsonValue<{ rev?: string }>(res.rows[0].data, {});
  return typeof parsed.rev === 'string' ? parsed.rev : null;
}

export async function loadCmsStateFromNeon(
  fallbackTemplate: DatabaseState,
  poolOverride?: DbPoolLike
): Promise<{ state: DatabaseState; revision: string }> {
  const pool = poolOverride || getNeonHttpPool();
  const { revision: migratedRev } = await migrateSeedStateToNeonIfNeeded(fallbackTemplate, poolOverride);

  const [singletonsRes, recordsRes, sessionsRes, auditRes] = await Promise.all([
    pool.query<{ key: string; data: unknown }>(`SELECT key, data FROM cms_singletons`),
    pool.query<{ collection: string; record_id: string; data: unknown }>(
      `SELECT collection, record_id, data
       FROM cms_records
       ORDER BY collection ASC, display_order ASC, record_id ASC`
    ),
    pool.query<{
      token_hash: string;
      user_id: string;
      created_at: unknown;
      last_activity_at: unknown;
      expires_at: unknown;
    }>(
      `SELECT token_hash, user_id, created_at, last_activity_at, expires_at
       FROM cms_sessions
       WHERE expires_at > NOW()
       ORDER BY expires_at DESC
       LIMIT 200`
    ),
    pool.query<{
      id: string;
      actor_name: string;
      actor_email: string;
      actor_role: string;
      action: string;
      entity_type: string;
      entity_id: string | null;
      summary: string;
      created_at: unknown;
    }>(
      `SELECT id, actor_name, actor_email, actor_role, action, entity_type, entity_id, summary, created_at
       FROM cms_audit_logs
       ORDER BY created_at DESC
       LIMIT 300`
    ),
  ]);

  const singletonMap = new Map<string, unknown>();
  for (const row of singletonsRes.rows) {
    singletonMap.set(String(row.key), parseJsonValue<unknown>(row.data, null));
  }

  const collections: Record<CmsCollectionName, unknown[]> = {
    users: [],
    categories: [],
    products: [],
    services: [],
    banners: [],
    pages: [],
    navigation: [],
    media: [],
  };

  for (const row of recordsRes.rows) {
    const col = String(row.collection) as CmsCollectionName;
    if (!CMS_COLLECTIONS.includes(col)) continue;
    const item = parseJsonValue<unknown>(row.data, null);
    if (item && typeof item === 'object') {
      collections[col].push(item);
    }
  }

  const sessions: SessionRecord[] = sessionsRes.rows.map((r) => ({
    tokenHash: String(r.token_hash),
    userId: String(r.user_id),
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    lastActivityAt:
      r.last_activity_at instanceof Date ? r.last_activity_at.toISOString() : String(r.last_activity_at),
    expiresAt: r.expires_at instanceof Date ? r.expires_at.toISOString() : String(r.expires_at),
  }));

  const auditLogs: AuditLog[] = auditRes.rows.map((r) => ({
    id: String(r.id),
    actorName: String(r.actor_name),
    actorEmail: String(r.actor_email),
    actorRole: String(r.actor_role) as AuditLog['actorRole'],
    action: String(r.action),
    entityType: String(r.entity_type),
    entityId: r.entity_id ? String(r.entity_id) : undefined,
    summary: String(r.summary),
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
  }));

  const revObj = singletonMap.get('revision') as { rev?: string } | undefined;
  const revision = typeof revObj?.rev === 'string' ? revObj.rev : migratedRev;

  const state: DatabaseState = {
    meta: (singletonMap.get('meta') as DatabaseState['meta']) || structuredClone(fallbackTemplate.meta),
    bannerConfig:
      (singletonMap.get('banner_config') as BannerConfig) || structuredClone(fallbackTemplate.bannerConfig),
    theme: (singletonMap.get('theme') as ThemeSettings) || structuredClone(fallbackTemplate.theme),
    settings: (singletonMap.get('settings') as WebsiteSettings) || structuredClone(fallbackTemplate.settings),
    emailSettings:
      (singletonMap.get('email_settings') as EmailSettings) || structuredClone(fallbackTemplate.emailSettings),
    users: collections.users as AdminUserRecord[],
    categories: collections.categories as ProductCategory[],
    products: collections.products as Product[],
    services: collections.services as ServiceItem[],
    banners: collections.banners as BannerSlide[],
    pages: collections.pages as CmsPage[],
    navigation: collections.navigation as NavigationItem[],
    media: collections.media as MediaAsset[],
    sessions,
    auditLogs,
    // Commercial records live in normalized tables (enquiries, quotation_requests, email_delivery_logs) in server/neonDb.ts
    enquiries: [],
    quotations: [],
    emailLogs: [],
  };

  return { state, revision };
}

export async function persistCmsDiffToNeon(
  prev: DatabaseState,
  next: DatabaseState,
  poolOverride?: DbPoolLike
): Promise<string> {
  const pool = poolOverride || getNeonHttpPool();
  await ensureCmsSchema(poolOverride);

  const prevSingletons = extractSingletons(prev);
  const nextSingletons = extractSingletons(next);

  const changedSingletons: Array<[string, unknown]> = [];
  for (const [key, data] of Object.entries(nextSingletons)) {
    if (JSON.stringify(prevSingletons[key]) !== JSON.stringify(data)) {
      changedSingletons.push([key, data]);
    }
  }

  const upserts: Array<{ collection: CmsCollectionName; item: unknown }> = [];
  const deletes: Array<{ collection: CmsCollectionName; id: string }> = [];

  for (const collection of CMS_COLLECTIONS) {
    const prevMap = new Map<string, string>();
    for (const item of getCollectionArray(prev, collection)) {
      const id = String((item as Record<string, unknown>).id || '');
      if (id) prevMap.set(id, JSON.stringify(item));
    }
    const nextIds = new Set<string>();
    for (const item of getCollectionArray(next, collection)) {
      const id = String((item as Record<string, unknown>).id || '');
      if (!id) continue;
      nextIds.add(id);
      const serialized = JSON.stringify(item);
      if (prevMap.get(id) !== serialized) {
        upserts.push({ collection, item });
      }
    }
    for (const prevId of prevMap.keys()) {
      if (!nextIds.has(prevId)) {
        deletes.push({ collection, id: prevId });
      }
    }
  }

  const prevSessions = new Map<string, string>();
  for (const s of prev.sessions) {
    prevSessions.set(s.tokenHash, JSON.stringify(s));
  }
  const nextSessionHashes = new Set<string>();
  const sessionUpserts: SessionRecord[] = [];
  const sessionDeletes: string[] = [];
  for (const s of next.sessions) {
    nextSessionHashes.add(s.tokenHash);
    if (prevSessions.get(s.tokenHash) !== JSON.stringify(s)) {
      sessionUpserts.push(s);
    }
  }
  for (const hash of prevSessions.keys()) {
    if (!nextSessionHashes.has(hash)) {
      sessionDeletes.push(hash);
    }
  }

  const prevAuditIds = new Set(prev.auditLogs.map((a) => a.id));
  const newAuditLogs = next.auditLogs.filter((a) => !prevAuditIds.has(a.id));

  const hasChanges =
    changedSingletons.length > 0 ||
    upserts.length > 0 ||
    deletes.length > 0 ||
    sessionUpserts.length > 0 ||
    sessionDeletes.length > 0 ||
    newAuditLogs.length > 0;

  if (!hasChanges) {
    return '';
  }

  const revision = newRevisionId();
  const bumpContentRevision =
    changedSingletons.length > 0 ||
    upserts.length > 0 ||
    deletes.length > 0 ||
    newAuditLogs.length > 0;

  await withTransaction(pool, async (client) => {
    for (const [key, data] of changedSingletons) {
      await upsertSingleton(client, key, data);
    }
    for (const entry of upserts) {
      await upsertRecord(client, entry.collection, entry.item);
    }
    for (const del of deletes) {
      await client.query(
        `DELETE FROM cms_records WHERE collection = $1 AND record_id = $2`,
        [del.collection, del.id]
      );
    }
    for (const s of sessionUpserts) {
      await client.query(
        `INSERT INTO cms_sessions (token_hash, user_id, created_at, last_activity_at, expires_at)
         VALUES ($1, $2, $3::timestamptz, $4::timestamptz, $5::timestamptz)
         ON CONFLICT (token_hash) DO UPDATE
         SET last_activity_at = EXCLUDED.last_activity_at,
             expires_at = EXCLUDED.expires_at`,
        [
          s.tokenHash,
          s.userId,
          s.createdAt || new Date().toISOString(),
          s.lastActivityAt || s.createdAt || new Date().toISOString(),
          s.expiresAt,
        ]
      );
    }
    for (const hash of sessionDeletes) {
      await client.query(`DELETE FROM cms_sessions WHERE token_hash = $1`, [hash]);
    }
    // Periodically clear expired sessions opportunistically
    if (sessionUpserts.length > 0 || sessionDeletes.length > 0) {
      await client.query(`DELETE FROM cms_sessions WHERE expires_at <= NOW()`);
    }
    const useLegacy = !poolOverride && cmsAuditHasLegacyResourceCols;
    for (const log of newAuditLogs) {
      await insertAuditLogRow(client, log, useLegacy);
    }
    if (bumpContentRevision) {
      await upsertSingleton(client, 'revision', { rev: revision, updatedAt: new Date().toISOString() });
    }
  });

  return bumpContentRevision ? revision : '';
}

export async function listCmsRecordsPaginated<T = unknown>(
  collection: CmsCollectionName,
  options?: { status?: string; limit?: number; offset?: number },
  poolOverride?: DbPoolLike
): Promise<{ items: T[]; total: number }> {
  const pool = poolOverride || getNeonHttpPool();
  await ensureCmsSchema(poolOverride);

  const limit = Math.min(Math.max(Number(options?.limit) || 100, 1), 500);
  const offset = Math.max(Number(options?.offset) || 0, 0);
  const params: unknown[] = [collection];
  let where = `collection = $1`;
  if (options?.status && options.status !== 'ALL') {
    params.push(options.status);
    where += ` AND status = $${params.length}`;
  }

  const countRes = await pool.query<{ cnt: string | number }>(
    `SELECT COUNT(*)::int AS cnt FROM cms_records WHERE ${where}`,
    params
  );
  const total = Number(countRes.rows[0]?.cnt || 0);

  params.push(limit, offset);
  const rowsRes = await pool.query<{ data: unknown }>(
    `SELECT data FROM cms_records
     WHERE ${where}
     ORDER BY display_order ASC, record_id ASC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  return {
    items: rowsRes.rows.map((r) => parseJsonValue<T>(r.data, {} as T)),
    total,
  };
}
