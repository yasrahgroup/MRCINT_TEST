import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import type { EmailSettings, EnquiryRecord, QuotationRequest } from '../shared/types.ts';
import {
  buildEnquiryAcknowledgementEmailLog,
  buildEnquiryEmailLog,
  buildQuotationAcknowledgementEmailLog,
  buildQuotationEmailLog,
  dispatchEmail,
  resolveActiveProvider,
} from '../server/email.ts';
import { hashPassword, verifyPassword } from '../server/store.ts';

function makeEmailSettings(overrides?: Partial<EmailSettings>): EmailSettings {
  return {
    provider: 'none',
    fromName: 'MRC International',
    fromEmail: 'no-reply@mrcint.com',
    routing: {
      GENERAL: {
        to: ['info@mrcint.com'],
        cc: [],
        subjectTemplate: 'General Enquiry {{referenceNumber}} - {{companyOrName}}',
        sendAcknowledgement: true,
        acknowledgementSubject: 'We Received Your Enquiry | {{referenceNumber}}',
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
        subjectTemplate: 'RFQ {{referenceNumber}} - {{companyOrName}}',
        sendAcknowledgement: true,
        acknowledgementSubject: 'Quotation Request Received | {{referenceNumber}}',
      },
    },
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

function makeEnquiry(overrides?: Partial<EnquiryRecord>): EnquiryRecord {
  const now = new Date().toISOString();
  return {
    id: 'enq-test-1',
    referenceNumber: 'MRC-ENQ-2026-000101',
    enquiryType: 'GENERAL',
    fullName: 'Tariq Al Mansoori',
    companyName: 'Gulf Industrial LLC',
    email: 'tariq@example.com',
    phone: '+971 50 000 0000',
    country: 'United Arab Emirates',
    message: 'Looking for axial ventilation fans for a warehouse project.',
    status: 'NEW',
    internalNotes: [],
    statusHistory: [],
    emailStatus: 'QUEUED',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeQuotation(overrides?: Partial<QuotationRequest>): QuotationRequest {
  const now = new Date().toISOString();
  return {
    id: 'rfq-test-1',
    referenceNumber: 'MRC-RFQ-2026-000201',
    fullName: 'Amina Hassan',
    companyName: 'Emirates Marine Works',
    email: 'amina@example.com',
    phone: '+971 50 111 1111',
    country: 'United Arab Emirates',
    additionalRequirements: 'Require datasheet and lead time.',
    items: [
      {
        id: 'qi-1',
        productId: 'prod-1',
        productSlug: 'axial-fan',
        productName: 'Industrial Axial Fan',
        categoryName: 'Fans & Motors',
        modelNumber: 'AF-400',
        sku: 'MRC-AF-400',
        quantity: 4,
      },
    ],
    status: 'NEW',
    internalNotes: [],
    statusHistory: [],
    emailStatus: 'QUEUED',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

const ENV_KEYS = ['RESEND_API_KEY', 'SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'EMAIL_FROM', 'EMAIL_DEFAULT_TO'] as const;

describe('email builders and escaping', () => {
  it('builds internal and customer acknowledgement logs for enquiries', () => {
    const settings = makeEmailSettings();
    const enquiry = makeEnquiry({
      fullName: 'Tariq <script>alert(1)</script>',
      message: 'Need <b>2 units</b> urgently.',
    });

    const internal = buildEnquiryEmailLog(enquiry, settings);
    assert.equal(internal.recipientRole, 'INTERNAL');
    assert.deepEqual(internal.to, ['info@mrcint.com']);
    assert.equal(internal.replyTo, 'tariq@example.com');
    assert.ok(internal.subject.includes('MRC-ENQ-2026-000101'));
    assert.ok(!internal.htmlBody.includes('<script>'));
    assert.ok(internal.htmlBody.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.ok(!internal.htmlBody.includes('<b>2 units</b>'));

    const ack = buildEnquiryAcknowledgementEmailLog(enquiry, settings);
    assert.ok(ack);
    assert.equal(ack.recipientRole, 'CUSTOMER');
    assert.deepEqual(ack.to, ['tariq@example.com']);
    assert.equal(ack.replyTo, 'info@mrcint.com');
    assert.equal(ack.subject, 'We Received Your Enquiry | MRC-ENQ-2026-000101');
    assert.ok(!ack.htmlBody.includes('<script>'));
  });

  it('returns null acknowledgement when sendAcknowledgement is disabled', () => {
    const settings = makeEmailSettings();
    settings.routing.GENERAL.sendAcknowledgement = false;
    assert.equal(buildEnquiryAcknowledgementEmailLog(makeEnquiry(), settings), null);

    settings.routing.QUOTATION.sendAcknowledgement = false;
    assert.equal(buildQuotationAcknowledgementEmailLog(makeQuotation(), settings), null);
  });

  it('builds internal and customer acknowledgement logs for quotations', () => {
    const settings = makeEmailSettings();
    const quotation = makeQuotation();

    const internal = buildQuotationEmailLog(quotation, settings);
    assert.equal(internal.recipientRole, 'INTERNAL');
    assert.deepEqual(internal.to, ['quotes@mrcint.com']);
    assert.deepEqual(internal.cc, ['ops@mrcint.com']);
    assert.equal(internal.replyTo, 'amina@example.com');
    assert.ok(internal.htmlBody.includes('Industrial Axial Fan'));

    const ack = buildQuotationAcknowledgementEmailLog(quotation, settings);
    assert.ok(ack);
    assert.equal(ack.recipientRole, 'CUSTOMER');
    assert.deepEqual(ack.to, ['amina@example.com']);
    assert.equal(ack.replyTo, 'quotes@mrcint.com');
    assert.equal(ack.subject, 'Quotation Request Received | MRC-RFQ-2026-000201');
  });
});

describe('email provider resolution and dispatch', () => {
  const savedEnv: Record<string, string | undefined> = {};
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
    }
  });

  it('queues honestly when no email provider env vars are configured', async () => {
    const settings = makeEmailSettings({ provider: 'none' });
    const res = await dispatchEmail({
      settings,
      to: ['info@mrcint.com'],
      subject: 'Test',
      htmlBody: '<p>Hello</p>',
    });
    assert.equal(res.status, 'QUEUED');
    assert.equal(res.providerUsed, 'unconfigured');
    assert.ok(res.errorMessage && res.errorMessage.includes('not configured'));
  });

  it('does not silently fall back to resend when smtp is explicitly selected and missing', async () => {
    process.env.RESEND_API_KEY = 're_dummy_key_for_unit_test';
    const resolution = resolveActiveProvider('smtp');
    assert.equal(resolution.provider, 'none');
    assert.equal(resolution.providerUsed, 'smtp');
    assert.ok(resolution.reason?.includes('SMTP_HOST'));

    const res = await dispatchEmail({
      settings: makeEmailSettings({ provider: 'smtp' }),
      to: ['info@mrcint.com'],
      subject: 'Test',
      htmlBody: '<p>Hello</p>',
    });
    assert.equal(res.status, 'QUEUED');
    assert.equal(res.providerUsed, 'smtp');
  });

  it('handles Resend 401 cleanly without leaking the API key and honors EMAIL_FROM', async () => {
    const fakeKey = 're_super_secret_test_value';
    process.env.RESEND_API_KEY = `  ${fakeKey}  `;
    process.env.EMAIL_FROM = 'onboarding@resend.dev';

    let capturedAuth = '';
    let capturedFrom = '';
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      capturedAuth = headers.get('Authorization') || '';
      const body = JSON.parse(String(init?.body || '{}')) as { from?: string };
      capturedFrom = body.from || '';
      return new Response(
        JSON.stringify({ message: 'API key is invalid', name: 'validation_error', statusCode: 401 }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof globalThis.fetch;

    const res = await dispatchEmail({
      settings: makeEmailSettings({ provider: 'resend' }),
      to: ['info@mrcint.com'],
      subject: 'Test',
      htmlBody: '<p>Hello</p>',
    });

    assert.equal(capturedAuth, `Bearer ${fakeKey}`);
    assert.equal(capturedFrom, 'MRC International <onboarding@resend.dev>');
    assert.equal(res.status, 'FAILED');
    assert.equal(res.providerUsed, 'resend');
    assert.ok(res.errorMessage?.includes('401'));
    assert.ok(res.errorMessage?.includes('RESEND_API_KEY'));
    assert.ok(!res.errorMessage?.includes(fakeKey));
  });

  it('returns SENT when Resend accepts the message', async () => {
    process.env.RESEND_API_KEY = 're_valid_stub';
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ id: 'email_123' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof globalThis.fetch;

    const res = await dispatchEmail({
      settings: makeEmailSettings({ provider: 'none' }),
      to: ['customer@example.com'],
      subject: 'Confirmation',
      htmlBody: '<p>Received</p>',
    });

    assert.equal(res.status, 'SENT');
    assert.equal(res.providerUsed, 'resend');
    assert.equal(res.errorMessage, undefined);
  });
});

describe('password hashing and verification', () => {
  it('hashes with unique random salts and verifies accurately', () => {
    const sample = 'SyntheticPassphrase#99';
    const first = hashPassword(sample);
    const second = hashPassword(sample);

    assert.notEqual(first.salt, second.salt);
    assert.notEqual(first.hash, second.hash);
    assert.notEqual(first.hash, sample);
    assert.equal(verifyPassword(sample, first.hash, first.salt), true);
    assert.equal(verifyPassword('WrongPassphrase#00', first.hash, first.salt), false);
    assert.equal(verifyPassword(sample, second.hash, first.salt), false);
  });
});
