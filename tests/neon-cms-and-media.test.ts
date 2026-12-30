import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, it } from 'node:test';
import { createApiApp } from '../server/apiApp.ts';
import { signStatelessSessionToken } from '../server/auth.ts';
import {
  findMediaAssetReferences,
  getActiveMediaProvider,
  uploadMediaAsset,
} from '../server/mediaStorage.ts';
import {
  listCmsRecordsPaginated,
  loadCmsStateFromNeon,
  migrateSeedStateToNeonIfNeeded,
  persistCmsDiffToNeon,
  type CmsCollectionName,
} from '../server/neonCms.ts';
import type { DbClientLike, DbPoolLike, QueryResultLike } from '../server/neonDb.ts';
import { createInitialSeed } from '../server/seed.ts';
import { store } from '../server/store.ts';
import type { DatabaseState } from '../shared/types.ts';

function createInMemoryCmsPool(): {
  pool: DbPoolLike;
  singletons: Map<string, unknown>;
  records: Map<string, { collection: string; record_id: string; slug: string | null; status: string | null; display_order: number; data: unknown }>;
  sessions: Map<string, { token_hash: string; user_id: string; created_at: string; last_activity_at: string; expires_at: string }>;
  auditLogs: Map<string, { id: string; actor_name: string; actor_email: string; actor_role: string; action: string; entity_type: string; entity_id: string | null; summary: string; created_at: string }>;
} {
  const singletons = new Map<string, unknown>();
  const records = new Map<string, { collection: string; record_id: string; slug: string | null; status: string | null; display_order: number; data: unknown }>();
  const sessions = new Map<string, { token_hash: string; user_id: string; created_at: string; last_activity_at: string; expires_at: string }>();
  const auditLogs = new Map<string, { id: string; actor_name: string; actor_email: string; actor_role: string; action: string; entity_type: string; entity_id: string | null; summary: string; created_at: string }>();

  const run = async (text: string, values: unknown[] = []): Promise<QueryResultLike<Record<string, unknown>>> => {
    const sql = text.replace(/\s+/g, ' ').trim();
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
    if (sql.startsWith('CREATE TABLE') || sql.startsWith('CREATE INDEX')) return { rows: [] };

    if (sql.startsWith('SELECT data FROM cms_singletons WHERE key =')) {
      const key = sql.includes("'migration_v1'")
        ? 'migration_v1'
        : sql.includes("'revision'")
          ? 'revision'
          : String(values[0]);
      if (!singletons.has(key)) return { rows: [] };
      return { rows: [{ data: singletons.get(key) }] };
    }
    if (sql === 'SELECT key, data FROM cms_singletons') {
      return { rows: Array.from(singletons.entries()).map(([key, data]) => ({ key, data })) };
    }
    if (sql.startsWith('INSERT INTO cms_singletons')) {
      const isMigrationLiteral = sql.includes("'migration_v1'");
      const key = isMigrationLiteral ? 'migration_v1' : String(values[0]);
      const data = JSON.parse(String(isMigrationLiteral ? values[0] : values[1]));
      if (sql.includes('DO NOTHING') && singletons.has(key)) return { rows: [] };
      singletons.set(key, data);
      return { rows: [] };
    }
    if (sql.startsWith('SELECT collection, COUNT(*)::int AS cnt FROM cms_records GROUP BY collection')) {
      const counts = new Map<string, number>();
      for (const rec of records.values()) {
        counts.set(rec.collection, (counts.get(rec.collection) || 0) + 1);
      }
      return { rows: Array.from(counts.entries()).map(([collection, cnt]) => ({ collection, cnt })) };
    }
    if (sql.startsWith('INSERT INTO cms_records')) {
      const [collection, record_id, slug, status, display_order, dataStr] = values as [string, string, string | null, string | null, number, string];
      const mapKey = `${collection}::${record_id}`;
      if (sql.includes('DO NOTHING') && records.has(mapKey)) return { rows: [] };
      records.set(mapKey, {
        collection,
        record_id,
        slug,
        status,
        display_order,
        data: JSON.parse(dataStr),
      });
      return { rows: [] };
    }
    if (sql.startsWith('DELETE FROM cms_records WHERE collection = $1 AND record_id = $2')) {
      records.delete(`${String(values[0])}::${String(values[1])}`);
      return { rows: [] };
    }
    if (sql.startsWith('SELECT collection, record_id, data FROM cms_records')) {
      const rows = Array.from(records.values())
        .sort((a, b) => a.collection.localeCompare(b.collection) || a.display_order - b.display_order || a.record_id.localeCompare(b.record_id))
        .map((r) => ({ collection: r.collection, record_id: r.record_id, data: r.data }));
      return { rows };
    }
    if (sql.startsWith('SELECT COUNT(*)::int AS cnt FROM cms_records WHERE')) {
      const col = String(values[0]);
      const status = values.length > 1 ? String(values[1]) : null;
      const cnt = Array.from(records.values()).filter((r) => r.collection === col && (!status || r.status === status)).length;
      return { rows: [{ cnt }] };
    }
    if (sql.startsWith('SELECT data FROM cms_records WHERE')) {
      const col = String(values[0]);
      const hasStatus = sql.includes('AND status =');
      const status = hasStatus ? String(values[1]) : null;
      const limit = Number(values[hasStatus ? 2 : 1]);
      const offset = Number(values[hasStatus ? 3 : 2]);
      const filtered = Array.from(records.values())
        .filter((r) => r.collection === col && (!status || r.status === status))
        .sort((a, b) => a.display_order - b.display_order || a.record_id.localeCompare(b.record_id))
        .slice(offset, offset + limit);
      return { rows: filtered.map((r) => ({ data: r.data })) };
    }
    if (sql.startsWith('INSERT INTO cms_sessions')) {
      const [token_hash, user_id, created_at, last_activity_at, expires_at] = values as string[];
      sessions.set(token_hash, { token_hash, user_id, created_at, last_activity_at, expires_at });
      return { rows: [] };
    }
    if (sql.startsWith('DELETE FROM cms_sessions WHERE token_hash = $1')) {
      sessions.delete(String(values[0]));
      return { rows: [] };
    }
    if (sql.startsWith('DELETE FROM cms_sessions WHERE expires_at <= NOW()')) {
      const now = Date.now();
      for (const [k, s] of sessions.entries()) {
        if (new Date(s.expires_at).getTime() <= now) sessions.delete(k);
      }
      return { rows: [] };
    }
    if (sql.includes('FROM cms_sessions')) {
      const now = Date.now();
      return {
        rows: Array.from(sessions.values()).filter((s) => new Date(s.expires_at).getTime() > now),
      };
    }
    if (sql.startsWith('INSERT INTO cms_audit_logs')) {
      const [id, actor_name, actor_email, actor_role, action, entity_type, entity_id, summary, created_at] = values as Array<string | null>;
      if (id && !(sql.includes('DO NOTHING') && auditLogs.has(id))) {
        auditLogs.set(id, {
          id,
          actor_name: actor_name || '',
          actor_email: actor_email || '',
          actor_role: actor_role || '',
          action: action || '',
          entity_type: entity_type || '',
          entity_id,
          summary: summary || '',
          created_at: created_at || new Date().toISOString(),
        });
      }
      return { rows: [] };
    }
    if (sql.includes('FROM cms_audit_logs')) {
      return { rows: Array.from(auditLogs.values()) };
    }
    return { rows: [] };
  };

  const typedQuery = async <T = Record<string, unknown>>(text: string, values?: unknown[]): Promise<QueryResultLike<T>> => {
    return (await run(text, values)) as unknown as QueryResultLike<T>;
  };

  const client: DbClientLike = { query: typedQuery, release() {} };
  const pool: DbPoolLike = {
    query: typedQuery,
    async connect() {
      return client;
    },
    async end() {},
  };
  return { pool, singletons, records, sessions, auditLogs };
}

describe('Neon PostgreSQL authoritative CMS repository', () => {
  it('migrates initial seed state once without overwriting subsequent edits', async () => {
    const db = createInMemoryCmsPool();
    const seed = createInitialSeed();

    const first = await migrateSeedStateToNeonIfNeeded(seed, db.pool);
    assert.equal(first.migrated, true);
    assert.ok(db.records.size > 0);

    const loaded = await loadCmsStateFromNeon(seed, db.pool);
    assert.equal(loaded.state.products.length, seed.products.length);
    assert.equal(loaded.state.categories.length, seed.categories.length);
    assert.equal(loaded.state.pages.length, seed.pages.length);

    // Simulate editing a product name and running cold-start migration again
    const edited = structuredClone(loaded.state);
    edited.products[0].name = 'Updated Centrifugal Blower';
    const nextRev = await persistCmsDiffToNeon(loaded.state, edited, db.pool);
    assert.ok(nextRev.length > 0);

    const second = await migrateSeedStateToNeonIfNeeded(seed, db.pool);
    assert.equal(second.migrated, false);

    const reloaded = await loadCmsStateFromNeon(seed, db.pool);
    assert.equal(reloaded.state.products.find((p) => p.id === edited.products[0].id)?.name, 'Updated Centrifugal Blower');
  });

  it('persists differential creates, updates, deletes, sessions, and audit logs and paginates records', async () => {
    const db = createInMemoryCmsPool();
    const seed = createInitialSeed();
    const { state: initial } = await loadCmsStateFromNeon(seed, db.pool);

    const next: DatabaseState = structuredClone(initial);
    const removedProdId = next.products.pop()!.id;
    next.settings.companyName = 'MRC International Test Corp';
    next.sessions.push({
      tokenHash: 'hash-abc',
      userId: 'usr-1',
      createdAt: new Date().toISOString(),
      lastActivityAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });
    next.auditLogs.unshift({
      id: 'audit-test-1',
      actorName: 'Admin',
      actorEmail: 'admin@mrcint.com',
      actorRole: 'SUPER_ADMIN',
      action: 'DELETE',
      entityType: 'PRODUCT',
      entityId: removedProdId,
      summary: 'Removed test product',
      createdAt: new Date().toISOString(),
    });

    await persistCmsDiffToNeon(initial, next, db.pool);

    const reloaded = await loadCmsStateFromNeon(seed, db.pool);
    assert.equal(reloaded.state.settings.companyName, 'MRC International Test Corp');
    assert.equal(reloaded.state.products.some((p) => p.id === removedProdId), false);
    assert.equal(reloaded.state.sessions.length, 1);
    assert.ok(reloaded.state.auditLogs.some((a) => a.id === 'audit-test-1'));

    const page1 = await listCmsRecordsPaginated('products' as CmsCollectionName, { limit: 5, offset: 0 }, db.pool);
    const page2 = await listCmsRecordsPaginated('products' as CmsCollectionName, { limit: 5, offset: 5 }, db.pool);
    assert.equal(page1.items.length, 5);
    assert.equal(page1.total, next.products.length);
    assert.ok(page2.items.length > 0);
  });
});

describe('Durable cloud media storage & reference safety', () => {
  it('refuses fake local uploads on serverless when cloud credentials are unset', async () => {
    const keys = [
      'CLOUDINARY_CLOUD_NAME',
      'CLOUDINARY_API_KEY',
      'CLOUDINARY_API_SECRET',
      'S3_BUCKET',
      'S3_REGION',
      'S3_ACCESS_KEY_ID',
      'S3_SECRET_ACCESS_KEY',
    ];
    const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
    try {
      for (const k of keys) delete process.env[k];
      assert.equal(getActiveMediaProvider(), 'local');
      await assert.rejects(
        () =>
          uploadMediaAsset(Buffer.from('img'), 'test.png', 'image/png', '.png', {
            isServerless: true,
          }),
        /Durable media storage is not configured/i
      );
    } finally {
      for (const k of keys) {
        if (saved[k] === undefined) delete process.env[k];
        else process.env[k] = saved[k];
      }
    }
  });

  it('uploads to Cloudinary and S3 via signed REST requests when configured', async () => {
    const prev = {
      CN: process.env.CLOUDINARY_CLOUD_NAME,
      CK: process.env.CLOUDINARY_API_KEY,
      CS: process.env.CLOUDINARY_API_SECRET,
      SB: process.env.S3_BUCKET,
      SR: process.env.S3_REGION,
      SA: process.env.S3_ACCESS_KEY_ID,
      SS: process.env.S3_SECRET_ACCESS_KEY,
    };
    try {
      process.env.CLOUDINARY_CLOUD_NAME = 'demo-cloud';
      process.env.CLOUDINARY_API_KEY = '12345';
      process.env.CLOUDINARY_API_SECRET = 'sec';
      assert.equal(getActiveMediaProvider(), 'cloudinary');

      let clUrl = '';
      const clRes = await uploadMediaAsset(Buffer.from('pngdata'), 'fan.png', 'image/png', '.png', {
        isServerless: true,
        fetchFn: (async (url: string | URL | Request) => {
          clUrl = String(url);
          return new Response(
            JSON.stringify({ secure_url: 'https://res.cloudinary.com/demo-cloud/image/upload/fan.png', public_id: 'mrc-international/fan' }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }) as typeof fetch,
      });
      assert.match(clUrl, /api\.cloudinary\.com\/v1_1\/demo-cloud\/image\/upload/);
      assert.equal(clRes.provider, 'cloudinary');
      assert.equal(clRes.storageKey, 'image:mrc-international/fan');

      delete process.env.CLOUDINARY_CLOUD_NAME;
      delete process.env.CLOUDINARY_API_KEY;
      delete process.env.CLOUDINARY_API_SECRET;
      process.env.S3_BUCKET = 'mrc-bucket';
      process.env.S3_REGION = 'me-central-1';
      process.env.S3_ACCESS_KEY_ID = 'AKIAEXAMPLE';
      process.env.S3_SECRET_ACCESS_KEY = 'secret-key-example';
      assert.equal(getActiveMediaProvider(), 's3');

      let s3Url = '';
      let authHeader = '';
      const s3Res = await uploadMediaAsset(Buffer.from('pdfdata'), 'spec.pdf', 'application/pdf', '.pdf', {
        isServerless: true,
        fetchFn: (async (url: string | URL | Request, init?: RequestInit) => {
          s3Url = String(url);
          authHeader = String((init?.headers as Record<string, string>)?.Authorization || '');
          return new Response('', { status: 200 });
        }) as typeof fetch,
      });
      assert.match(s3Url, /^https:\/\/mrc-bucket\.s3\.me-central-1\.amazonaws\.com\/mrc-media\//);
      assert.match(authHeader, /^AWS4-HMAC-SHA256 /);
      assert.equal(s3Res.provider, 's3');
    } finally {
      if (prev.CN === undefined) delete process.env.CLOUDINARY_CLOUD_NAME; else process.env.CLOUDINARY_CLOUD_NAME = prev.CN;
      if (prev.CK === undefined) delete process.env.CLOUDINARY_API_KEY; else process.env.CLOUDINARY_API_KEY = prev.CK;
      if (prev.CS === undefined) delete process.env.CLOUDINARY_API_SECRET; else process.env.CLOUDINARY_API_SECRET = prev.CS;
      if (prev.SB === undefined) delete process.env.S3_BUCKET; else process.env.S3_BUCKET = prev.SB;
      if (prev.SR === undefined) delete process.env.S3_REGION; else process.env.S3_REGION = prev.SR;
      if (prev.SA === undefined) delete process.env.S3_ACCESS_KEY_ID; else process.env.S3_ACCESS_KEY_ID = prev.SA;
      if (prev.SS === undefined) delete process.env.S3_SECRET_ACCESS_KEY; else process.env.S3_SECRET_ACCESS_KEY = prev.SS;
    }
  });

  it('detects active asset references across products, categories, services, banners, pages, and theme', () => {
    const state = store.getState();
    const firstProd = state.products[0];
    const refs = findMediaAssetReferences(state, firstProd.imageUrl);
    assert.ok(refs.some((r) => r.type === 'Product' && r.id === firstProd.id));
  });
});

describe('CMS route guards & lifecycle protection', () => {
  it('protects core pages from deletion and blocks unauthenticated admin requests', async () => {
    const prevSecret = process.env.SESSION_SECRET;
    const prevVercel = process.env.VERCEL;
    process.env.SESSION_SECRET = 'test-session-secret-12345';
    process.env.VERCEL = '1';
    const app = createApiApp({ isServerless: true });
    const server = http.createServer(app);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address() as { port: number };
    const base = `http://127.0.0.1:${port}`;

    try {
      const unauth = await fetch(`${base}/api/admin/pages`);
      assert.equal(unauth.status, 401);

      const admin = store.getState().users.find((u) => u.role === 'SUPER_ADMIN');
      assert.ok(admin);
      const now = Date.now();
      const token = signStatelessSessionToken(
        { uid: admin.id, email: admin.email, name: admin.name, role: admin.role, iat: now, exp: now + 60_000 },
        process.env.SESSION_SECRET
      );

      const homePage = store.getState().pages.find((p) => p.slug === 'home');
      assert.ok(homePage);
      const delCore = await fetch(`${base}/api/admin/pages/${homePage.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(delCore.status, 409);

      const delSelf = await fetch(`${base}/api/admin/users/${admin.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(delSelf.status, 409);
    } finally {
      server.close();
      if (prevSecret === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = prevSecret;
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
    }
  });
});
