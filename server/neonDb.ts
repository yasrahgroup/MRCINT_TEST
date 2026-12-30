import { neon, neonConfig, Pool } from '@neondatabase/serverless';
import ws from 'ws';
import type {
  CustomerRecord,
  EmailDeliveryLog,
  EmailDeliveryStatus,
  EnquiryRecord,
  EnquiryStatus,
  EnquiryType,
  FormAttachment,
  InternalNote,
  QuotationItemSnapshot,
  QuotationRequest,
  QuotationStatus,
  StatusHistoryEntry,
} from '../shared/types.ts';

// Ensure WebSocket constructor is available for transactional Pool sessions on Node.js
neonConfig.webSocketConstructor = ws;

export interface QueryResultLike<T = Record<string, unknown>> {
  rows: T[];
  rowCount?: number | null;
}

export interface DbClientLike {
  query<T = Record<string, unknown>>(text: string, values?: unknown[]): Promise<QueryResultLike<T>>;
  release(): void;
}

export interface DbPoolLike {
  query<T = Record<string, unknown>>(text: string, values?: unknown[]): Promise<QueryResultLike<T>>;
  connect(): Promise<DbClientLike>;
  end(): Promise<void>;
}

const VALID_PG_PROTOCOLS = new Set(['postgres:', 'postgresql:']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let poolInstance: DbPoolLike | null = null;
let poolConnectionUrl: string | null = null;
let httpPoolInstance: DbPoolLike | null = null;
let httpPoolConnectionUrl: string | null = null;
let schemaEnsuredForUrl: string | null = null;
let schemaEnsurePromise: Promise<void> | null = null;

export function formatDbErrorMessage(err: unknown): string {
  let raw = '';
  if (err instanceof Error) {
    raw = err.message || err.name;
    const nested = (err as { cause?: unknown }).cause;
    if (!raw && nested) {
      raw = formatDbErrorMessage(nested);
    }
  } else if (typeof err === 'object' && err !== null) {
    const rec = err as Record<string, unknown>;
    if (typeof rec.message === 'string' && rec.message.trim().length > 0) {
      raw = rec.message;
    } else if (rec.error && typeof rec.error === 'object' && rec.error !== null) {
      const innerMsg = (rec.error as Record<string, unknown>).message;
      if (typeof innerMsg === 'string' && innerMsg.trim().length > 0) {
        raw = innerMsg;
      }
    }
    if (!raw && typeof rec.detail === 'string' && rec.detail.trim().length > 0) {
      raw = rec.detail;
    }
    if (!raw && typeof rec.type === 'string' && rec.type.trim().length > 0) {
      const targetUrl =
        rec.target && typeof rec.target === 'object' && rec.target !== null && 'url' in rec.target
          ? ` (${String((rec.target as { url?: unknown }).url || '')})`
          : '';
      raw = `Connection ${rec.type}${targetUrl}`;
    }
    if (!raw) {
      try {
        raw = JSON.stringify(rec);
      } catch {
        raw = 'Unknown database error';
      }
    }
  } else {
    raw = String(err ?? 'Unknown database error');
  }

  let safe = raw
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, 'postgresql://[redacted]')
    .replace(/wss?:\/\/[^\s'"]+/gi, 'wss://[redacted]');
  const dbUrl = (process.env.DATABASE_URL || '').trim();
  if (dbUrl.length >= 12) {
    safe = safe.split(dbUrl).join('postgresql://[redacted]');
  }
  return safe || 'Unknown database error';
}

function sanitizeErrorMessage(err: unknown): string {
  return formatDbErrorMessage(err);
}

function extractErrorCode(err: unknown): string {
  if (typeof err === 'object' && err !== null) {
    if ('code' in err && (err as { code?: unknown }).code) {
      return String((err as { code?: unknown }).code);
    }
    if ('cause' in err) {
      return extractErrorCode((err as { cause?: unknown }).cause);
    }
  }
  return '';
}

function isPgSqlError(err: unknown): boolean {
  const code = extractErrorCode(err);
  return /^[0-9A-Z]{5}$/.test(code) && code !== 'ETIMEDOUT';
}

export function describeDbErrorHint(err: unknown): string {
  const code = extractErrorCode(err);
  const msg = formatDbErrorMessage(err).toLowerCase();
  if (code === '28P01' || msg.includes('password authentication failed')) {
    return 'Database authentication failed. Verify DATABASE_URL username and password.';
  }
  if (code === '3D000' || (msg.includes('database') && msg.includes('does not exist'))) {
    return 'Database name not found. Verify the database path in DATABASE_URL.';
  }
  if (code === '42703') {
    return 'Database schema is missing expected columns. Re-run database/schema.sql in Neon SQL Editor.';
  }
  if (code === '42P01' || msg.includes('does not exist')) {
    return 'Required database tables are missing. Run database/schema.sql in Neon SQL Editor.';
  }
  if (code === '42501' || msg.includes('permission denied')) {
    return 'Database user lacks required permissions on the tables or schema.';
  }
  if (
    code === 'ENOTFOUND' ||
    code === 'ECONNREFUSED' ||
    code === 'ETIMEDOUT' ||
    msg.includes('fetch failed') ||
    msg.includes('connection error') ||
    msg.includes('tunnel') ||
    msg.includes('502') ||
    msg.includes('503')
  ) {
    return 'Unable to reach the Neon database server. Check DATABASE_URL host, SSL settings, and network access.';
  }
  if (msg.includes('not configured') || msg.includes('invalid')) {
    return 'DATABASE_URL is missing or malformed. Set a valid postgresql:// connection string.';
  }
  return 'Check server logs and verify DATABASE_URL points to a reachable Neon database.';
}

function logDbError(context: string, err: unknown): void {
  const code = extractErrorCode(err);
  console.error(`[neon-db] ${context}${code ? ` (code=${code})` : ''}: ${sanitizeErrorMessage(err)}`);
}

function isUniqueViolation(err: unknown): boolean {
  return extractErrorCode(err) === '23505';
}

function isUuid(value: string | undefined | null): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

function toIsoString(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

function toOptionalIsoString(val: unknown): string | undefined {
  if (!val) return undefined;
  return toIsoString(val);
}

function toOptionalString(val: unknown): string | undefined {
  if (val === null || val === undefined) return undefined;
  const s = String(val);
  return s.length > 0 ? s : undefined;
}

function parseJsonArray<T>(val: unknown): T[] {
  if (Array.isArray(val)) return val as T[];
  if (typeof val === 'string' && val.trim().length > 0) {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function getDatabaseUrl(): string | null {
  let raw = (process.env.DATABASE_URL || '').trim();
  if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
    raw = raw.slice(1, -1).trim();
  }
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (!VALID_PG_PROTOCOLS.has(parsed.protocol)) {
      return null;
    }
    return raw;
  } catch {
    return null;
  }
}

export function isNeonConfigured(): boolean {
  return getDatabaseUrl() !== null;
}

export function getNeonHttpPool(): DbPoolLike {
  const url = getDatabaseUrl();
  if (!url) {
    throw new Error('Neon PostgreSQL DATABASE_URL is not configured or invalid.');
  }
  if (!httpPoolInstance || httpPoolConnectionUrl !== url) {
    const sql = neon(url, { fullResults: true }) as unknown as {
      query: (text: string, params?: unknown[]) => Promise<{ rows?: unknown[]; rowCount?: number | null }>;
    };
    const httpClient: DbClientLike = {
      async query<T = Record<string, unknown>>(text: string, values?: unknown[]): Promise<QueryResultLike<T>> {
        const res = await sql.query(text, values ?? []);
        return {
          rows: Array.isArray(res?.rows) ? (res.rows as T[]) : [],
          rowCount: typeof res?.rowCount === 'number' ? res.rowCount : null,
        };
      },
      release() {},
    };
    httpPoolInstance = {
      query: httpClient.query,
      async connect() {
        return httpClient;
      },
      async end() {},
    };
    httpPoolConnectionUrl = url;
    schemaEnsuredForUrl = null;
    schemaEnsurePromise = null;
  }
  return httpPoolInstance;
}

export function getNeonPool(): DbPoolLike {
  const url = getDatabaseUrl();
  if (!url) {
    throw new Error('Neon PostgreSQL DATABASE_URL is not configured or invalid.');
  }
  if (!poolInstance || poolConnectionUrl !== url) {
    if (poolInstance) {
      void poolInstance.end().catch(() => {});
    }
    poolInstance = new Pool({
      connectionString: url,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    }) as unknown as DbPoolLike;
    poolConnectionUrl = url;
    schemaEnsuredForUrl = null;
    schemaEnsurePromise = null;
  }
  return poolInstance;
}

export async function closeNeonPool(): Promise<void> {
  httpPoolInstance = null;
  httpPoolConnectionUrl = null;
  schemaEnsuredForUrl = null;
  schemaEnsurePromise = null;
  if (poolInstance) {
    const current = poolInstance;
    poolInstance = null;
    poolConnectionUrl = null;
    await current.end().catch(() => {});
  }
}

export async function withTransaction<T>(
  pool: DbPoolLike,
  fn: (client: DbClientLike) => Promise<T>
): Promise<T> {
  const isDefaultHttpPool = pool === httpPoolInstance;
  if (isDefaultHttpPool) {
    // Prefer an interactive WebSocket Pool transaction when available, but fall back automatically
    // to Neon's HTTPS fetch driver if WebSockets are blocked or time out (common on restricted networks/serverless).
    try {
      const wsPool = getNeonPool();
      const wsClient = await wsPool.connect();
      try {
        await wsClient.query('BEGIN');
        const result = await fn(wsClient);
        await wsClient.query('COMMIT');
        return result;
      } catch (err) {
        try {
          await wsClient.query('ROLLBACK');
        } catch {
          // ignore rollback failure if connection is already closed
        }
        throw err;
      } finally {
        wsClient.release();
      }
    } catch (err) {
      if (isPgSqlError(err)) {
        throw err;
      }
      logDbError('WebSocket Pool transaction unavailable; falling back to Neon HTTP driver', err);
      const httpClient = await pool.connect();
      return await fn(httpClient);
    }
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore rollback failure if connection is already closed
    }
    throw err;
  } finally {
    client.release();
  }
}

const BOOTSTRAP_SCHEMA_STATEMENTS: string[] = [
  `CREATE EXTENSION IF NOT EXISTS pgcrypto`,
  `CREATE TABLE IF NOT EXISTS customers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(180) UNIQUE NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    company_name VARCHAR(160),
    phone VARCHAR(50),
    country VARCHAR(100),
    enquiry_count INT NOT NULL DEFAULT 0,
    quotation_count INT NOT NULL DEFAULT 0,
    last_submission_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_customers_email ON customers(email)`,
  `CREATE INDEX IF NOT EXISTS idx_customers_last_submission ON customers(last_submission_at DESC)`,
  `CREATE TABLE IF NOT EXISTS submission_counters (
    year INT PRIMARY KEY,
    rfq_counter INT NOT NULL DEFAULT 0,
    enquiry_counter INT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS enquiries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference_number VARCHAR(32) UNIQUE NOT NULL,
    customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
    enquiry_type VARCHAR(24) NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    company_name VARCHAR(160),
    email VARCHAR(180) NOT NULL,
    phone VARCHAR(50),
    country VARCHAR(100),
    category_id UUID,
    category_name_snapshot VARCHAR(120),
    product_id UUID,
    product_name_snapshot VARCHAR(180),
    service_id UUID,
    service_name_snapshot VARCHAR(180),
    search_term VARCHAR(120),
    message TEXT,
    attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
    status VARCHAR(24) NOT NULL DEFAULT 'NEW',
    assigned_user_id UUID,
    follow_up_date DATE,
    email_status VARCHAR(16) NOT NULL DEFAULT 'QUEUED',
    ack_email_status VARCHAR(16) NOT NULL DEFAULT 'QUEUED',
    idempotency_key VARCHAR(120) UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS customer_id UUID REFERENCES customers(id) ON DELETE SET NULL`,
  `ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS category_name_snapshot VARCHAR(120)`,
  `ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS product_name_snapshot VARCHAR(180)`,
  `ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS service_name_snapshot VARCHAR(180)`,
  `ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb`,
  `ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS ack_email_status VARCHAR(16) NOT NULL DEFAULT 'QUEUED'`,
  `CREATE INDEX IF NOT EXISTS idx_enquiries_created_at ON enquiries(created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_enquiries_status ON enquiries(status)`,
  `CREATE INDEX IF NOT EXISTS idx_enquiries_email ON enquiries(email)`,
  `CREATE TABLE IF NOT EXISTS quotation_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference_number VARCHAR(32) UNIQUE NOT NULL,
    customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
    full_name VARCHAR(120) NOT NULL,
    company_name VARCHAR(160),
    email VARCHAR(180) NOT NULL,
    phone VARCHAR(50),
    country VARCHAR(100),
    additional_requirements TEXT,
    attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
    status VARCHAR(24) NOT NULL DEFAULT 'NEW',
    assigned_user_id UUID,
    follow_up_date DATE,
    email_status VARCHAR(16) NOT NULL DEFAULT 'QUEUED',
    ack_email_status VARCHAR(16) NOT NULL DEFAULT 'QUEUED',
    idempotency_key VARCHAR(120) UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `ALTER TABLE quotation_requests ADD COLUMN IF NOT EXISTS customer_id UUID REFERENCES customers(id) ON DELETE SET NULL`,
  `ALTER TABLE quotation_requests ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb`,
  `ALTER TABLE quotation_requests ADD COLUMN IF NOT EXISTS ack_email_status VARCHAR(16) NOT NULL DEFAULT 'QUEUED'`,
  `CREATE INDEX IF NOT EXISTS idx_quotations_created_at ON quotation_requests(created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_quotations_status ON quotation_requests(status)`,
  `CREATE INDEX IF NOT EXISTS idx_quotations_email ON quotation_requests(email)`,
  `CREATE TABLE IF NOT EXISTS quotation_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    quotation_id UUID NOT NULL REFERENCES quotation_requests(id) ON DELETE CASCADE,
    product_id UUID,
    product_slug_snapshot VARCHAR(160),
    variant_id VARCHAR(80),
    product_name_snapshot VARCHAR(180) NOT NULL,
    category_name_snapshot VARCHAR(120) NOT NULL,
    model_label_snapshot VARCHAR(120),
    model_number_snapshot VARCHAR(120),
    sku_snapshot VARCHAR(120),
    quantity INT NOT NULL CHECK (quantity >= 1)
  )`,
  `ALTER TABLE quotation_items ADD COLUMN IF NOT EXISTS product_slug_snapshot VARCHAR(160)`,
  `ALTER TABLE quotation_items ADD COLUMN IF NOT EXISTS variant_id VARCHAR(80)`,
  `CREATE INDEX IF NOT EXISTS idx_quotation_items_quotation ON quotation_items(quotation_id)`,
  `CREATE TABLE IF NOT EXISTS internal_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entity_type VARCHAR(20) NOT NULL,
    entity_id UUID NOT NULL,
    author_name VARCHAR(120) NOT NULL,
    note_text TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_internal_notes_entity ON internal_notes(entity_type, entity_id)`,
  `CREATE TABLE IF NOT EXISTS status_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entity_type VARCHAR(20) NOT NULL,
    entity_id UUID NOT NULL,
    from_status VARCHAR(24) NOT NULL,
    to_status VARCHAR(24) NOT NULL,
    changed_by VARCHAR(120) NOT NULL,
    note TEXT,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `ALTER TABLE status_history ADD COLUMN IF NOT EXISTS note TEXT`,
  `CREATE INDEX IF NOT EXISTS idx_status_history_entity ON status_history(entity_type, entity_id)`,
  `CREATE TABLE IF NOT EXISTS email_delivery_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    related_type VARCHAR(20) NOT NULL,
    related_id VARCHAR(64) NOT NULL,
    reference_number VARCHAR(32) NOT NULL,
    recipient_role VARCHAR(16) NOT NULL DEFAULT 'INTERNAL',
    dedupe_key VARCHAR(180) UNIQUE,
    recipients TEXT[] NOT NULL,
    cc TEXT[] NOT NULL DEFAULT '{}',
    reply_to VARCHAR(180),
    subject TEXT NOT NULL,
    html_body TEXT NOT NULL,
    status VARCHAR(16) NOT NULL,
    provider_used VARCHAR(32),
    provider_message_id VARCHAR(200),
    error_message TEXT,
    attempts INT NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    sent_at TIMESTAMPTZ
  )`,
  `ALTER TABLE email_delivery_logs ADD COLUMN IF NOT EXISTS recipient_role VARCHAR(16) NOT NULL DEFAULT 'INTERNAL'`,
  `ALTER TABLE email_delivery_logs ADD COLUMN IF NOT EXISTS dedupe_key VARCHAR(180)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_email_logs_dedupe_key ON email_delivery_logs(dedupe_key) WHERE dedupe_key IS NOT NULL`,
  `ALTER TABLE email_delivery_logs ADD COLUMN IF NOT EXISTS provider_message_id VARCHAR(200)`,
  `ALTER TABLE email_delivery_logs ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ`,
  `CREATE INDEX IF NOT EXISTS idx_email_logs_created_at ON email_delivery_logs(created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_email_logs_status ON email_delivery_logs(status)`,
  `CREATE INDEX IF NOT EXISTS idx_email_logs_reference ON email_delivery_logs(reference_number)`,
];

// Columns the application requires on email_delivery_logs. CREATE TABLE IF NOT EXISTS
// cannot heal pre-existing tables that predate these columns, so drift is repaired here.
const EMAIL_LOG_REQUIRED_COLUMNS: Record<string, string> = {
  related_type: 'VARCHAR(20)',
  related_id: 'VARCHAR(64)',
  reference_number: 'VARCHAR(32)',
  recipients: 'TEXT[]',
  cc: "TEXT[] NOT NULL DEFAULT '{}'",
  reply_to: 'VARCHAR(180)',
  html_body: 'TEXT',
  provider_used: 'VARCHAR(32)',
  error_message: 'TEXT',
};

async function ensureEmailDeliveryLogColumns(pool: DbPoolLike): Promise<void> {
  try {
    const res = await pool.query<{ column_name: string; data_type: string; column_default: string | null }>(
      `SELECT column_name, data_type, column_default
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'email_delivery_logs'`
    );
    if (res.rows.length === 0) return; // table absent; full bootstrap creates it
    const byName = new Map(res.rows.map((r) => [r.column_name, r]));
    for (const [col, type] of Object.entries(EMAIL_LOG_REQUIRED_COLUMNS)) {
      if (!byName.has(col)) {
        await pool.query(`ALTER TABLE email_delivery_logs ADD COLUMN IF NOT EXISTS ${col} ${type}`);
      }
    }
    // Legacy deployments may have id as text without a default; inserts rely on gen_random_uuid()
    const idCol = byName.get('id');
    if (idCol && idCol.data_type === 'text' && !idCol.column_default) {
      await pool.query(`ALTER TABLE email_delivery_logs ALTER COLUMN id SET DEFAULT gen_random_uuid()::text`);
    }
  } catch (err) {
    logDbError('ensureEmailDeliveryLogColumns failed', err);
    // Non-fatal: submission queries will surface the real error if the table is truly incompatible
  }
}

async function coreTablesExist(pool: DbPoolLike): Promise<boolean> {
  try {
    const res = await pool.query<Record<string, unknown>>(
      `SELECT
         to_regclass('public.customers') AS customers,
         to_regclass('public.submission_counters') AS counters,
         to_regclass('public.enquiries') AS enquiries,
         to_regclass('public.quotation_requests') AS quotations,
         to_regclass('public.quotation_items') AS quotation_items,
         to_regclass('public.internal_notes') AS internal_notes,
         to_regclass('public.status_history') AS status_history,
         to_regclass('public.email_delivery_logs') AS email_logs`
    );
    const row = res.rows[0];
    if (!row) return false;
    return Boolean(
      row.customers &&
        row.counters &&
        row.enquiries &&
        row.quotations &&
        row.quotation_items &&
        row.internal_notes &&
        row.status_history &&
        row.email_logs
    );
  } catch (err) {
    // Re-throw real connection/auth/missing-database errors so callers receive an honest error instead of masking with DDL attempts
    const code = extractErrorCode(err);
    if (!code || code === '28P01' || code === '3D000' || !isPgSqlError(err)) {
      throw err;
    }
    return false;
  }
}

async function runBootstrapStatements(pool: DbPoolLike): Promise<void> {
  for (const stmt of BOOTSTRAP_SCHEMA_STATEMENTS) {
    if (stmt.startsWith('CREATE EXTENSION')) {
      try {
        await pool.query(stmt);
      } catch (err) {
        const code = extractErrorCode(err);
        if (code === '42501' || code === '0A000' || code === '58P01') {
          // PostgreSQL 13+ and Neon provide gen_random_uuid() natively even if CREATE EXTENSION is restricted
          logDbError('Optional pgcrypto extension unavailable; continuing', err);
          continue;
        }
        throw err;
      }
      continue;
    }
    await pool.query(stmt);
  }
}

export async function ensureSubmissionsSchema(poolOverride?: DbPoolLike): Promise<void> {
  if (poolOverride) {
    await runBootstrapStatements(poolOverride);
    return;
  }

  const url = getDatabaseUrl();
  if (!url) return;
  if (schemaEnsuredForUrl === url) return;
  if (schemaEnsurePromise) return schemaEnsurePromise;

  const pool = getNeonHttpPool();
  schemaEnsurePromise = (async () => {
    try {
      const exists = await coreTablesExist(pool);
      if (!exists) {
        await runBootstrapStatements(pool);
      }
      await ensureEmailDeliveryLogColumns(pool);
      schemaEnsuredForUrl = url;
    } catch (err) {
      logDbError('ensureSubmissionsSchema failed', err);
      throw err;
    } finally {
      schemaEnsurePromise = null;
    }
  })();

  return schemaEnsurePromise;
}

async function resolvePool(poolOverride?: DbPoolLike): Promise<DbPoolLike> {
  if (poolOverride) return poolOverride;
  await ensureSubmissionsSchema();
  return getNeonHttpPool();
}

async function nextReferenceNumber(
  client: DbClientLike,
  kind: 'RFQ' | 'ENQUIRY'
): Promise<string> {
  const year = new Date().getFullYear();
  const column = kind === 'RFQ' ? 'rfq_counter' : 'enquiry_counter';
  const res = await client.query<{ counter: number }>(
    kind === 'RFQ'
      ? `INSERT INTO submission_counters (year, rfq_counter, enquiry_counter, updated_at)
         VALUES ($1, 1, 0, NOW())
         ON CONFLICT (year) DO UPDATE
           SET rfq_counter = submission_counters.rfq_counter + 1,
               updated_at = NOW()
         RETURNING rfq_counter AS counter`
      : `INSERT INTO submission_counters (year, rfq_counter, enquiry_counter, updated_at)
         VALUES ($1, 0, 1, NOW())
         ON CONFLICT (year) DO UPDATE
           SET enquiry_counter = submission_counters.enquiry_counter + 1,
               updated_at = NOW()
         RETURNING enquiry_counter AS counter`,
    [year]
  );
  const seq = String(Number(res.rows[0]?.counter ?? 1)).padStart(6, '0');
  const label = kind === 'RFQ' ? 'MRC-RFQ' : 'MRC-ENQ';
  void column;
  return `${label}-${year}-${seq}`;
}

async function upsertCustomer(
  client: DbClientLike,
  params: {
    email: string;
    fullName: string;
    companyName?: string;
    phone?: string;
    country?: string;
    kind: 'RFQ' | 'ENQUIRY';
  }
): Promise<string> {
  const emailNormalized = params.email.trim().toLowerCase();
  const incEnq = params.kind === 'ENQUIRY' ? 1 : 0;
  const incRfq = params.kind === 'RFQ' ? 1 : 0;
  const res = await client.query<{ id: string }>(
    `INSERT INTO customers (
       email, full_name, company_name, phone, country,
       enquiry_count, quotation_count, last_submission_at, created_at, updated_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW(), NOW())
     ON CONFLICT (email) DO UPDATE SET
       full_name = EXCLUDED.full_name,
       company_name = COALESCE(NULLIF(EXCLUDED.company_name, ''), customers.company_name),
       phone = COALESCE(NULLIF(EXCLUDED.phone, ''), customers.phone),
       country = COALESCE(NULLIF(EXCLUDED.country, ''), customers.country),
       enquiry_count = customers.enquiry_count + EXCLUDED.enquiry_count,
       quotation_count = customers.quotation_count + EXCLUDED.quotation_count,
       last_submission_at = NOW(),
       updated_at = NOW()
     RETURNING id`,
    [
      emailNormalized,
      params.fullName.trim(),
      params.companyName?.trim() || null,
      params.phone?.trim() || null,
      params.country?.trim() || null,
      incEnq,
      incRfq,
    ]
  );
  return String(res.rows[0].id);
}

function mapCustomerRow(row: Record<string, unknown>): CustomerRecord {
  return {
    id: String(row.id),
    email: String(row.email),
    fullName: String(row.full_name),
    companyName: toOptionalString(row.company_name),
    phone: toOptionalString(row.phone),
    country: toOptionalString(row.country),
    enquiryCount: Number(row.enquiry_count ?? 0),
    quotationCount: Number(row.quotation_count ?? 0),
    lastSubmissionAt: toOptionalIsoString(row.last_submission_at),
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

function mapNoteRow(row: Record<string, unknown>): InternalNote {
  return {
    id: String(row.id),
    authorName: String(row.author_name),
    text: String(row.note_text),
    createdAt: toIsoString(row.created_at),
  };
}

function mapHistoryRow(row: Record<string, unknown>): StatusHistoryEntry {
  return {
    id: String(row.id),
    fromStatus: String(row.from_status),
    toStatus: String(row.to_status),
    changedBy: String(row.changed_by),
    note: toOptionalString(row.note),
    changedAt: toIsoString(row.changed_at),
  };
}

function mapEmailLogRow(row: Record<string, unknown>): EmailDeliveryLog {
  const recipients = Array.isArray(row.recipients) ? row.recipients.map(String) : [];
  const cc = Array.isArray(row.cc) ? row.cc.map(String) : [];
  return {
    id: String(row.id),
    relatedType: String(row.related_type) as EmailDeliveryLog['relatedType'],
    relatedId: String(row.related_id),
    referenceNumber: String(row.reference_number),
    recipientRole: (toOptionalString(row.recipient_role) || 'INTERNAL') as EmailDeliveryLog['recipientRole'],
    dedupeKey: toOptionalString(row.dedupe_key),
    to: recipients,
    cc,
    replyTo: toOptionalString(row.reply_to),
    subject: String(row.subject),
    htmlBody: String(row.html_body),
    status: String(row.status) as EmailDeliveryStatus,
    providerUsed: String(row.provider_used || 'unconfigured'),
    providerMessageId: toOptionalString(row.provider_message_id),
    errorMessage: toOptionalString(row.error_message),
    attempts: Number(row.attempts ?? 1),
    createdAt: toIsoString(row.created_at),
    lastAttemptAt: toIsoString(row.last_attempt_at),
    sentAt: toOptionalIsoString(row.sent_at),
  };
}

async function hydrateQuotation(
  client: DbClientLike | DbPoolLike,
  row: Record<string, unknown>
): Promise<QuotationRequest> {
  const id = String(row.id);
  const [itemsRes, notesRes, historyRes] = await Promise.all([
    client.query<Record<string, unknown>>(
      `SELECT * FROM quotation_items WHERE quotation_id = $1 ORDER BY id ASC`,
      [id]
    ),
    client.query<Record<string, unknown>>(
      `SELECT * FROM internal_notes WHERE entity_type = 'QUOTATION' AND entity_id = $1 ORDER BY created_at DESC`,
      [id]
    ),
    client.query<Record<string, unknown>>(
      `SELECT * FROM status_history WHERE entity_type = 'QUOTATION' AND entity_id = $1 ORDER BY changed_at DESC`,
      [id]
    ),
  ]);

  const attachments = parseJsonArray<FormAttachment>(row.attachments);
  const items: QuotationItemSnapshot[] = itemsRes.rows.map((ir) => ({
    id: String(ir.id),
    productId: String(ir.product_id || ''),
    productSlug: String(ir.product_slug_snapshot || ''),
    productName: String(ir.product_name_snapshot),
    categoryName: String(ir.category_name_snapshot),
    variantId: toOptionalString(ir.variant_id),
    modelLabel: toOptionalString(ir.model_label_snapshot),
    modelNumber: toOptionalString(ir.model_number_snapshot),
    sku: toOptionalString(ir.sku_snapshot),
    quantity: Number(ir.quantity),
  }));

  return {
    id,
    referenceNumber: String(row.reference_number),
    customerId: toOptionalString(row.customer_id),
    fullName: String(row.full_name),
    companyName: toOptionalString(row.company_name),
    email: String(row.email),
    phone: toOptionalString(row.phone),
    country: toOptionalString(row.country),
    additionalRequirements: toOptionalString(row.additional_requirements),
    attachments: attachments.length > 0 ? attachments : undefined,
    items,
    status: String(row.status) as QuotationStatus,
    assignedUserId: toOptionalString(row.assigned_user_id),
    followUpDate: toOptionalString(row.follow_up_date),
    internalNotes: notesRes.rows.map(mapNoteRow),
    statusHistory: historyRes.rows.map(mapHistoryRow),
    emailStatus: String(row.email_status) as EmailDeliveryStatus,
    ackEmailStatus: toOptionalString(row.ack_email_status) as EmailDeliveryStatus | undefined,
    idempotencyKey: toOptionalString(row.idempotency_key),
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

async function hydrateEnquiry(
  client: DbClientLike | DbPoolLike,
  row: Record<string, unknown>
): Promise<EnquiryRecord> {
  const id = String(row.id);
  const [notesRes, historyRes] = await Promise.all([
    client.query<Record<string, unknown>>(
      `SELECT * FROM internal_notes WHERE entity_type = 'ENQUIRY' AND entity_id = $1 ORDER BY created_at DESC`,
      [id]
    ),
    client.query<Record<string, unknown>>(
      `SELECT * FROM status_history WHERE entity_type = 'ENQUIRY' AND entity_id = $1 ORDER BY changed_at DESC`,
      [id]
    ),
  ]);

  const attachments = parseJsonArray<FormAttachment>(row.attachments);
  return {
    id,
    referenceNumber: String(row.reference_number),
    customerId: toOptionalString(row.customer_id),
    enquiryType: String(row.enquiry_type) as EnquiryType,
    fullName: String(row.full_name),
    companyName: toOptionalString(row.company_name),
    email: String(row.email),
    phone: toOptionalString(row.phone),
    country: toOptionalString(row.country),
    categoryId: toOptionalString(row.category_id),
    categoryName: toOptionalString(row.category_name_snapshot),
    productId: toOptionalString(row.product_id),
    productName: toOptionalString(row.product_name_snapshot),
    serviceId: toOptionalString(row.service_id),
    serviceName: toOptionalString(row.service_name_snapshot),
    searchTerm: toOptionalString(row.search_term),
    message: String(row.message || ''),
    attachments: attachments.length > 0 ? attachments : undefined,
    status: String(row.status) as EnquiryStatus,
    assignedUserId: toOptionalString(row.assigned_user_id),
    followUpDate: toOptionalString(row.follow_up_date),
    internalNotes: notesRes.rows.map(mapNoteRow),
    statusHistory: historyRes.rows.map(mapHistoryRow),
    emailStatus: String(row.email_status) as EmailDeliveryStatus,
    ackEmailStatus: toOptionalString(row.ack_email_status) as EmailDeliveryStatus | undefined,
    idempotencyKey: toOptionalString(row.idempotency_key),
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

export async function findQuotationByIdempotencyKey(
  idempotencyKey: string,
  poolOverride?: DbPoolLike
): Promise<QuotationRequest | null> {
  try {
    const pool = await resolvePool(poolOverride);
    const res = await pool.query<Record<string, unknown>>(
      `SELECT * FROM quotation_requests WHERE idempotency_key = $1 LIMIT 1`,
      [idempotencyKey]
    );
    if (!res.rows[0]) return null;
    return await hydrateQuotation(pool, res.rows[0]);
  } catch (err) {
    logDbError('findQuotationByIdempotencyKey failed', err);
    throw new Error('Unable to verify quotation submission.', { cause: err });
  }
}

export async function findEnquiryByIdempotencyKey(
  idempotencyKey: string,
  poolOverride?: DbPoolLike
): Promise<EnquiryRecord | null> {
  try {
    const pool = await resolvePool(poolOverride);
    const res = await pool.query<Record<string, unknown>>(
      `SELECT * FROM enquiries WHERE idempotency_key = $1 LIMIT 1`,
      [idempotencyKey]
    );
    if (!res.rows[0]) return null;
    return await hydrateEnquiry(pool, res.rows[0]);
  } catch (err) {
    logDbError('findEnquiryByIdempotencyKey failed', err);
    throw new Error('Unable to verify enquiry submission.', { cause: err });
  }
}

export interface CreateQuotationInput {
  fullName: string;
  companyName?: string;
  email: string;
  phone?: string;
  country?: string;
  additionalRequirements?: string;
  attachments: FormAttachment[];
  idempotencyKey?: string;
  items: Array<{
    productId: string;
    productSlug: string;
    productName: string;
    categoryName: string;
    variantId?: string;
    modelLabel?: string;
    modelNumber?: string;
    sku?: string;
    quantity: number;
  }>;
}

export async function createQuotationInNeon(
  input: CreateQuotationInput,
  poolOverride?: DbPoolLike
): Promise<{ quotation: QuotationRequest; duplicate: boolean }> {
  const pool = await resolvePool(poolOverride);
  try {
    return await withTransaction(pool, async (client) => {
      if (input.idempotencyKey) {
        const existing = await client.query<Record<string, unknown>>(
          `SELECT * FROM quotation_requests WHERE idempotency_key = $1 LIMIT 1`,
          [input.idempotencyKey]
        );
        if (existing.rows[0]) {
          return { quotation: await hydrateQuotation(client, existing.rows[0]), duplicate: true };
        }
      }

      const customerId = await upsertCustomer(client, {
        email: input.email,
        fullName: input.fullName,
        companyName: input.companyName,
        phone: input.phone,
        country: input.country,
        kind: 'RFQ',
      });

      const referenceNumber = await nextReferenceNumber(client, 'RFQ');
      const insertRes = await client.query<Record<string, unknown>>(
        `INSERT INTO quotation_requests (
           reference_number, customer_id, full_name, company_name, email, phone, country,
           additional_requirements, attachments, status, email_status, ack_email_status,
           idempotency_key, created_at, updated_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,'NEW','QUEUED','QUEUED',$10,NOW(),NOW())
         RETURNING *`,
        [
          referenceNumber,
          customerId,
          input.fullName.trim(),
          input.companyName?.trim() || null,
          input.email.trim().toLowerCase(),
          input.phone?.trim() || null,
          input.country?.trim() || null,
          input.additionalRequirements?.trim() || null,
          JSON.stringify(input.attachments || []),
          input.idempotencyKey || null,
        ]
      );
      const qRow = insertRes.rows[0];
      const quotationId = String(qRow.id);

      for (const item of input.items) {
        await client.query(
          `INSERT INTO quotation_items (
             quotation_id, product_id, product_slug_snapshot, variant_id,
             product_name_snapshot, category_name_snapshot, model_label_snapshot,
             model_number_snapshot, sku_snapshot, quantity
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [
            quotationId,
            isUuid(item.productId) ? item.productId : null,
            item.productSlug || null,
            item.variantId || null,
            item.productName,
            item.categoryName,
            item.modelLabel || null,
            item.modelNumber || null,
            item.sku || null,
            item.quantity,
          ]
        );
      }

      await client.query(
        `INSERT INTO status_history (entity_type, entity_id, from_status, to_status, changed_by, note, changed_at)
         VALUES ('QUOTATION', $1, 'NONE', 'NEW', 'Customer Portal', 'Quotation request submitted online.', NOW())`,
        [quotationId]
      );

      return { quotation: await hydrateQuotation(client, qRow), duplicate: false };
    });
  } catch (err) {
    if (input.idempotencyKey && isUniqueViolation(err)) {
      const existing = await findQuotationByIdempotencyKey(input.idempotencyKey, poolOverride);
      if (existing) return { quotation: existing, duplicate: true };
    }
    logDbError('createQuotationInNeon failed', err);
    throw new Error('Unable to save quotation request to the database.', { cause: err });
  }
}

export interface CreateEnquiryInput {
  enquiryType: EnquiryType;
  fullName: string;
  companyName?: string;
  email: string;
  phone?: string;
  country?: string;
  categoryId?: string;
  categoryName?: string;
  productId?: string;
  productName?: string;
  serviceId?: string;
  serviceName?: string;
  searchTerm?: string;
  message: string;
  attachments: FormAttachment[];
  idempotencyKey?: string;
}

export async function createEnquiryInNeon(
  input: CreateEnquiryInput,
  poolOverride?: DbPoolLike
): Promise<{ enquiry: EnquiryRecord; duplicate: boolean }> {
  const pool = await resolvePool(poolOverride);
  try {
    return await withTransaction(pool, async (client) => {
      if (input.idempotencyKey) {
        const existing = await client.query<Record<string, unknown>>(
          `SELECT * FROM enquiries WHERE idempotency_key = $1 LIMIT 1`,
          [input.idempotencyKey]
        );
        if (existing.rows[0]) {
          return { enquiry: await hydrateEnquiry(client, existing.rows[0]), duplicate: true };
        }
      }

      const customerId = await upsertCustomer(client, {
        email: input.email,
        fullName: input.fullName,
        companyName: input.companyName,
        phone: input.phone,
        country: input.country,
        kind: 'ENQUIRY',
      });

      const referenceNumber = await nextReferenceNumber(client, 'ENQUIRY');
      const insertRes = await client.query<Record<string, unknown>>(
        `INSERT INTO enquiries (
           reference_number, customer_id, enquiry_type, full_name, company_name, email, phone, country,
           category_id, category_name_snapshot, product_id, product_name_snapshot,
           service_id, service_name_snapshot, search_term, message, attachments,
           status, email_status, ack_email_status, idempotency_key, created_at, updated_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,'NEW','QUEUED','QUEUED',$18,NOW(),NOW())
         RETURNING *`,
        [
          referenceNumber,
          customerId,
          input.enquiryType,
          input.fullName.trim(),
          input.companyName?.trim() || null,
          input.email.trim().toLowerCase(),
          input.phone?.trim() || null,
          input.country?.trim() || null,
          isUuid(input.categoryId) ? input.categoryId : null,
          input.categoryName || null,
          isUuid(input.productId) ? input.productId : null,
          input.productName || null,
          isUuid(input.serviceId) ? input.serviceId : null,
          input.serviceName || null,
          input.searchTerm || null,
          input.message,
          JSON.stringify(input.attachments || []),
          input.idempotencyKey || null,
        ]
      );
      const eRow = insertRes.rows[0];
      const enquiryId = String(eRow.id);

      await client.query(
        `INSERT INTO status_history (entity_type, entity_id, from_status, to_status, changed_by, note, changed_at)
         VALUES ('ENQUIRY', $1, 'NONE', 'NEW', 'Customer Portal', 'Enquiry submitted online.', NOW())`,
        [enquiryId]
      );

      return { enquiry: await hydrateEnquiry(client, eRow), duplicate: false };
    });
  } catch (err) {
    if (input.idempotencyKey && isUniqueViolation(err)) {
      const existing = await findEnquiryByIdempotencyKey(input.idempotencyKey, poolOverride);
      if (existing) return { enquiry: existing, duplicate: true };
    }
    logDbError('createEnquiryInNeon failed', err);
    throw new Error('Unable to save enquiry to the database.', { cause: err });
  }
}

export async function reserveEmailLogInNeon(
  log: Omit<EmailDeliveryLog, 'id' | 'status' | 'providerUsed' | 'attempts' | 'createdAt' | 'lastAttemptAt'>,
  poolOverride?: DbPoolLike
): Promise<{ reserved: boolean; log: EmailDeliveryLog | null }> {
  const pool = await resolvePool(poolOverride);
  try {
    // Check dedupe_key first so this works with BOTH full UNIQUE constraints and partial unique indexes
    // (avoids PostgreSQL 42P10 when dedupe_key was migrated via ALTER TABLE + partial index).
    if (log.dedupeKey) {
      const existing = await pool.query<Record<string, unknown>>(
        `SELECT * FROM email_delivery_logs WHERE dedupe_key = $1 LIMIT 1`,
        [log.dedupeKey]
      );
      if (existing.rows[0]) {
        return { reserved: false, log: mapEmailLogRow(existing.rows[0]) };
      }
    }

    const res = await pool.query<Record<string, unknown>>(
      `INSERT INTO email_delivery_logs (
         related_type, related_id, reference_number, recipient_role, dedupe_key,
         recipients, cc, reply_to, subject, html_body, status, provider_used,
         attempts, created_at, last_attempt_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'QUEUED','pending',0,NOW(),NOW())
       RETURNING *`,
      [
        log.relatedType,
        log.relatedId,
        log.referenceNumber,
        log.recipientRole || 'INTERNAL',
        log.dedupeKey || null,
        log.to,
        log.cc || [],
        log.replyTo || null,
        log.subject,
        log.htmlBody,
      ]
    );
    if (res.rows[0]) {
      return { reserved: true, log: mapEmailLogRow(res.rows[0]) };
    }
    return { reserved: false, log: null };
  } catch (err) {
    if (log.dedupeKey && isUniqueViolation(err)) {
      const existing = await pool.query<Record<string, unknown>>(
        `SELECT * FROM email_delivery_logs WHERE dedupe_key = $1 LIMIT 1`,
        [log.dedupeKey]
      );
      if (existing.rows[0]) {
        return { reserved: false, log: mapEmailLogRow(existing.rows[0]) };
      }
      return { reserved: false, log: null };
    }
    logDbError('reserveEmailLogInNeon failed', err);
    throw new Error('Unable to record email notification log.', { cause: err });
  }
}

export async function updateEmailLogResultInNeon(
  params: {
    logId: string;
    relatedType: EmailDeliveryLog['relatedType'];
    relatedId: string;
    recipientRole?: EmailDeliveryLog['recipientRole'];
    status: EmailDeliveryStatus;
    providerUsed: string;
    providerMessageId?: string;
    errorMessage?: string;
    attemptsUsed: number;
  },
  poolOverride?: DbPoolLike
): Promise<EmailDeliveryLog | null> {
  const pool = await resolvePool(poolOverride);
  try {
    return await withTransaction(pool, async (client) => {
      const res = await client.query<Record<string, unknown>>(
        `UPDATE email_delivery_logs
         SET status = $2,
             provider_used = $3,
             provider_message_id = COALESCE($4, provider_message_id),
             error_message = $5,
             attempts = attempts + $6,
             last_attempt_at = NOW(),
             sent_at = CASE WHEN $2::varchar = 'SENT' THEN NOW() ELSE sent_at END
         WHERE id = $1
         RETURNING *`,
        [
          params.logId,
          params.status,
          params.providerUsed,
          params.providerMessageId || null,
          params.errorMessage || null,
          Math.max(1, params.attemptsUsed),
        ]
      );
      const updated = res.rows[0] ? mapEmailLogRow(res.rows[0]) : null;

      if (params.relatedType === 'QUOTATION' && isUuid(params.relatedId)) {
        const col = params.recipientRole === 'CUSTOMER' ? 'ack_email_status' : 'email_status';
        await client.query(
          `UPDATE quotation_requests SET ${col} = $2, updated_at = NOW() WHERE id = $1`,
          [params.relatedId, params.status]
        );
      } else if (params.relatedType === 'ENQUIRY' && isUuid(params.relatedId)) {
        const col = params.recipientRole === 'CUSTOMER' ? 'ack_email_status' : 'email_status';
        await client.query(
          `UPDATE enquiries SET ${col} = $2, updated_at = NOW() WHERE id = $1`,
          [params.relatedId, params.status]
        );
      }

      return updated;
    });
  } catch (err) {
    logDbError('updateEmailLogResultInNeon failed', err);
    throw new Error('Unable to update email delivery status.', { cause: err });
  }
}

export async function listEnquiriesFromNeon(
  filters?: { type?: string; status?: string; search?: string },
  poolOverride?: DbPoolLike
): Promise<EnquiryRecord[]> {
  const pool = await resolvePool(poolOverride);
  try {
    const clauses: string[] = [];
    const values: unknown[] = [];

    if (filters?.type && filters.type !== 'ALL') {
      values.push(filters.type);
      clauses.push(`enquiry_type = $${values.length}`);
    }
    if (filters?.status && filters.status !== 'ALL') {
      values.push(filters.status);
      clauses.push(`status = $${values.length}`);
    }
    if (filters?.search && filters.search.trim().length > 0) {
      values.push(`%${filters.search.trim()}%`);
      const p = `$${values.length}`;
      clauses.push(
        `(reference_number ILIKE ${p} OR full_name ILIKE ${p} OR COALESCE(company_name,'') ILIKE ${p} OR email ILIKE ${p} OR COALESCE(product_name_snapshot,'') ILIKE ${p} OR COALESCE(service_name_snapshot,'') ILIKE ${p} OR COALESCE(message,'') ILIKE ${p})`
      );
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const res = await pool.query<Record<string, unknown>>(
      `SELECT * FROM enquiries ${where} ORDER BY created_at DESC LIMIT 500`,
      values
    );
    return await Promise.all(res.rows.map((r) => hydrateEnquiry(pool, r)));
  } catch (err) {
    logDbError('listEnquiriesFromNeon failed', err);
    throw new Error('Unable to retrieve enquiries.', { cause: err });
  }
}

export async function listQuotationsFromNeon(
  filters?: { status?: string; search?: string },
  poolOverride?: DbPoolLike
): Promise<QuotationRequest[]> {
  const pool = await resolvePool(poolOverride);
  try {
    const clauses: string[] = [];
    const values: unknown[] = [];

    if (filters?.status && filters.status !== 'ALL') {
      values.push(filters.status);
      clauses.push(`status = $${values.length}`);
    }
    if (filters?.search && filters.search.trim().length > 0) {
      values.push(`%${filters.search.trim()}%`);
      const p = `$${values.length}`;
      clauses.push(
        `(reference_number ILIKE ${p} OR full_name ILIKE ${p} OR COALESCE(company_name,'') ILIKE ${p} OR email ILIKE ${p} OR EXISTS (SELECT 1 FROM quotation_items qi WHERE qi.quotation_id = quotation_requests.id AND qi.product_name_snapshot ILIKE ${p}))`
      );
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const res = await pool.query<Record<string, unknown>>(
      `SELECT * FROM quotation_requests ${where} ORDER BY created_at DESC LIMIT 500`,
      values
    );
    return await Promise.all(res.rows.map((r) => hydrateQuotation(pool, r)));
  } catch (err) {
    logDbError('listQuotationsFromNeon failed', err);
    throw new Error('Unable to retrieve quotations.', { cause: err });
  }
}

export async function listCustomersFromNeon(
  search?: string,
  poolOverride?: DbPoolLike
): Promise<CustomerRecord[]> {
  const pool = await resolvePool(poolOverride);
  try {
    const hasSearch = Boolean(search && search.trim().length > 0);
    const res = await pool.query<Record<string, unknown>>(
      hasSearch
        ? `SELECT * FROM customers
           WHERE email ILIKE $1 OR full_name ILIKE $1 OR COALESCE(company_name,'') ILIKE $1 OR COALESCE(phone,'') ILIKE $1
           ORDER BY COALESCE(last_submission_at, updated_at) DESC
           LIMIT 500`
        : `SELECT * FROM customers
           ORDER BY COALESCE(last_submission_at, updated_at) DESC
           LIMIT 500`,
      hasSearch ? [`%${search!.trim()}%`] : []
    );
    return res.rows.map(mapCustomerRow);
  } catch (err) {
    logDbError('listCustomersFromNeon failed', err);
    throw new Error('Unable to retrieve customer records.', { cause: err });
  }
}

export async function listEmailLogsFromNeon(poolOverride?: DbPoolLike): Promise<EmailDeliveryLog[]> {
  const pool = await resolvePool(poolOverride);
  try {
    const res = await pool.query<Record<string, unknown>>(
      `SELECT * FROM email_delivery_logs ORDER BY created_at DESC LIMIT 500`
    );
    return res.rows.map(mapEmailLogRow);
  } catch (err) {
    logDbError('listEmailLogsFromNeon failed', err);
    throw new Error('Unable to retrieve email delivery logs.', { cause: err });
  }
}

export async function getEmailLogByIdFromNeon(
  id: string,
  poolOverride?: DbPoolLike
): Promise<EmailDeliveryLog | null> {
  if (!isUuid(id)) return null;
  const pool = await resolvePool(poolOverride);
  try {
    const res = await pool.query<Record<string, unknown>>(
      `SELECT * FROM email_delivery_logs WHERE id = $1 LIMIT 1`,
      [id]
    );
    return res.rows[0] ? mapEmailLogRow(res.rows[0]) : null;
  } catch (err) {
    logDbError('getEmailLogByIdFromNeon failed', err);
    throw new Error('Unable to retrieve email delivery log.', { cause: err });
  }
}

export async function findAttachmentInNeon(
  storedName: string,
  poolOverride?: DbPoolLike
): Promise<FormAttachment | null> {
  const pool = await resolvePool(poolOverride);
  try {
    const pattern = JSON.stringify([{ storedName }]);
    const [enqRes, qRes] = await Promise.all([
      pool.query<{ attachments: unknown }>(
        `SELECT attachments FROM enquiries WHERE attachments @> $1::jsonb LIMIT 1`,
        [pattern]
      ),
      pool.query<{ attachments: unknown }>(
        `SELECT attachments FROM quotation_requests WHERE attachments @> $1::jsonb LIMIT 1`,
        [pattern]
      ),
    ]);
    for (const row of [...enqRes.rows, ...qRes.rows]) {
      const match = parseJsonArray<FormAttachment>(row.attachments).find((a) => a.storedName === storedName);
      if (match) return match;
    }
    return null;
  } catch (err) {
    logDbError('findAttachmentInNeon failed', err);
    return null;
  }
}

export async function getSubmissionAttachmentsFromNeon(
  relatedType: 'ENQUIRY' | 'QUOTATION' | 'TEST',
  relatedId: string,
  poolOverride?: DbPoolLike
): Promise<FormAttachment[]> {
  if (relatedType === 'TEST' || !isUuid(relatedId)) return [];
  const pool = await resolvePool(poolOverride);
  try {
    const table = relatedType === 'ENQUIRY' ? 'enquiries' : 'quotation_requests';
    const res = await pool.query<{ attachments: unknown }>(
      `SELECT attachments FROM ${table} WHERE id = $1 LIMIT 1`,
      [relatedId]
    );
    return parseJsonArray<FormAttachment>(res.rows[0]?.attachments);
  } catch (err) {
    logDbError('getSubmissionAttachmentsFromNeon failed', err);
    return [];
  }
}

export async function updateEnquiryInNeon(
  id: string,
  patch: {
    status?: EnquiryStatus;
    assignedUserId?: string;
    followUpDate?: string;
    noteText?: string;
  },
  actorName: string,
  poolOverride?: DbPoolLike
): Promise<EnquiryRecord | null> {
  if (!isUuid(id)) return null;
  const pool = await resolvePool(poolOverride);
  try {
    return await withTransaction(pool, async (client) => {
      const existing = await client.query<Record<string, unknown>>(
        `SELECT * FROM enquiries WHERE id = $1 LIMIT 1`,
        [id]
      );
      if (!existing.rows[0]) return null;
      const currentStatus = String(existing.rows[0].status);

      const nextStatus = patch.status || currentStatus;
      const nextAssigned =
        patch.assignedUserId !== undefined
          ? isUuid(patch.assignedUserId)
            ? patch.assignedUserId
            : null
          : existing.rows[0].assigned_user_id;
      const nextFollowUp =
        patch.followUpDate !== undefined ? patch.followUpDate || null : existing.rows[0].follow_up_date;

      const updated = await client.query<Record<string, unknown>>(
        `UPDATE enquiries
         SET status = $2,
             assigned_user_id = $3,
             follow_up_date = $4,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [id, nextStatus, nextAssigned, nextFollowUp]
      );

      if (patch.status && patch.status !== currentStatus) {
        await client.query(
          `INSERT INTO status_history (entity_type, entity_id, from_status, to_status, changed_by, changed_at)
           VALUES ('ENQUIRY', $1, $2, $3, $4, NOW())`,
          [id, currentStatus, patch.status, actorName]
        );
      }
      if (patch.noteText) {
        await client.query(
          `INSERT INTO internal_notes (entity_type, entity_id, author_name, note_text, created_at)
           VALUES ('ENQUIRY', $1, $2, $3, NOW())`,
          [id, actorName, patch.noteText]
        );
      }
      return await hydrateEnquiry(client, updated.rows[0]);
    });
  } catch (err) {
    logDbError('updateEnquiryInNeon failed', err);
    throw new Error('Unable to update enquiry record.', { cause: err });
  }
}

export async function updateQuotationInNeon(
  id: string,
  patch: {
    status?: QuotationStatus;
    assignedUserId?: string;
    followUpDate?: string;
    noteText?: string;
  },
  actorName: string,
  poolOverride?: DbPoolLike
): Promise<QuotationRequest | null> {
  if (!isUuid(id)) return null;
  const pool = await resolvePool(poolOverride);
  try {
    return await withTransaction(pool, async (client) => {
      const existing = await client.query<Record<string, unknown>>(
        `SELECT * FROM quotation_requests WHERE id = $1 LIMIT 1`,
        [id]
      );
      if (!existing.rows[0]) return null;
      const currentStatus = String(existing.rows[0].status);

      const nextStatus = patch.status || currentStatus;
      const nextAssigned =
        patch.assignedUserId !== undefined
          ? isUuid(patch.assignedUserId)
            ? patch.assignedUserId
            : null
          : existing.rows[0].assigned_user_id;
      const nextFollowUp =
        patch.followUpDate !== undefined ? patch.followUpDate || null : existing.rows[0].follow_up_date;

      const updated = await client.query<Record<string, unknown>>(
        `UPDATE quotation_requests
         SET status = $2,
             assigned_user_id = $3,
             follow_up_date = $4,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [id, nextStatus, nextAssigned, nextFollowUp]
      );

      if (patch.status && patch.status !== currentStatus) {
        await client.query(
          `INSERT INTO status_history (entity_type, entity_id, from_status, to_status, changed_by, changed_at)
           VALUES ('QUOTATION', $1, $2, $3, $4, NOW())`,
          [id, currentStatus, patch.status, actorName]
        );
      }
      if (patch.noteText) {
        await client.query(
          `INSERT INTO internal_notes (entity_type, entity_id, author_name, note_text, created_at)
           VALUES ('QUOTATION', $1, $2, $3, NOW())`,
          [id, actorName, patch.noteText]
        );
      }
      return await hydrateQuotation(client, updated.rows[0]);
    });
  } catch (err) {
    logDbError('updateQuotationInNeon failed', err);
    throw new Error('Unable to update quotation record.', { cause: err });
  }
}
