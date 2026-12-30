import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import type { EmailSettings } from '../shared/types.ts';
import {
  buildEmailDedupeKey,
  buildEnquiryAcknowledgementEmailLog,
  buildQuotationAcknowledgementEmailLog,
  dispatchEmail,
  resolveActiveProvider,
  resolveSmtpConfig,
  type SmtpSenderLike,
} from '../server/email.ts';
import {
  getDatabaseUrl,
  isNeonConfigured,
  listCustomersFromNeon,
  listEmailLogsFromNeon,
  listEnquiriesFromNeon,
  listQuotationsFromNeon,
  reserveEmailLogInNeon,
  withTransaction,
  type DbClientLike,
  type DbPoolLike,
  type QueryResultLike,
} from '../server/neonDb.ts';
import { processEnquirySubmission, processRfqSubmission } from '../server/submissions.ts';
import { store } from '../server/store.ts';

function makeEmailSettings(overrides?: Partial<EmailSettings>): EmailSettings {
  return {
    provider: 'smtp',
    fromName: 'MRC International',
    fromEmail: 'no-reply@mrcint.com',
    routing: {
      GENERAL: {
        to: ['admin@mrcint.com'],
        cc: [],
        subjectTemplate: 'General Enquiry {{referenceNumber}} - {{companyOrName}}',
        sendAcknowledgement: true,
        acknowledgementSubject: 'Thank You For Your Enquiry | {{referenceNumber}}',
      },
      PRODUCT: {
        to: ['sales@mrcint.com'],
        cc: [],
        subjectTemplate: 'Product Enquiry {{referenceNumber}} - {{productName}}',
        sendAcknowledgement: true,
        acknowledgementSubject: 'Product Enquiry Received | {{referenceNumber}}',
      },
      SERVICE: {
        to: ['service@mrcint.com'],
        cc: [],
        subjectTemplate: 'Service Enquiry {{referenceNumber}} - {{serviceName}}',
        sendAcknowledgement: true,
        acknowledgementSubject: 'Service Enquiry Received | {{referenceNumber}}',
      },
      QUOTATION: {
        to: ['quotes@mrcint.com'],
        cc: ['ops@mrcint.com'],
        subjectTemplate: 'New RFQ {{referenceNumber}} - {{companyOrName}}',
        sendAcknowledgement: true,
        acknowledgementSubject: 'Thank You For Your RFQ | {{referenceNumber}}',
      },
    },
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

interface MockState {
  customers: Array<Record<string, unknown>>;
  counters: Map<number, { rfq_counter: number; enquiry_counter: number }>;
  enquiries: Array<Record<string, unknown>>;
  quotations: Array<Record<string, unknown>>;
  quotationItems: Array<Record<string, unknown>>;
  statusHistory: Array<Record<string, unknown>>;
  internalNotes: Array<Record<string, unknown>>;
  emailLogs: Array<Record<string, unknown>>;
}

function createMockNeonPool(): { pool: DbPoolLike; state: MockState; txEvents: string[] } {
  const state: MockState = {
    customers: [],
    counters: new Map(),
    enquiries: [],
    quotations: [],
    quotationItems: [],
    statusHistory: [],
    internalNotes: [],
    emailLogs: [],
  };
  const txEvents: string[] = [];

  function cloneState(): MockState {
    return structuredClone(state);
  }

  function restoreState(snapshot: MockState) {
    state.customers = snapshot.customers;
    state.counters = snapshot.counters;
    state.enquiries = snapshot.enquiries;
    state.quotations = snapshot.quotations;
    state.quotationItems = snapshot.quotationItems;
    state.statusHistory = snapshot.statusHistory;
    state.internalNotes = snapshot.internalNotes;
    state.emailLogs = snapshot.emailLogs;
  }

  async function runQuery(text: string, values: unknown[] = []): Promise<QueryResultLike> {
    const sql = text.replace(/\s+/g, ' ').trim();
    const now = new Date().toISOString();

    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
      txEvents.push(sql);
      return { rows: [] };
    }

    if (sql.startsWith('SELECT * FROM quotation_requests WHERE idempotency_key = $1')) {
      const row = state.quotations.find((q) => q.idempotency_key === values[0]);
      return { rows: row ? [structuredClone(row)] : [] };
    }

    if (sql.startsWith('SELECT * FROM enquiries WHERE idempotency_key = $1')) {
      const row = state.enquiries.find((e) => e.idempotency_key === values[0]);
      return { rows: row ? [structuredClone(row)] : [] };
    }

    if (sql.startsWith('INSERT INTO customers')) {
      const [email, fullName, companyName, phone, country, incEnq, incRfq] = values;
      let existing = state.customers.find((c) => c.email === email);
      if (existing) {
        existing.full_name = fullName;
        if (companyName) existing.company_name = companyName;
        if (phone) existing.phone = phone;
        if (country) existing.country = country;
        existing.enquiry_count = Number(existing.enquiry_count) + Number(incEnq);
        existing.quotation_count = Number(existing.quotation_count) + Number(incRfq);
        existing.last_submission_at = now;
        existing.updated_at = now;
      } else {
        existing = {
          id: crypto.randomUUID(),
          email,
          full_name: fullName,
          company_name: companyName,
          phone,
          country,
          enquiry_count: Number(incEnq),
          quotation_count: Number(incRfq),
          last_submission_at: now,
          created_at: now,
          updated_at: now,
        };
        state.customers.push(existing);
      }
      return { rows: [{ id: existing.id }] };
    }

    if (sql.startsWith('INSERT INTO submission_counters')) {
      const year = Number(values[0]);
      const cur = state.counters.get(year) ?? { rfq_counter: 0, enquiry_counter: 0 };
      if (sql.includes('RETURNING rfq_counter')) {
        cur.rfq_counter += 1;
        state.counters.set(year, cur);
        return { rows: [{ counter: cur.rfq_counter }] };
      }
      cur.enquiry_counter += 1;
      state.counters.set(year, cur);
      return { rows: [{ counter: cur.enquiry_counter }] };
    }

    if (sql.startsWith('INSERT INTO quotation_requests')) {
      const [
        referenceNumber,
        customerId,
        fullName,
        companyName,
        email,
        phone,
        country,
        additionalRequirements,
        attachmentsJson,
        idempotencyKey,
      ] = values;
      if (idempotencyKey && state.quotations.some((q) => q.idempotency_key === idempotencyKey)) {
        const err = new Error('duplicate key value violates unique constraint') as Error & { code: string };
        err.code = '23505';
        throw err;
      }
      const row = {
        id: crypto.randomUUID(),
        reference_number: referenceNumber,
        customer_id: customerId,
        full_name: fullName,
        company_name: companyName,
        email,
        phone,
        country,
        additional_requirements: additionalRequirements,
        attachments: JSON.parse(String(attachmentsJson || '[]')),
        status: 'NEW',
        assigned_user_id: null,
        follow_up_date: null,
        email_status: 'QUEUED',
        ack_email_status: 'QUEUED',
        idempotency_key: idempotencyKey,
        created_at: now,
        updated_at: now,
      };
      state.quotations.unshift(row);
      return { rows: [structuredClone(row)] };
    }

    if (sql.startsWith('INSERT INTO quotation_items')) {
      const [
        quotationId,
        productId,
        productSlug,
        variantId,
        productName,
        categoryName,
        modelLabel,
        modelNumber,
        sku,
        quantity,
      ] = values;
      const row = {
        id: crypto.randomUUID(),
        quotation_id: quotationId,
        product_id: productId,
        product_slug_snapshot: productSlug,
        variant_id: variantId,
        product_name_snapshot: productName,
        category_name_snapshot: categoryName,
        model_label_snapshot: modelLabel,
        model_number_snapshot: modelNumber,
        sku_snapshot: sku,
        quantity,
      };
      state.quotationItems.push(row);
      return { rows: [row] };
    }

    if (sql.startsWith('INSERT INTO enquiries')) {
      const [
        referenceNumber,
        customerId,
        enquiryType,
        fullName,
        companyName,
        email,
        phone,
        country,
        categoryId,
        categoryName,
        productId,
        productName,
        serviceId,
        serviceName,
        searchTerm,
        message,
        attachmentsJson,
        idempotencyKey,
      ] = values;
      if (idempotencyKey && state.enquiries.some((e) => e.idempotency_key === idempotencyKey)) {
        const err = new Error('duplicate key value violates unique constraint') as Error & { code: string };
        err.code = '23505';
        throw err;
      }
      const row = {
        id: crypto.randomUUID(),
        reference_number: referenceNumber,
        customer_id: customerId,
        enquiry_type: enquiryType,
        full_name: fullName,
        company_name: companyName,
        email,
        phone,
        country,
        category_id: categoryId,
        category_name_snapshot: categoryName,
        product_id: productId,
        product_name_snapshot: productName,
        service_id: serviceId,
        service_name_snapshot: serviceName,
        search_term: searchTerm,
        message,
        attachments: JSON.parse(String(attachmentsJson || '[]')),
        status: 'NEW',
        assigned_user_id: null,
        follow_up_date: null,
        email_status: 'QUEUED',
        ack_email_status: 'QUEUED',
        idempotency_key: idempotencyKey,
        created_at: now,
        updated_at: now,
      };
      state.enquiries.unshift(row);
      return { rows: [structuredClone(row)] };
    }

    if (sql.startsWith('INSERT INTO status_history')) {
      const isInit = sql.includes("'Customer Portal'");
      const row = isInit
        ? {
            id: crypto.randomUUID(),
            entity_type: sql.includes("'QUOTATION'") ? 'QUOTATION' : 'ENQUIRY',
            entity_id: values[0],
            from_status: 'NONE',
            to_status: 'NEW',
            changed_by: 'Customer Portal',
            note: 'Submitted online.',
            changed_at: now,
          }
        : {
            id: crypto.randomUUID(),
            entity_type: sql.includes("'QUOTATION'") ? 'QUOTATION' : 'ENQUIRY',
            entity_id: values[0],
            from_status: values[1],
            to_status: values[2],
            changed_by: values[3],
            note: null,
            changed_at: now,
          };
      state.statusHistory.unshift(row);
      return { rows: [row] };
    }

    if (sql.startsWith('INSERT INTO email_delivery_logs')) {
      const [
        relatedType,
        relatedId,
        referenceNumber,
        recipientRole,
        dedupeKey,
        recipients,
        cc,
        replyTo,
        subject,
        htmlBody,
      ] = values;
      if (dedupeKey && state.emailLogs.some((l) => l.dedupe_key === dedupeKey)) {
        return { rows: [] };
      }
      const row = {
        id: crypto.randomUUID(),
        related_type: relatedType,
        related_id: relatedId,
        reference_number: referenceNumber,
        recipient_role: recipientRole,
        dedupe_key: dedupeKey,
        recipients,
        cc,
        reply_to: replyTo,
        subject,
        html_body: htmlBody,
        status: 'QUEUED',
        provider_used: 'pending',
        provider_message_id: null,
        error_message: null,
        attempts: 0,
        created_at: now,
        last_attempt_at: now,
        sent_at: null,
      };
      state.emailLogs.unshift(row);
      return { rows: [structuredClone(row)] };
    }

    if (sql.startsWith('SELECT * FROM email_delivery_logs WHERE dedupe_key = $1')) {
      const row = state.emailLogs.find((l) => l.dedupe_key === values[0]);
      return { rows: row ? [structuredClone(row)] : [] };
    }

    if (sql.startsWith('UPDATE email_delivery_logs SET status = $2')) {
      const [logId, status, providerUsed, providerMessageId, errorMessage, attemptsAdd] = values;
      const row = state.emailLogs.find((l) => l.id === logId);
      if (!row) return { rows: [] };
      row.status = status;
      row.provider_used = providerUsed;
      if (providerMessageId) row.provider_message_id = providerMessageId;
      row.error_message = errorMessage;
      row.attempts = Number(row.attempts) + Number(attemptsAdd);
      row.last_attempt_at = now;
      if (status === 'SENT') row.sent_at = now;
      return { rows: [structuredClone(row)] };
    }

    if (sql.startsWith('UPDATE quotation_requests SET')) {
      const [id, status] = values;
      const row = state.quotations.find((q) => q.id === id);
      if (row) {
        if (sql.includes('ack_email_status = $2')) row.ack_email_status = status;
        else if (sql.includes('email_status = $2')) row.email_status = status;
        row.updated_at = now;
      }
      return { rows: row ? [structuredClone(row)] : [] };
    }

    if (sql.startsWith('UPDATE enquiries SET')) {
      const [id, status] = values;
      const row = state.enquiries.find((e) => e.id === id);
      if (row) {
        if (sql.includes('ack_email_status = $2')) row.ack_email_status = status;
        else if (sql.includes('email_status = $2')) row.email_status = status;
        row.updated_at = now;
      }
      return { rows: row ? [structuredClone(row)] : [] };
    }

    if (sql.startsWith('SELECT * FROM quotation_items WHERE quotation_id = $1')) {
      return { rows: state.quotationItems.filter((i) => i.quotation_id === values[0]) };
    }

    if (sql.startsWith('SELECT * FROM internal_notes')) {
      return { rows: state.internalNotes.filter((n) => n.entity_id === values[0]) };
    }

    if (sql.startsWith('SELECT * FROM status_history')) {
      return { rows: state.statusHistory.filter((h) => h.entity_id === values[0]) };
    }

    if (sql.startsWith('SELECT * FROM enquiries')) {
      return { rows: state.enquiries.map((r) => structuredClone(r)) };
    }

    if (sql.startsWith('SELECT * FROM quotation_requests')) {
      return { rows: state.quotations.map((r) => structuredClone(r)) };
    }

    if (sql.startsWith('SELECT * FROM customers')) {
      return { rows: state.customers.map((r) => structuredClone(r)) };
    }

    if (sql.startsWith('SELECT * FROM email_delivery_logs')) {
      return { rows: state.emailLogs.map((r) => structuredClone(r)) };
    }

    throw new Error(`Unhandled mock SQL: ${sql}`);
  }

  let txSnapshot: MockState | null = null;
  const pool: DbPoolLike = {
    query: runQuery as DbPoolLike['query'],
    async connect(): Promise<DbClientLike> {
      return {
        async query<T = Record<string, unknown>>(text: string, values?: unknown[]) {
          const sql = text.trim();
          if (sql === 'BEGIN') {
            txSnapshot = cloneState();
          } else if (sql === 'ROLLBACK' && txSnapshot) {
            restoreState(txSnapshot);
            txSnapshot = null;
          } else if (sql === 'COMMIT') {
            txSnapshot = null;
          }
          return (await runQuery(text, values)) as QueryResultLike<T>;
        },
        release() {
          // noop
        },
      };
    },
    async end() {
      // noop
    },
  };

  return { pool, state, txEvents };
}

const ENV_KEYS = [
  'DATABASE_URL',
  'EMAIL_PROVIDER',
  'EMAIL_FROM',
  'EMAIL_DEFAULT_TO',
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_SECURE',
  'SMTP_USER',
  'SMTP_PASS',
  'RESEND_API_KEY',
] as const;

describe('Gmail SMTP configuration and bounded retry dispatch', () => {
  const saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      saved[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  it('configures Gmail SMTP on port 587 TLS and strips spaces from App Password', () => {
    const cfg = resolveSmtpConfig({
      SMTP_HOST: 'smtp.gmail.com',
      SMTP_PORT: '587',
      SMTP_SECURE: 'false',
      SMTP_USER: 'sales@mrcint.com',
      SMTP_PASS: 'abcd efgh ijkl mnop',
    });
    assert.ok(cfg);
    assert.equal(cfg.isGmail, true);
    assert.equal(cfg.port, 587);
    assert.equal(cfg.secure, false);
    assert.equal(cfg.requireTLS, true);
    assert.equal(cfg.pass, 'abcdefghijklmnop');
  });

  it('configures Gmail SMTP on port 465 SSL when SMTP_SECURE is omitted', () => {
    const cfg = resolveSmtpConfig({
      SMTP_HOST: 'smtp.gmail.com',
      SMTP_PORT: '465',
      SMTP_USER: 'sales@mrcint.com',
      SMTP_PASS: '1234 5678 9012 3456',
    });
    assert.ok(cfg);
    assert.equal(cfg.secure, true);
    assert.equal(cfg.requireTLS, false);
  });

  it('queues Gmail SMTP cleanly when SMTP_PASS is missing', async () => {
    process.env.SMTP_HOST = 'smtp.gmail.com';
    process.env.SMTP_PORT = '587';
    process.env.SMTP_USER = 'sales@mrcint.com';

    const resolution = resolveActiveProvider('smtp');
    assert.equal(resolution.provider, 'smtp');
    assert.equal(resolution.providerUsed, 'gmail-smtp');

    const res = await dispatchEmail({
      settings: makeEmailSettings({ provider: 'smtp' }),
      to: ['customer@example.com'],
      subject: 'Hello',
      htmlBody: '<p>Test</p>',
    });
    assert.equal(res.status, 'QUEUED');
    assert.equal(res.providerUsed, 'gmail-smtp');
    assert.ok(res.errorMessage?.includes('SMTP_PASS'));
  });

  it('aligns From header with SMTP_USER for Gmail, strips CRLF, and captures messageId', async () => {
    process.env.SMTP_HOST = 'smtp.gmail.com';
    process.env.SMTP_PORT = '587';
    process.env.SMTP_USER = 'mrc.alerts@gmail.com';
    process.env.SMTP_PASS = 'aaaa bbbb cccc dddd';

    const captured: Array<{ from: string; subject: string; to: string }> = [];
    const fakeTransport: SmtpSenderLike = {
      async sendMail(opts) {
        captured.push({ from: opts.from, subject: opts.subject, to: opts.to });
        return { messageId: '<msg-gmail-001@gmail.com>' };
      },
    };

    const res = await dispatchEmail({
      settings: makeEmailSettings({ provider: 'smtp', fromEmail: 'unverified@other.example' }),
      to: ['customer@example.com'],
      subject: 'RFQ Received\r\nBcc: evil@attacker.example',
      htmlBody: '<p>Thank you</p>',
      _smtpTransportFactory: () => fakeTransport,
      _sleep: async () => {},
    });

    assert.equal(res.status, 'SENT');
    assert.equal(res.providerUsed, 'gmail-smtp');
    assert.equal(res.providerMessageId, '<msg-gmail-001@gmail.com>');
    assert.equal(res.attemptsUsed, 1);
    assert.equal(captured.length, 1);
    assert.equal(captured[0].from, 'MRC International <mrc.alerts@gmail.com>');
    assert.ok(!captured[0].subject.includes('\r') && !captured[0].subject.includes('\n'));
  });

  it('retries transient SMTP errors up to 3 attempts and succeeds on recovery', async () => {
    process.env.SMTP_HOST = 'smtp.gmail.com';
    process.env.SMTP_PORT = '587';
    process.env.SMTP_USER = 'mrc.alerts@gmail.com';
    process.env.SMTP_PASS = 'secretapppassword';

    let calls = 0;
    const sleepCalls: number[] = [];
    const res = await dispatchEmail({
      settings: makeEmailSettings({ provider: 'smtp' }),
      to: ['customer@example.com'],
      subject: 'Retry Check',
      htmlBody: '<p>Body</p>',
      baseRetryDelayMs: 500,
      _sleep: async (ms) => {
        sleepCalls.push(ms);
      },
      _smtpTransportFactory: () => ({
        async sendMail() {
          calls += 1;
          if (calls === 1) {
            const err = new Error('Connection timed out') as Error & { code: string };
            err.code = 'ETIMEDOUT';
            throw err;
          }
          return { messageId: '<recovered@gmail.com>' };
        },
      }),
    });

    assert.equal(res.status, 'SENT');
    assert.equal(calls, 2);
    assert.equal(res.attemptsUsed, 2);
    assert.equal(sleepCalls.length, 1);
    assert.ok(sleepCalls[0] >= 500);
  });

  it('does not retry Gmail auth errors (535) and never leaks SMTP_PASS', async () => {
    const secretPass = 'supersecretgmailpass';
    process.env.SMTP_HOST = 'smtp.gmail.com';
    process.env.SMTP_PORT = '587';
    process.env.SMTP_USER = 'mrc.alerts@gmail.com';
    process.env.SMTP_PASS = secretPass;

    let calls = 0;
    const res = await dispatchEmail({
      settings: makeEmailSettings({ provider: 'smtp' }),
      to: ['customer@example.com'],
      subject: 'Auth Fail Check',
      htmlBody: '<p>Body</p>',
      _sleep: async () => {},
      _smtpTransportFactory: () => ({
        async sendMail() {
          calls += 1;
          const err = new Error(`Invalid login ${secretPass}`) as Error & {
            code: string;
            responseCode: number;
          };
          err.code = 'EAUTH';
          err.responseCode = 535;
          throw err;
        },
      }),
    });

    assert.equal(res.status, 'FAILED');
    assert.equal(calls, 1);
    assert.equal(res.attemptsUsed, 1);
    assert.ok(res.errorMessage?.includes('App Password'));
    assert.ok(!res.errorMessage?.includes(secretPass));
  });
});

describe('Neon PostgreSQL connection config and schema contract', () => {
  const originalUrl = process.env.DATABASE_URL;

  afterEach(() => {
    if (originalUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalUrl;
  });

  it('validates DATABASE_URL scheme strictly', () => {
    delete process.env.DATABASE_URL;
    assert.equal(isNeonConfigured(), false);
    assert.equal(getDatabaseUrl(), null);

    process.env.DATABASE_URL = 'http://not-postgres.example/db';
    assert.equal(isNeonConfigured(), false);

    process.env.DATABASE_URL = 'postgresql://user:pass@ep-example.neon.tech/mrc?sslmode=require';
    assert.equal(isNeonConfigured(), true);
  });

  it('defines customers, counters, enquiries, quotations, items, and deduped email logs in schema.sql', () => {
    const schema = fs.readFileSync(path.resolve(process.cwd(), 'database/schema.sql'), 'utf8');
    for (const token of [
      'CREATE TABLE IF NOT EXISTS customers',
      'CREATE TABLE IF NOT EXISTS submission_counters',
      'CREATE TABLE IF NOT EXISTS enquiries',
      'CREATE TABLE IF NOT EXISTS quotation_requests',
      'CREATE TABLE IF NOT EXISTS quotation_items',
      'CREATE TABLE IF NOT EXISTS email_delivery_logs',
      'dedupe_key VARCHAR(180) UNIQUE',
      'ack_email_status VARCHAR(16)',
      'provider_message_id VARCHAR(200)',
      'idempotency_key VARCHAR(120) UNIQUE',
    ]) {
      assert.ok(schema.includes(token), `Missing expected schema token: ${token}`);
    }
  });
});

describe('end-to-end RFQ and enquiry workflows in Neon DB', () => {
  it('stores RFQ + customer + email logs, sends admin & thank-you emails, and blocks duplicates', async () => {
    const { pool, state, txEvents } = createMockNeonPool();
    const publishedProduct = store.getState().products.find((p) => p.status === 'PUBLISHED');
    assert.ok(publishedProduct, 'Expected at least one published product in seed data');

    const sentEmails: Array<{ to: string[]; subject: string; htmlBody: string }> = [];
    const dispatchFn = async (params: {
      settings: EmailSettings;
      to: string[];
      cc?: string[];
      replyTo?: string;
      subject: string;
      htmlBody: string;
    }) => {
      sentEmails.push({ to: params.to, subject: params.subject, htmlBody: params.htmlBody });
      return {
        status: 'SENT' as const,
        providerUsed: 'gmail-smtp',
        providerMessageId: `<rfq-${sentEmails.length}@gmail.com>`,
        attemptsUsed: 1,
      };
    };

    const settings = makeEmailSettings();
    const rfqOutcome = await processRfqSubmission({
      input: {
        fullName: 'Layla Al Suwaidi',
        companyName: 'Arabian Energy Systems',
        email: 'LAYLA@example.com',
        phone: '+971 50 222 3333',
        country: 'UAE',
        additionalRequirements: 'Quote CIF Jebel Ali with lead time.',
        idempotencyKey: 'rfq-idem-001',
        items: [{ productId: publishedProduct!.id, quantity: 3 }],
      },
      attachments: [],
      emailSettings: settings,
      deps: { useNeon: true, pool, dispatchFn },
    });

    assert.equal(rfqOutcome.storage, 'neon');
    assert.equal(rfqOutcome.duplicate, false);
    assert.equal(rfqOutcome.emailStatus, 'SENT');
    assert.equal(rfqOutcome.ackEmailStatus, 'SENT');
    assert.match(rfqOutcome.quotation.referenceNumber, /^MRC-RFQ-\d{4}-000001$/);
    assert.ok(txEvents.includes('BEGIN') && txEvents.includes('COMMIT'));

    assert.equal(state.quotations.length, 1);
    assert.equal(state.quotationItems.length, 1);
    assert.equal(state.customers.length, 1);
    assert.equal(state.customers[0].email, 'layla@example.com');
    assert.equal(state.customers[0].quotation_count, 1);
    assert.equal(state.emailLogs.length, 2);
    assert.equal(sentEmails.length, 2);

    const customerEmail = sentEmails.find((e) => e.to.includes('LAYLA@example.com') || e.to.includes('layla@example.com'));
    assert.ok(customerEmail, 'Expected customer thank-you email to be sent');
    assert.ok(customerEmail!.htmlBody.includes('Layla Al Suwaidi'));
    assert.ok(customerEmail!.htmlBody.includes(rfqOutcome.quotation.referenceNumber));
    assert.ok(customerEmail!.htmlBody.toLowerCase().includes('contact you shortly'));

    // Submitting exact same idempotencyKey again must NOT duplicate records or emails
    const dupOutcome = await processRfqSubmission({
      input: {
        fullName: 'Layla Al Suwaidi',
        companyName: 'Arabian Energy Systems',
        email: 'layla@example.com',
        idempotencyKey: 'rfq-idem-001',
        items: [{ productId: publishedProduct!.id, quantity: 3 }],
      },
      attachments: [],
      emailSettings: settings,
      deps: { useNeon: true, pool, dispatchFn },
    });
    assert.equal(dupOutcome.duplicate, true);
    assert.equal(dupOutcome.quotation.referenceNumber, rfqOutcome.quotation.referenceNumber);
    assert.equal(state.quotations.length, 1);
    assert.equal(state.customers[0].quotation_count, 1);
    assert.equal(sentEmails.length, 2);

    // Same customer submits a General Enquiry — upserts existing customer row (no duplicate customer)
    const enqOutcome = await processEnquirySubmission({
      input: {
        enquiryType: 'GENERAL',
        fullName: 'Layla Al Suwaidi',
        companyName: 'Arabian Energy Systems',
        email: 'layla@example.com',
        phone: '+971 50 222 3333',
        country: 'UAE',
        message: 'Do you support annual preventive maintenance contracts?',
        idempotencyKey: 'enq-idem-001',
      },
      attachments: [],
      emailSettings: settings,
      deps: { useNeon: true, pool, dispatchFn },
    });

    assert.equal(enqOutcome.duplicate, false);
    assert.equal(enqOutcome.emailStatus, 'SENT');
    assert.equal(enqOutcome.ackEmailStatus, 'SENT');
    assert.match(enqOutcome.enquiry.referenceNumber, /^MRC-ENQ-\d{4}-000001$/);
    assert.equal(state.customers.length, 1);
    assert.equal(state.customers[0].enquiry_count, 1);
    assert.equal(state.customers[0].quotation_count, 1);

    // Verify admin query helpers hydrate cleanly
    const [quotations, enquiries, customers, logs] = await Promise.all([
      listQuotationsFromNeon({}, pool),
      listEnquiriesFromNeon({}, pool),
      listCustomersFromNeon('', pool),
      listEmailLogsFromNeon(pool),
    ]);
    assert.equal(quotations.length, 1);
    assert.equal(enquiries.length, 1);
    assert.equal(customers.length, 1);
    assert.equal(logs.length, 4);
    assert.ok(logs.every((l) => l.status === 'SENT' && Boolean(l.sentAt)));
  });

  it('keeps submission safely stored when email delivery fails and prevents duplicate email logs', async () => {
    const { pool, state } = createMockNeonPool();
    const settings = makeEmailSettings();

    const outcome = await processEnquirySubmission({
      input: {
        enquiryType: 'GENERAL',
        fullName: 'Omar <script>x</script>',
        email: 'omar@example.com',
        message: 'Requesting product catalogue availability.',
        idempotencyKey: 'enq-fail-001',
      },
      attachments: [],
      emailSettings: settings,
      deps: {
        useNeon: true,
        pool,
        dispatchFn: async () => ({
          status: 'FAILED',
          providerUsed: 'gmail-smtp',
          errorMessage: 'Gmail SMTP authentication failed (535).',
          attemptsUsed: 1,
        }),
      },
    });

    assert.equal(state.enquiries.length, 1);
    assert.equal(outcome.emailStatus, 'FAILED');
    assert.equal(outcome.ackEmailStatus, 'FAILED');
    assert.equal(state.emailLogs.length, 2);
    assert.ok(state.emailLogs.every((l) => l.status === 'FAILED' && String(l.error_message).includes('535')));

    // Attempting to reserve the same dedupeKey again must return reserved: false
    const dedupeKey = buildEmailDedupeKey('ENQUIRY', outcome.enquiry.id, 'CUSTOMER');
    const secondReserve = await reserveEmailLogInNeon(
      {
        relatedType: 'ENQUIRY',
        relatedId: outcome.enquiry.id,
        referenceNumber: outcome.enquiry.referenceNumber,
        recipientRole: 'CUSTOMER',
        dedupeKey,
        to: ['omar@example.com'],
        cc: [],
        subject: 'Dup',
        htmlBody: '<p>Dup</p>',
      },
      pool
    );
    assert.equal(secondReserve.reserved, false);
    assert.equal(state.emailLogs.length, 2);

    // Check HTML escaping in templates
    const ack = buildEnquiryAcknowledgementEmailLog(outcome.enquiry, settings);
    assert.ok(ack && !ack.htmlBody.includes('<script>'));
    const rfqAck = buildQuotationAcknowledgementEmailLog(
      {
        id: 'rfq-x',
        referenceNumber: 'MRC-RFQ-2026-000999',
        fullName: 'Nadia <b>Test</b>',
        email: 'nadia@example.com',
        items: [],
        status: 'NEW',
        internalNotes: [],
        statusHistory: [],
        emailStatus: 'QUEUED',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      settings
    );
    assert.ok(rfqAck && !rfqAck.htmlBody.includes('<b>Test</b>'));
    assert.equal(rfqAck!.dedupeKey, 'QUOTATION:rfq-x:CUSTOMER');
  });

  it('rolls back transactions cleanly on mid-transaction failure', async () => {
    const { pool, txEvents } = createMockNeonPool();
    await assert.rejects(
      () =>
        withTransaction(pool, async () => {
          throw new Error('simulated failure');
        }),
      /simulated failure/
    );
    assert.deepEqual(txEvents, ['BEGIN', 'ROLLBACK']);
  });
});
