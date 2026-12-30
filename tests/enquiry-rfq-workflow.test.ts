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
  rfqSchema,
  sanitizeDisplayFileName,
  saveIncomingAttachments,
  verifyAttachmentSignature,
} from '../server/submissionHelpers.ts';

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
