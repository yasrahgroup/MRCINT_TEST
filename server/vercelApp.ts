import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import type { EmailSettings, FormAttachment } from '../shared/types.ts';
import {
  DEFAULT_FOOTER_CREDIT,
  DEFAULT_LOGO_URL,
  DEFAULT_PARTNERS_COPY,
  DEFAULT_WHY_CHOOSE_COPY,
  resolveQuickConnect,
} from '../shared/defaults.ts';
import {
  antiIndexMiddleware,
  botProtectionMiddleware,
  createBoundedRateLimiter,
  publicApiHeadersMiddleware,
} from './botProtection.ts';
import { resolveActiveProvider, resolveSmtpConfig } from './email.ts';
import { isNeonConfigured } from './neonDb.ts';
import { generateId, store, UPLOADS_DIR } from './store.ts';
import { processEnquirySubmission, processRfqSubmission } from './submissions.ts';

const ATTACHMENT_MAX_FILES = 5;
const ATTACHMENT_MAX_FILE_BYTES = 4 * 1024 * 1024;
const ATTACHMENT_MAX_TOTAL_BYTES = 12 * 1024 * 1024;

const ALLOWED_ATTACHMENT_EXTS: Record<string, { mime: string }> = {
  '.pdf': { mime: 'application/pdf' },
  '.doc': { mime: 'application/msword' },
  '.docx': { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  '.xls': { mime: 'application/vnd.ms-excel' },
  '.xlsx': { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  '.csv': { mime: 'text/csv' },
  '.txt': { mime: 'text/plain' },
  '.png': { mime: 'image/png' },
  '.jpg': { mime: 'image/jpeg' },
  '.jpeg': { mime: 'image/jpeg' },
  '.webp': { mime: 'image/webp' },
};

const incomingAttachmentSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().max(150).optional().default('application/octet-stream'),
  dataBase64: z.string().min(1).max(7_000_000),
});

function sanitizeDisplayFileName(raw: string): string {
  const base = path.basename(raw.replaceAll('\\', '/'));
  const cleaned = base.replace(/[\u0000-\u001f\u007f"<>:|?*]/g, '_').trim();
  return (cleaned || 'attachment').slice(0, 120);
}

function verifyAttachmentSignature(ext: string, buf: Buffer): boolean {
  if (buf.length === 0) return false;
  switch (ext) {
    case '.pdf':
      return buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === '%PDF';
    case '.png':
      return (
        buf.length >= 8 &&
        buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      );
    case '.jpg':
    case '.jpeg':
      return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case '.webp':
      return (
        buf.length >= 12 &&
        buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buf.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    case '.docx':
    case '.xlsx':
      return (
        buf.length >= 4 &&
        buf[0] === 0x50 &&
        buf[1] === 0x4b &&
        (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07)
      );
    case '.doc':
    case '.xls':
      return buf.length >= 4 && buf.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]));
    case '.txt':
    case '.csv':
      return !buf.subarray(0, Math.min(buf.length, 4096)).includes(0x00);
    default:
      return false;
  }
}

const ATTACHMENTS_DIR = path.resolve(UPLOADS_DIR, 'attachments');

function ensureAttachmentsDir(): void {
  if (!fs.existsSync(ATTACHMENTS_DIR)) {
    fs.mkdirSync(ATTACHMENTS_DIR, { recursive: true });
  }
}

function cleanupFiles(paths: string[]): void {
  for (const p of paths) {
    try {
      if (p.startsWith(ATTACHMENTS_DIR + path.sep) && fs.existsSync(p)) {
        fs.unlinkSync(p);
      }
    } catch {
      // ignore cleanup failure
    }
  }
}

function saveIncomingAttachments(
  incoming: Array<{ fileName: string; mimeType: string; dataBase64: string }> | undefined
): { saved: FormAttachment[]; writtenPaths: string[] } {
  if (!incoming || incoming.length === 0) return { saved: [], writtenPaths: [] };
  if (incoming.length > ATTACHMENT_MAX_FILES) {
    throw new Error(`You can attach up to ${ATTACHMENT_MAX_FILES} files per submission.`);
  }
  ensureAttachmentsDir();

  const saved: FormAttachment[] = [];
  const writtenPaths: string[] = [];
  let totalBytes = 0;

  try {
    for (const item of incoming) {
      const displayName = sanitizeDisplayFileName(item.fileName);
      const ext = path.extname(displayName).toLowerCase();
      const rule = ALLOWED_ATTACHMENT_EXTS[ext];
      if (!rule) {
        throw new Error(`Unsupported attachment type for "${displayName}".`);
      }

      const cleanBase64 = item.dataBase64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
      const buf = Buffer.from(cleanBase64, 'base64');
      if (buf.length === 0) {
        throw new Error(`Attachment "${displayName}" is empty.`);
      }
      if (buf.length > ATTACHMENT_MAX_FILE_BYTES) {
        throw new Error(`Attachment "${displayName}" exceeds the 4 MB file size limit.`);
      }
      totalBytes += buf.length;
      if (totalBytes > ATTACHMENT_MAX_TOTAL_BYTES) {
        throw new Error('Total attachment size exceeds the 12 MB limit.');
      }
      if (!verifyAttachmentSignature(ext, buf)) {
        throw new Error(`Attachment "${displayName}" does not match its declared file format.`);
      }

      const storedName = `att-${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
      const targetPath = path.resolve(ATTACHMENTS_DIR, storedName);
      if (!targetPath.startsWith(ATTACHMENTS_DIR + path.sep)) {
        throw new Error('Invalid attachment destination.');
      }

      fs.writeFileSync(targetPath, buf);
      writtenPaths.push(targetPath);

      saved.push({
        id: generateId('att'),
        fileName: displayName,
        mimeType: rule.mime,
        sizeBytes: buf.length,
        storedName,
        url: `/api/admin/attachments/${storedName}`,
      });
    }
    return { saved, writtenPaths };
  } catch (err) {
    cleanupFiles(writtenPaths);
    throw err;
  }
}

const rfqSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required.').max(120),
  companyName: z.string().trim().max(160).optional().default(''),
  email: z.string().trim().email('Please enter a valid email address.').max(180),
  phone: z.string().trim().max(50).optional().default(''),
  country: z.string().trim().max(100).optional().default(''),
  additionalRequirements: z.string().trim().max(4000).optional().default(''),
  idempotencyKey: z.string().trim().max(120).optional(),
  attachments: z.array(incomingAttachmentSchema).max(ATTACHMENT_MAX_FILES).optional().default([]),
  items: z
    .array(
      z.object({
        productId: z.string().trim().min(1),
        variantId: z.string().trim().optional(),
        quantity: z
          .number()
          .int('Quantity must be a whole number.')
          .min(1, 'Quantity must be at least 1.')
          .max(100000),
      })
    )
    .min(1, 'Please include at least one product in your quotation request.')
    .max(100),
});

const enquirySchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name is required.').max(120),
    companyName: z.string().trim().max(160).optional().default(''),
    email: z.string().trim().email('Please enter a valid email address.').max(180),
    phone: z.string().trim().max(50).optional().default(''),
    country: z.string().trim().max(100).optional().default(''),
    enquiryType: z.enum(['GENERAL', 'PRODUCT', 'SERVICE', 'QUOTATION']),
    categoryId: z.string().trim().optional().default(''),
    productId: z.string().trim().optional().default(''),
    serviceId: z.string().trim().optional().default(''),
    searchTerm: z.string().trim().max(120).optional().default(''),
    message: z.string().trim().max(5000).optional().default(''),
    idempotencyKey: z.string().trim().max(120).optional(),
    attachments: z.array(incomingAttachmentSchema).max(ATTACHMENT_MAX_FILES).optional().default([]),
  })
  .superRefine((data, ctx) => {
    if ((data.enquiryType === 'GENERAL' || data.enquiryType === 'SERVICE') && data.message.trim().length < 5) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['message'],
        message: 'Please provide a brief message describing your requirements.',
      });
    }
    if (data.enquiryType === 'SERVICE' && !data.serviceId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['serviceId'],
        message: 'Please select a service.',
      });
    }
  });

function resolveRuntimeEmailSettings(): EmailSettings {
  const base = store.getState().emailSettings;
  const envDefaultTo = (process.env.EMAIL_DEFAULT_TO || '').trim();
  if (!envDefaultTo) return base;

  const recipients = envDefaultTo
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (recipients.length === 0) return base;

  return {
    ...base,
    routing: {
      GENERAL: { ...base.routing.GENERAL, to: recipients },
      PRODUCT: { ...base.routing.PRODUCT, to: recipients },
      SERVICE: { ...base.routing.SERVICE, to: recipients },
      QUOTATION: { ...base.routing.QUOTATION, to: recipients },
    },
  };
}

function buildPublicBootstrap() {
  const state = store.getState();
  const publishedProducts = state.products.filter((p) => p.status === 'PUBLISHED');
  const categories = state.categories
    .filter((c) => c.status === 'PUBLISHED')
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((cat) => ({
      ...cat,
      productCount: publishedProducts.filter((p) => p.categoryId === cat.id).length,
    }));
  const services = state.services
    .filter((s) => s.status === 'PUBLISHED')
    .sort((a, b) => a.displayOrder - b.displayOrder);
  const banners = state.banners
    .filter((b) => b.status === 'PUBLISHED')
    .sort((a, b) => a.displayOrder - b.displayOrder);
  const navigation = state.navigation
    .filter((n) => n.visible)
    .sort((a, b) => a.displayOrder - b.displayOrder);

  const pagesMap: Record<string, unknown> = {};
  for (const page of state.pages.filter((p) => p.status === 'PUBLISHED')) {
    const { revisions: _rev, ...rest } = page;
    pagesMap[page.slug] = {
      ...rest,
      sections: [...rest.sections]
        .filter((s) => s.visible)
        .sort((a, b) => a.displayOrder - b.displayOrder),
    };
  }

  return {
    settings: {
      ...state.settings,
      footerCreditText: state.settings.footerCreditText ?? DEFAULT_FOOTER_CREDIT,
      partnersEyebrow: state.settings.partnersEyebrow ?? DEFAULT_PARTNERS_COPY.eyebrow,
      partnersHeadline: state.settings.partnersHeadline ?? DEFAULT_PARTNERS_COPY.headline,
      partnersDescription: state.settings.partnersDescription ?? DEFAULT_PARTNERS_COPY.description,
      whyChooseUsEyebrow: state.settings.whyChooseUsEyebrow ?? DEFAULT_WHY_CHOOSE_COPY.eyebrow,
      whyChooseUsHeadline: state.settings.whyChooseUsHeadline ?? DEFAULT_WHY_CHOOSE_COPY.headline,
      whyChooseUsDescription: state.settings.whyChooseUsDescription ?? DEFAULT_WHY_CHOOSE_COPY.description,
      quickConnect: resolveQuickConnect(state.settings.quickConnect),
    },
    theme: {
      ...state.theme,
      logoImageUrl: state.theme.logoImageUrl || DEFAULT_LOGO_URL,
      colorMode: state.theme.colorMode || 'light',
    },
    navigation,
    banners,
    bannerConfig: state.bannerConfig,
    categories,
    services,
    pages: pagesMap,
  };
}

function redactErrorText(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  let safe = raw.replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, 'postgresql://[redacted]');
  const smtpPass = (process.env.SMTP_PASS || '').trim();
  if (smtpPass.length >= 4) {
    safe = safe.split(smtpPass).join('[redacted]');
  }
  return safe;
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '16mb' }));
app.use(antiIndexMiddleware);
app.use(botProtectionMiddleware);
app.use('/api/public', publicApiHeadersMiddleware);

const publicSearchLimit = createBoundedRateLimiter({
  keyPrefix: 'vercel-pub-search',
  maxRequests: 90,
  windowMs: 60 * 1000,
});
const rfqLimit = createBoundedRateLimiter({
  keyPrefix: 'vercel-rfq',
  maxRequests: 15,
  windowMs: 10 * 60 * 1000,
});
const enquiryLimit = createBoundedRateLimiter({
  keyPrefix: 'vercel-enq',
  maxRequests: 20,
  windowMs: 10 * 60 * 1000,
});

app.get('/api/health', (_req, res) => {
  const emailSettings = resolveRuntimeEmailSettings();
  const provider = resolveActiveProvider(emailSettings.provider);
  const smtp = resolveSmtpConfig();
  return res.json({
    ok: true,
    neonConfigured: isNeonConfigured(),
    smtpConfigured: Boolean(smtp && smtp.user && smtp.pass),
    emailProviderActive: provider.provider !== 'none',
  });
});

app.get('/api/public/bootstrap', (_req, res) => {
  return res.json(buildPublicBootstrap());
});

app.get('/api/public/categories', (_req, res) => {
  const state = store.getState();
  const publishedProducts = state.products.filter((p) => p.status === 'PUBLISHED');
  const categories = state.categories
    .filter((c) => c.status === 'PUBLISHED')
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((cat) => ({
      ...cat,
      productCount: publishedProducts.filter((p) => p.categoryId === cat.id).length,
    }));
  return res.json({ categories });
});

app.get('/api/public/products', publicSearchLimit, (req, res) => {
  const state = store.getState();
  const search = String(req.query.q || '').trim().toLowerCase();
  const categorySlug = String(req.query.category || '').trim().toLowerCase();
  const sort = String(req.query.sort || 'order');
  const featured = req.query.featured === 'true';

  const catById = new Map(state.categories.filter((c) => c.status === 'PUBLISHED').map((c) => [c.id, c]));
  let list = state.products.filter((p) => p.status === 'PUBLISHED' && catById.has(p.categoryId));

  if (categorySlug && categorySlug !== 'all') {
    const matchedCat = Array.from(catById.values()).find((c) => c.slug.toLowerCase() === categorySlug);
    list = matchedCat ? list.filter((p) => p.categoryId === matchedCat.id) : [];
  }

  if (featured) {
    list = list.filter((p) => p.featured);
  }

  if (search) {
    list = list.filter((p) => {
      const catName = catById.get(p.categoryId)?.name || '';
      const haystack = [
        p.name,
        p.shortName || '',
        ...(p.acronyms || []),
        p.manufacturer || '',
        p.modelNumber || '',
        p.sku || '',
        p.shortDescription,
        catName,
        ...p.variants.flatMap((v) => [v.label, v.modelNumber || '', v.sku || '']),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(search);
    });
  }

  if (sort === 'name_asc') {
    list = [...list].sort((a, b) => a.name.localeCompare(b.name));
  } else if (sort === 'name_desc') {
    list = [...list].sort((a, b) => b.name.localeCompare(a.name));
  } else {
    list = [...list].sort((a, b) => {
      const ca = catById.get(a.categoryId)?.displayOrder ?? 99;
      const cb = catById.get(b.categoryId)?.displayOrder ?? 99;
      if (ca !== cb) return ca - cb;
      return a.displayOrder - b.displayOrder;
    });
  }

  const enriched = list.map((p) => ({
    ...p,
    categoryName: catById.get(p.categoryId)?.name || '',
    categorySlug: catById.get(p.categoryId)?.slug || '',
  }));

  return res.json({ products: enriched, total: enriched.length });
});

app.get('/api/public/products/:slug', (req, res) => {
  const state = store.getState();
  const product = state.products.find((p) => p.slug === req.params.slug && p.status === 'PUBLISHED');
  if (!product) {
    return res.status(404).json({ error: 'Product not found.' });
  }
  const category = state.categories.find((c) => c.id === product.categoryId && c.status === 'PUBLISHED');
  if (!category) {
    return res.status(404).json({ error: 'Product category unavailable.' });
  }
  const relatedProducts = state.products
    .filter((p) => p.status === 'PUBLISHED' && product.relatedProductIds.includes(p.id) && p.id !== product.id)
    .slice(0, 4)
    .map((rp) => ({
      ...rp,
      categoryName: state.categories.find((c) => c.id === rp.categoryId)?.name || '',
      categorySlug: state.categories.find((c) => c.id === rp.categoryId)?.slug || '',
    }));

  return res.json({
    product: {
      ...product,
      categoryName: category.name,
      categorySlug: category.slug,
    },
    relatedProducts,
  });
});

app.get('/api/public/services', (_req, res) => {
  const services = store
    .getState()
    .services.filter((s) => s.status === 'PUBLISHED')
    .sort((a, b) => a.displayOrder - b.displayOrder);
  return res.json({ services });
});

app.get('/api/public/services/:slug', (req, res) => {
  const service = store.getState().services.find((s) => s.slug === req.params.slug && s.status === 'PUBLISHED');
  if (!service) return res.status(404).json({ error: 'Service not found.' });
  return res.json({ service });
});

app.post('/api/public/rfq', rfqLimit, async (req, res) => {
  const parsed = rfqSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Please check your quotation details.',
      issues: parsed.error.issues,
    });
  }
  const input = parsed.data;
  let writtenPaths: string[] = [];

  try {
    const attachmentResult = saveIncomingAttachments(input.attachments);
    writtenPaths = attachmentResult.writtenPaths;

    const emailSettings = resolveRuntimeEmailSettings();
    const outcome = await processRfqSubmission({
      input: {
        fullName: input.fullName,
        companyName: input.companyName,
        email: input.email,
        phone: input.phone,
        country: input.country,
        additionalRequirements: input.additionalRequirements,
        idempotencyKey: input.idempotencyKey,
        items: input.items,
      },
      attachments: attachmentResult.saved,
      emailSettings,
    });

    if (outcome.duplicate) {
      cleanupFiles(writtenPaths);
      return res.status(200).json({
        referenceNumber: outcome.quotation.referenceNumber,
        quotation: outcome.quotation,
        emailStatus: outcome.emailStatus,
        ackEmailStatus: outcome.ackEmailStatus,
        duplicate: true,
      });
    }

    return res.status(201).json({
      referenceNumber: outcome.quotation.referenceNumber,
      quotation: outcome.quotation,
      emailStatus: outcome.emailStatus,
      ackEmailStatus: outcome.ackEmailStatus,
    });
  } catch (err) {
    cleanupFiles(writtenPaths);
    const message = redactErrorText(err);
    const isClientError =
      message.includes('no longer available') ||
      message.includes('attach up to') ||
      message.includes('attachment') ||
      message.includes('Attachment');
    if (!isClientError) {
      console.error('[api/public/rfq] Error:', message);
    }
    return res.status(isClientError ? 400 : 500).json({
      error: isClientError ? message : 'Unable to process quotation request. Please try again shortly.',
    });
  }
});

app.post('/api/public/enquiries', enquiryLimit, async (req, res) => {
  const parsed = enquirySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Please check your enquiry details.',
      issues: parsed.error.issues,
    });
  }
  const input = parsed.data;
  let writtenPaths: string[] = [];

  try {
    const attachmentResult = saveIncomingAttachments(input.attachments);
    writtenPaths = attachmentResult.writtenPaths;

    const emailSettings = resolveRuntimeEmailSettings();
    const outcome = await processEnquirySubmission({
      input: {
        enquiryType: input.enquiryType,
        fullName: input.fullName,
        companyName: input.companyName,
        email: input.email,
        phone: input.phone,
        country: input.country,
        categoryId: input.categoryId,
        productId: input.productId,
        serviceId: input.serviceId,
        searchTerm: input.searchTerm,
        message: input.message,
        idempotencyKey: input.idempotencyKey,
      },
      attachments: attachmentResult.saved,
      emailSettings,
    });

    if (outcome.duplicate) {
      cleanupFiles(writtenPaths);
      return res.status(200).json({
        referenceNumber: outcome.enquiry.referenceNumber,
        enquiry: outcome.enquiry,
        emailStatus: outcome.emailStatus,
        ackEmailStatus: outcome.ackEmailStatus,
        duplicate: true,
      });
    }

    return res.status(201).json({
      referenceNumber: outcome.enquiry.referenceNumber,
      enquiry: outcome.enquiry,
      emailStatus: outcome.emailStatus,
      ackEmailStatus: outcome.ackEmailStatus,
    });
  } catch (err) {
    cleanupFiles(writtenPaths);
    const message = redactErrorText(err);
    const isClientError =
      message.includes('attach up to') ||
      message.includes('attachment') ||
      message.includes('Attachment');
    if (!isClientError) {
      console.error('[api/public/enquiries] Error:', message);
    }
    return res.status(isClientError ? 400 : 500).json({
      error: isClientError ? message : 'Unable to submit enquiry. Please try again shortly.',
    });
  }
});

app.use('/api', (_req, res) => {
  return res.status(404).json({ error: 'API endpoint not found.' });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const status =
    typeof err === 'object' && err !== null && 'status' in err && Number.isInteger((err as { status?: unknown }).status)
      ? Number((err as { status: number }).status)
      : 500;
  console.error('[api] Unhandled error:', redactErrorText(err));
  if (res.headersSent) return;
  return res.status(status >= 400 && status < 600 ? status : 500).json({
    error: status === 413 ? 'Request payload is too large.' : status === 400 ? 'Invalid request body.' : 'Server error. Please try again shortly.',
  });
});

export default app;
