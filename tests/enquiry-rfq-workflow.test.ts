import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import type { EmailSettings } from '../shared/types.ts';
import {
  buildEnquiryAcknowledgementEmailLog,
  buildQuotationEmailLog,
  dispatchEmail,
  resolveActiveProvider,
  resolveRuntimeEmailSettings,
  type EmailAttachmentPayload,
} from '../server/email.ts';
import {
  cleanupAttachmentFiles,
  enquirySchema,
  isSpamSubmission,
  loadSavedEmailAttachments,
  redactErrorText,
  rfqSchema,
  sanitizeDisplayFileName,
  saveIncomingAttachments,
  verifyAttachmentSignature,
} from '../server/submissionHelpers.ts';
import {
  describeDbErrorHint,
  ensureSubmissionsSchema,
  formatDbErrorMessage,
  getDatabaseUrl,
  reserveEmailLogInNeon,
  type DbClientLike,
  type DbPoolLike,
  type QueryResultLike,
} from '../server/neonDb.ts';
import { processEnquirySubmission, processRfqSubmission } from '../server/submissions.ts';
import { store } from '../server/store.ts';

function makeEmailSettings(overrides?: Partial<EmailSettings>): EmailSettings {
  return {
    provider: 'none',
    fromName: 'MRC International',
    fromEmail: 'no-reply@mrcint.com',
    routing: {
      GENERAL: {
        to: ['info@mrcint.com'],
        cc: [],
        subjectTemplate: 'General Enquiry | {{referenceNumber}} | {{companyOrName}}',
        sendAcknowledgement: true,
        acknowledgementSubject: 'We Received Your Enquiry | {{referenceNumber}}',
      },
      PRODUCT: {
        to: ['info@mrcint.com'],
        cc: [],
        subjectTemplate: 'Product Enquiry | {{referenceNumber}} | {{productName}}',
        sendAcknowledgement: true,
        acknowledgementSubject: 'Product Enquiry Received | {{referenceNumber}}',
      },
      SERVICE: {
        to: ['info@mrcint.com'],
        cc: [],
        subjectTemplate: 'Service Enquiry | {{referenceNumber}} | {{serviceName}}',
        sendAcknowledgement: true,
        acknowledgementSubject: 'Service Enquiry Received | {{referenceNumber}}',
      },
      QUOTATION: {
        to: ['info@mrcint.com'],
        cc: [],
        subjectTemplate: 'New Quotation Request | {{referenceNumber}} | {{companyOrName}}',
        sendAcknowledgement: true,
        acknowledgementSubject: 'Quotation Request Received | {{referenceNumber}}',
      },
    },
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('Enquiry & RFQ validation and spam protection', () => {
  it('accepts valid general enquiry and rejects missing message or invalid phone/email', () => {
    const valid = enquirySchema.safeParse({
      fullName: 'Tariq Al Mansoori',
      email: 'tariq@company.ae',
      phone: '+971 50 123 4567',
      enquiryType: 'GENERAL',
      message: 'We need availability details for axial fans.',
      website: '',
      formElapsedMs: 4200,
    });
    assert.equal(valid.success, true);

    const badEmail = enquirySchema.safeParse({
      fullName: 'Tariq',
      email: 'not-an-email',
      enquiryType: 'GENERAL',
      message: 'Hello team',
    });
    assert.equal(badEmail.success, false);

    const badPhone = enquirySchema.safeParse({
      fullName: 'Tariq',
      email: 'tariq@company.ae',
      phone: 'abc-invalid!',
      enquiryType: 'GENERAL',
      message: 'Hello team',
    });
    assert.equal(badPhone.success, false);

    const missingService = enquirySchema.safeParse({
      fullName: 'Tariq',
      email: 'tariq@company.ae',
      enquiryType: 'SERVICE',
      message: 'Please advise on maintenance.',
    });
    assert.equal(missingService.success, false);

    const productWithoutProductOrMessage = enquirySchema.safeParse({
      fullName: 'Tariq',
      email: 'tariq@company.ae',
      enquiryType: 'PRODUCT',
      productId: '',
      message: '',
    });
    assert.equal(productWithoutProductOrMessage.success, false);

    const productWithIdOnly = enquirySchema.safeParse({
      fullName: 'Tariq',
      email: 'tariq@company.ae',
      enquiryType: 'PRODUCT',
      productId: 'prod-centrifugal-fan',
      message: '',
    });
    assert.equal(productWithIdOnly.success, true);
  });

  it('validates RFQ items and detects honeypot or instant-submission spam', () => {
    const validRfq = rfqSchema.safeParse({
      fullName: 'Nadia Hassan',
      email: 'nadia@buyer.ae',
      items: [{ productId: 'prod-centrifugal-fan', quantity: 5 }],
      formElapsedMs: 3200,
    });
    assert.equal(validRfq.success, true);

    const emptyRfq = rfqSchema.safeParse({
      fullName: 'Nadia Hassan',
      email: 'nadia@buyer.ae',
      items: [],
    });
    assert.equal(emptyRfq.success, false);

    assert.equal(isSpamSubmission({ website: 'https://spam.example' }), true);
    assert.equal(isSpamSubmission({ website: '', formElapsedMs: 120 }), true);
    assert.equal(isSpamSubmission({ website: '', formElapsedMs: 1800 }), false);
    assert.equal(isSpamSubmission({}), false);
  });
});

describe('Attachment verification and email binary forwarding', () => {
  it('validates PDF magic bytes, sanitizes filenames, saves, reloads, and cleans up safely', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mrc-att-test-'));
    try {
      const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n', 'ascii');
      const fakePdfBytes = Buffer.from('not really a pdf', 'ascii');

      assert.equal(sanitizeDisplayFileName('..\\..\\bad:name?.pdf'), 'bad_name_.pdf');
      assert.equal(verifyAttachmentSignature('.pdf', pdfBytes), true);
      assert.equal(verifyAttachmentSignature('.pdf', fakePdfBytes), false);

      assert.throws(() => {
        saveIncomingAttachments(
          [{ fileName: 'spoofed.pdf', mimeType: 'application/pdf', dataBase64: fakePdfBytes.toString('base64') }],
          tmpDir
        );
      }, /does not match its declared file format/i);

      const savedResult = saveIncomingAttachments(
        [
          {
            fileName: 'boq-spec.pdf',
            mimeType: 'application/pdf',
            dataBase64: `data:application/pdf;base64,${pdfBytes.toString('base64')}`,
          },
        ],
        tmpDir
      );
      assert.equal(savedResult.saved.length, 1);
      assert.equal(savedResult.emailAttachments.length, 1);
      assert.equal(savedResult.emailAttachments[0].filename, 'boq-spec.pdf');
      assert.equal(savedResult.emailAttachments[0].content.equals(pdfBytes), true);

      const reloaded = loadSavedEmailAttachments(savedResult.saved, tmpDir);
      assert.equal(reloaded.length, 1);
      assert.equal(reloaded[0].filename, 'boq-spec.pdf');

      cleanupAttachmentFiles(savedResult.writtenPaths, tmpDir);
      assert.equal(fs.existsSync(savedResult.writtenPaths[0]), false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Email routing, explicit disable, attachments, and acknowledgement copy', () => {
  it('applies EMAIL_DEFAULT_TO only to empty or default seed recipients and preserves custom CMS routing', () => {
    const base = makeEmailSettings({
      routing: {
        ...makeEmailSettings().routing,
        QUOTATION: {
          ...makeEmailSettings().routing.QUOTATION,
          to: ['quotes-team@custom.ae'],
        },
      },
    });
    const resolved = resolveRuntimeEmailSettings(base, {
      EMAIL_DEFAULT_TO: 'sales@mrcint.com, ops@mrcint.com',
    });
    assert.deepEqual(resolved.routing.GENERAL.to, ['sales@mrcint.com', 'ops@mrcint.com']);
    assert.deepEqual(resolved.routing.PRODUCT.to, ['sales@mrcint.com', 'ops@mrcint.com']);
    assert.deepEqual(resolved.routing.SERVICE.to, ['sales@mrcint.com', 'ops@mrcint.com']);
    assert.deepEqual(resolved.routing.QUOTATION.to, ['quotes-team@custom.ae']);
  });

  it('respects explicit EMAIL_PROVIDER=none even when SMTP_HOST is present', () => {
    const prevHost = process.env.SMTP_HOST;
    const prevProv = process.env.EMAIL_PROVIDER;
    try {
      process.env.SMTP_HOST = 'smtp.gmail.com';
      process.env.EMAIL_PROVIDER = 'none';
      const active = resolveActiveProvider('none');
      assert.equal(active.provider, 'none');
      assert.equal(active.providerUsed, 'disabled');
    } finally {
      if (prevHost === undefined) delete process.env.SMTP_HOST;
      else process.env.SMTP_HOST = prevHost;
      if (prevProv === undefined) delete process.env.EMAIL_PROVIDER;
      else process.env.EMAIL_PROVIDER = prevProv;
    }
  });

  it('passes binary attachments and CRLF-sanitized headers to SMTP transport', async () => {
    const prevHost = process.env.SMTP_HOST;
    const prevUser = process.env.SMTP_USER;
    const prevPass = process.env.SMTP_PASS;
    try {
      process.env.SMTP_HOST = 'smtp.example.org';
      process.env.SMTP_USER = 'mailer@example.org';
      process.env.SMTP_PASS = 'secret-pass';

      const captured: { mail: Record<string, unknown> | null } = { mail: null };
      const attachments: EmailAttachmentPayload[] = [
        { filename: 'spec\r\n.pdf', content: Buffer.from('%PDF-1.4\n'), contentType: 'application/pdf' },
      ];

      const res = await dispatchEmail({
        settings: makeEmailSettings({ provider: 'smtp' }),
        to: ['sales@mrcint.com\r\n'],
        replyTo: 'buyer@company.ae\r\nBcc:evil@x.com',
        subject: 'RFQ Test\r\nHeader',
        htmlBody: '<p>Hello</p>',
        attachments,
        _smtpTransportFactory: () => ({
          sendMail: async (opts) => {
            captured.mail = opts as unknown as Record<string, unknown>;
            return { messageId: 'msg-att-1' };
          },
        }),
      });

      assert.equal(res.status, 'SENT');
      assert.ok(captured.mail);
      assert.equal(captured.mail.to, 'sales@mrcint.com');
      assert.equal(captured.mail.replyTo, 'buyer@company.ae Bcc:evil@x.com');
      assert.equal(captured.mail.subject, 'RFQ Test Header');
      const sentAtts = captured.mail.attachments as Array<{ filename: string; content: Buffer; contentType?: string }>;
      assert.equal(sentAtts.length, 1);
      assert.equal(sentAtts[0].filename, 'spec .pdf');
      assert.equal(sentAtts[0].contentType, 'application/pdf');
    } finally {
      if (prevHost === undefined) delete process.env.SMTP_HOST;
      else process.env.SMTP_HOST = prevHost;
      if (prevUser === undefined) delete process.env.SMTP_USER;
      else process.env.SMTP_USER = prevUser;
      if (prevPass === undefined) delete process.env.SMTP_PASS;
      else process.env.SMTP_PASS = prevPass;
    }
  });

  it('includes phone, country, and distinct RFQ vs enquiry details in email logs', () => {
    const settings = makeEmailSettings();
    const enqAck = buildEnquiryAcknowledgementEmailLog(
      {
        id: 'enq-1',
        referenceNumber: 'MRC-ENQ-2026-000010',
        enquiryType: 'PRODUCT',
        fullName: 'Layla Omar',
        email: 'layla@company.ae',
        phone: '+971 55 987 6543',
        country: 'UAE',
        productName: 'Centrifugal Fan',
        message: 'Checking lead time.',
        status: 'NEW',
        internalNotes: [],
        statusHistory: [],
        emailStatus: 'QUEUED',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      settings
    );
    assert.ok(enqAck);
    assert.match(enqAck.htmlBody, /MRC-ENQ-2026-000010/);
    assert.match(enqAck.htmlBody, /\+971 55 987 6543/);
    assert.match(enqAck.htmlBody, /UAE/);

    const rfqLog = buildQuotationEmailLog(
      {
        id: 'rfq-1',
        referenceNumber: 'MRC-RFQ-2026-000005',
        fullName: 'Layla Omar',
        email: 'layla@company.ae',
        items: [{ id: 'qi-1', productId: 'p1', productSlug: 's1', productName: 'Axial Fan', categoryName: 'Fans', quantity: 10 }],
        status: 'NEW',
        internalNotes: [],
        statusHistory: [],
        emailStatus: 'QUEUED',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      settings
    );
    assert.match(rfqLog.subject, /New Quotation Request/);
    assert.match(rfqLog.htmlBody, /Axial Fan/);
    assert.match(rfqLog.htmlBody, /MRC-RFQ-2026-000005/);
  });

  it('queues cleanly when SMTP_USER is set without SMTP_PASS for non-Gmail SMTP', async () => {
    const prevHost = process.env.SMTP_HOST;
    const prevUser = process.env.SMTP_USER;
    const prevPass = process.env.SMTP_PASS;
    try {
      process.env.SMTP_HOST = 'mail.company.example';
      process.env.SMTP_USER = 'noreply@company.example';
      delete process.env.SMTP_PASS;
      const res = await dispatchEmail({
        settings: makeEmailSettings({ provider: 'smtp' }),
        to: ['sales@mrcint.com'],
        subject: 'Check',
        htmlBody: '<p>Test</p>',
      });
      assert.equal(res.status, 'QUEUED');
      assert.match(res.errorMessage || '', /SMTP_PASS/);
    } finally {
      if (prevHost === undefined) delete process.env.SMTP_HOST;
      else process.env.SMTP_HOST = prevHost;
      if (prevUser === undefined) delete process.env.SMTP_USER;
      else process.env.SMTP_USER = prevUser;
      if (prevPass === undefined) delete process.env.SMTP_PASS;
      else process.env.SMTP_PASS = prevPass;
    }
  });
});

describe('Neon schema, error formatting, and post-persistence resilience', () => {
  it('formats WebSocket ErrorEvent objects cleanly and redacts connection URLs', () => {
    const fakeEvent = {
      type: 'error',
      target: { url: 'wss://secret-host.neon.tech/v2' },
    };
    const msg = formatDbErrorMessage(fakeEvent);
    assert.notEqual(msg, '[object Object]');
    assert.match(msg, /Connection error/i);
    assert.doesNotMatch(msg, /secret-host\.neon\.tech/);

    const withUrl = formatDbErrorMessage(
      new Error('failed connecting to postgresql://admin:supersecret@db.neon.tech/app?sslmode=require')
    );
    assert.doesNotMatch(withUrl, /supersecret/);
    assert.match(withUrl, /postgresql:\/\/\[redacted\]/);

    assert.match(redactErrorText(fakeEvent), /ErrorEvent/i);
  });

  it('continues schema bootstrap when CREATE EXTENSION pgcrypto is denied', async () => {
    const executed: string[] = [];
    const pool: DbPoolLike = {
      async query<T = Record<string, unknown>>(text: string): Promise<QueryResultLike<T>> {
        executed.push(text.trim());
        if (text.includes('CREATE EXTENSION')) {
          const err = new Error('permission denied to create extension "pgcrypto"') as Error & { code: string };
          err.code = '42501';
          throw err;
        }
        return { rows: [] };
      },
      async connect(): Promise<DbClientLike> {
        throw new Error('not used');
      },
      async end() {},
    };

    await ensureSubmissionsSchema(pool);
    assert.ok(executed.some((s) => s.startsWith('CREATE TABLE IF NOT EXISTS enquiries')));
    assert.ok(executed.some((s) => s.startsWith('CREATE TABLE IF NOT EXISTS quotation_requests')));
    assert.ok(executed.some((s) => s.startsWith('CREATE TABLE IF NOT EXISTS email_delivery_logs')));
  });

  it('reserves email logs without ON CONFLICT (dedupe_key) and handles 23505 races cleanly', async () => {
    const queries: string[] = [];
    const existingRow = {
      id: '00000000-0000-4000-8000-000000000099',
      related_type: 'ENQUIRY',
      related_id: '00000000-0000-4000-8000-000000000010',
      reference_number: 'MRC-ENQ-2026-000099',
      recipient_role: 'INTERNAL',
      dedupe_key: 'ENQUIRY:MRC-ENQ-2026-000099:INTERNAL',
      recipients: ['sales@mrcint.com'],
      cc: [],
      reply_to: 'buyer@example.com',
      subject: 'Test',
      html_body: '<p>Test</p>',
      status: 'SENT',
      provider_used: 'smtp',
      attempts: 1,
      created_at: new Date().toISOString(),
      last_attempt_at: new Date().toISOString(),
    };

    let selectCount = 0;
    const pool: DbPoolLike = {
      async query<T = Record<string, unknown>>(text: string): Promise<QueryResultLike<T>> {
        const sql = text.replace(/\s+/g, ' ').trim();
        queries.push(sql);
        assert.doesNotMatch(sql, /ON CONFLICT\s*\(\s*dedupe_key\s*\)/i);
        if (sql.startsWith('SELECT * FROM email_delivery_logs WHERE dedupe_key = $1')) {
          selectCount += 1;
          return { rows: (selectCount >= 2 ? [existingRow] : []) as T[] };
        }
        if (sql.startsWith('INSERT INTO email_delivery_logs')) {
          const err = new Error('duplicate key value violates unique constraint') as Error & { code: string };
          err.code = '23505';
          throw err;
        }
        return { rows: [] };
      },
      async connect(): Promise<DbClientLike> {
        throw new Error('not used');
      },
      async end() {},
    };

    const res = await reserveEmailLogInNeon(
      {
        relatedType: 'ENQUIRY',
        relatedId: '00000000-0000-4000-8000-000000000010',
        referenceNumber: 'MRC-ENQ-2026-000099',
        recipientRole: 'INTERNAL',
        dedupeKey: 'ENQUIRY:MRC-ENQ-2026-000099:INTERNAL',
        to: ['sales@mrcint.com'],
        cc: [],
        replyTo: 'buyer@example.com',
        subject: 'Test',
        htmlBody: '<p>Test</p>',
      },
      pool
    );

    assert.equal(res.reserved, false);
    assert.equal(res.log?.status, 'SENT');
  });

  it('keeps saved enquiry and RFQ records instead of throwing 500 when email logging fails', async () => {
    const product = store.getState().products.find((p) => p.status === 'PUBLISHED');
    assert.ok(product, 'Seed catalogue must contain at least one published product');

    const enquiryId = '00000000-0000-4000-8000-000000000111';
    const rfqId = '00000000-0000-4000-8000-000000000222';
    const now = new Date().toISOString();

    function makeFailingEmailLogPool(mode: 'fail-reserve' | 'fail-update'): DbPoolLike {
      const run = async (text: string): Promise<QueryResultLike<Record<string, unknown>>> => {
        const sql = text.replace(/\s+/g, ' ').trim();
        if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
        if (sql.startsWith('SELECT * FROM enquiries WHERE idempotency_key')) return { rows: [] };
        if (sql.startsWith('SELECT * FROM quotation_requests WHERE idempotency_key')) return { rows: [] };
        if (sql.startsWith('INSERT INTO customers')) return { rows: [{ id: '00000000-0000-4000-8000-000000000333' }] };
        if (sql.startsWith('INSERT INTO submission_counters')) return { rows: [{ counter: 42 }] };
        if (sql.startsWith('INSERT INTO enquiries')) {
          return {
            rows: [
              {
                id: enquiryId,
                reference_number: 'MRC-ENQ-2026-000042',
                enquiry_type: 'GENERAL',
                full_name: 'Omar Khalid',
                email: 'omar@company.ae',
                message: 'Need specs and availability.',
                attachments: [],
                status: 'NEW',
                email_status: 'QUEUED',
                ack_email_status: 'QUEUED',
                created_at: now,
                updated_at: now,
              },
            ],
          };
        }
        if (sql.startsWith('INSERT INTO quotation_requests')) {
          return {
            rows: [
              {
                id: rfqId,
                reference_number: 'MRC-RFQ-2026-000042',
                full_name: 'Omar Khalid',
                email: 'omar@company.ae',
                attachments: [],
                status: 'NEW',
                email_status: 'QUEUED',
                ack_email_status: 'QUEUED',
                created_at: now,
                updated_at: now,
              },
            ],
          };
        }
        if (sql.startsWith('INSERT INTO quotation_items')) return { rows: [] };
        if (sql.startsWith('INSERT INTO status_history')) return { rows: [] };
        if (sql.startsWith('SELECT * FROM internal_notes')) return { rows: [] };
        if (sql.startsWith('SELECT * FROM status_history')) return { rows: [] };
        if (sql.startsWith('SELECT * FROM quotation_items')) return { rows: [] };
        if (sql.startsWith('SELECT * FROM email_delivery_logs WHERE dedupe_key')) return { rows: [] };
        if (sql.startsWith('INSERT INTO email_delivery_logs')) {
          if (mode === 'fail-reserve') {
            throw new Error('simulated email log insert failure');
          }
          return {
            rows: [
              {
                id: '00000000-0000-4000-8000-000000000444',
                related_type: 'ENQUIRY',
                related_id: enquiryId,
                reference_number: 'MRC-ENQ-2026-000042',
                recipient_role: 'INTERNAL',
                recipients: ['info@mrcint.com'],
                cc: [],
                subject: 'General Enquiry',
                html_body: '<p>test</p>',
                status: 'QUEUED',
                provider_used: 'pending',
                attempts: 0,
                created_at: now,
                last_attempt_at: now,
              },
            ],
          };
        }
        if (sql.startsWith('UPDATE email_delivery_logs')) {
          throw new Error('simulated email log update failure');
        }
        return { rows: [] };
      };

      const typedQuery = async <T = Record<string, unknown>>(text: string): Promise<QueryResultLike<T>> => {
        const res = await run(text);
        return res as unknown as QueryResultLike<T>;
      };

      const client: DbClientLike = { query: typedQuery, release() {} };
      return {
        query: typedQuery,
        async connect() {
          return client;
        },
        async end() {},
      };
    }

    // Reserve fails -> saved enquiry still returns 201-equivalent payload with honest FAILED status
    const enqReserveFail = await processEnquirySubmission({
      input: {
        enquiryType: 'GENERAL',
        fullName: 'Omar Khalid',
        email: 'omar@company.ae',
        message: 'Need specs and availability.',
      },
      attachments: [],
      emailSettings: makeEmailSettings({ provider: 'smtp' }),
      deps: {
        useNeon: true,
        pool: makeFailingEmailLogPool('fail-reserve'),
        dispatchFn: async () => ({ status: 'SENT', providerUsed: 'smtp', attemptsUsed: 1 }),
      },
    });
    assert.equal(enqReserveFail.enquiry.referenceNumber, 'MRC-ENQ-2026-000042');
    assert.equal(enqReserveFail.emailStatus, 'FAILED');
    assert.equal(enqReserveFail.ackEmailStatus, 'FAILED');

    // Reserve fails on RFQ -> saved RFQ still returned with honest FAILED status
    const rfqReserveFail = await processRfqSubmission({
      input: {
        fullName: 'Omar Khalid',
        email: 'omar@company.ae',
        items: [{ productId: product.id, quantity: 3 }],
      },
      attachments: [],
      emailSettings: makeEmailSettings({ provider: 'smtp' }),
      deps: {
        useNeon: true,
        pool: makeFailingEmailLogPool('fail-reserve'),
        dispatchFn: async () => ({ status: 'SENT', providerUsed: 'smtp', attemptsUsed: 1 }),
      },
    });
    assert.equal(rfqReserveFail.quotation.referenceNumber, 'MRC-RFQ-2026-000042');
    assert.equal(rfqReserveFail.emailStatus, 'FAILED');
    assert.equal(rfqReserveFail.ackEmailStatus, 'FAILED');

    // Dispatch succeeds but status update fails -> still returns truthful SENT status without throwing
    const enqUpdateFail = await processEnquirySubmission({
      input: {
        enquiryType: 'GENERAL',
        fullName: 'Omar Khalid',
        email: 'omar@company.ae',
        message: 'Need specs and availability.',
      },
      attachments: [],
      emailSettings: makeEmailSettings({ provider: 'smtp' }),
      deps: {
        useNeon: true,
        pool: makeFailingEmailLogPool('fail-update'),
        dispatchFn: async () => ({ status: 'SENT', providerUsed: 'smtp', providerMessageId: 'msg-1', attemptsUsed: 1 }),
      },
    });
    assert.equal(enqUpdateFail.emailStatus, 'SENT');
    assert.equal(enqUpdateFail.ackEmailStatus, 'SENT');
  });

  it('strips accidental quotes from DATABASE_URL and rejects non-postgres schemes', () => {
    const prev = process.env.DATABASE_URL;
    try {
      process.env.DATABASE_URL = '"postgresql://user:pass@ep-example.neon.tech/neondb?sslmode=require"';
      assert.equal(
        getDatabaseUrl(),
        'postgresql://user:pass@ep-example.neon.tech/neondb?sslmode=require'
      );

      process.env.DATABASE_URL = "'postgres://user:pass@ep-example.neon.tech/neondb'";
      assert.equal(
        getDatabaseUrl(),
        'postgres://user:pass@ep-example.neon.tech/neondb'
      );

      process.env.DATABASE_URL = 'https://ep-example.neon.tech/neondb';
      assert.equal(getDatabaseUrl(), null);

      process.env.DATABASE_URL = '   ';
      assert.equal(getDatabaseUrl(), null);
    } finally {
      if (prev === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = prev;
    }
  });

  it('maps database errors to accurate, non-secret diagnostic hints', () => {
    const makePgError = (message: string, code: string) =>
      Object.assign(new Error(message), { code });

    const authHint = describeDbErrorHint(
      makePgError('password authentication failed for user "secret_user"', '28P01')
    );
    assert.match(authHint, /authentication failed/i);
    assert.doesNotMatch(authHint, /secret_user/);

    const dbMissingHint = describeDbErrorHint(
      makePgError('database "missing_db" does not exist', '3D000')
    );
    assert.match(dbMissingHint, /database name not found/i);
    assert.doesNotMatch(dbMissingHint, /missing_db/);

    const tableMissingHint = describeDbErrorHint(
      makePgError('relation "enquiries" does not exist', '42P01')
    );
    assert.match(tableMissingHint, /tables are missing/i);
    assert.match(tableMissingHint, /database\/schema\.sql/i);

    const permHint = describeDbErrorHint(
      makePgError('permission denied for table enquiries', '42501')
    );
    assert.match(permHint, /permissions/i);

    const netHint = describeDbErrorHint(
      new Error('fetch failed connecting to postgresql://admin:supersecret@db.neon.tech/app')
    );
    assert.match(netHint, /unable to reach the neon database server/i);
    assert.doesNotMatch(netHint, /supersecret|db\.neon\.tech/);

    const wsEventHint = describeDbErrorHint({
      type: 'error',
      target: { url: 'wss://private.neon.tech/v2' },
    });
    assert.match(wsEventHint, /unable to reach the neon database server/i);
    assert.doesNotMatch(wsEventHint, /private\.neon\.tech/);
  });
});
