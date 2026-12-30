import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import type {
  EnquiryStatus,
  FormAttachment,
  PublicationStatus,
  QuotationStatus,
  SafeAdminUser,
  UserRole,
} from './shared/types.ts';
import {
  buildBrandedEmailHtml,
  buildEnquiryEmailLog,
  buildQuotationEmailLog,
  dispatchEmail,
} from './server/email.ts';
import {
  generateId,
  hashPassword,
  hashToken,
  sanitizeUser,
  store,
  UPLOADS_DIR,
  verifyPassword,
} from './server/store.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

interface AuthedRequest extends Request {
  adminUser?: SafeAdminUser;
  sessionTokenHash?: string;
}

// Simple in-memory rate limiter
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(keyPrefix: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const existing = rateBuckets.get(key);
    if (!existing || existing.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (existing.count >= maxRequests) {
      return res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
    }
    existing.count += 1;
    return next();
  };
}

function isSafeUrl(url: string | undefined): boolean {
  if (!url || !url.trim()) return true;
  const trimmed = url.trim();
  if (trimmed.startsWith('/')) return true;
  if (trimmed.startsWith('#')) return true;
  try {
    const parsed = new URL(trimmed);
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(parsed.protocol);
  } catch {
    return false;
  }
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96);
}

function csvCell(val: unknown): string {
  const s = String(val ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replaceAll('"', '""')}"`;
}

// Auth helpers
function getBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token.length >= 20 ? token : null;
}

function requireAuth(allowedRoles?: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const token = getBearerToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    const tokenHash = hashToken(token);
    const state = store.getState();
    const session = state.sessions.find((s) => s.tokenHash === tokenHash);
    if (!session || new Date(session.expiresAt).getTime() <= Date.now()) {
      return res.status(401).json({ error: 'Session expired. Please sign in again.' });
    }
    const user = state.users.find((u) => u.id === session.userId && u.active);
    if (!user) {
      return res.status(401).json({ error: 'Account unavailable. Please sign in again.' });
    }
    if (allowedRoles && !allowedRoles.includes(user.role)) {
      return res.status(403).json({ error: 'You do not have permission to perform this action.' });
    }
    req.adminUser = sanitizeUser(user);
    req.sessionTokenHash = tokenHash;
    return next();
  };
}

const CAN_VIEW_ADMIN: UserRole[] = ['SUPER_ADMIN', 'CONTENT_ADMIN', 'SALES_USER', 'READ_ONLY'];
const CAN_EDIT_CONTENT: UserRole[] = ['SUPER_ADMIN', 'CONTENT_ADMIN'];
const CAN_MANAGE_SALES: UserRole[] = ['SUPER_ADMIN', 'SALES_USER'];
const ONLY_SUPER_ADMIN: UserRole[] = ['SUPER_ADMIN'];

// Validation schemas
const safeUrlSchema = z
  .string()
  .max(500)
  .refine((v) => isSafeUrl(v), { message: 'URL must use http, https, mailto, tel, or a relative path.' });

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
      return buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case '.jpg':
    case '.jpeg':
      return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case '.webp':
      return buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
    case '.docx':
    case '.xlsx':
      return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07);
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
        quantity: z.number().int('Quantity must be a whole number.').min(1, 'Quantity must be at least 1.').max(100000),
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

const setupSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(180),
  password: z.string().min(10, 'Password must be at least 10 characters.').max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email().optional().default(''),
  password: z.string().min(1).max(200),
});

const ALLOWED_UPLOAD_MIMES: Record<string, { ext: string; kind: 'IMAGE' | 'VIDEO' | 'DOCUMENT'; maxBytes: number }> = {
  'image/jpeg': { ext: '.jpg', kind: 'IMAGE', maxBytes: 8 * 1024 * 1024 },
  'image/png': { ext: '.png', kind: 'IMAGE', maxBytes: 8 * 1024 * 1024 },
  'image/webp': { ext: '.webp', kind: 'IMAGE', maxBytes: 8 * 1024 * 1024 },
  'image/gif': { ext: '.gif', kind: 'IMAGE', maxBytes: 6 * 1024 * 1024 },
  'application/pdf': { ext: '.pdf', kind: 'DOCUMENT', maxBytes: 12 * 1024 * 1024 },
  'video/mp4': { ext: '.mp4', kind: 'VIDEO', maxBytes: 16 * 1024 * 1024 },
  'video/webm': { ext: '.webm', kind: 'VIDEO', maxBytes: 16 * 1024 * 1024 },
};

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Baseline security headers (keeping iframe preview compatible)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use(express.json({ limit: '20mb' }));

  // Serve uploaded files safely with path confinement
  app.get('/uploads/:filename', (req, res) => {
    const rawName = path.basename(req.params.filename);
    const resolved = path.resolve(UPLOADS_DIR, rawName);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
      return res.status(400).send('Invalid filename');
    }
    if (!fs.existsSync(resolved)) {
      return res.status(404).send('File not found');
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(resolved);
  });

  // Ensure copy of generated images works in production builds as well
  const srcImagesDir = path.resolve(__dirname, 'src/assets/images');
  if (fs.existsSync(srcImagesDir)) {
    app.use('/src/assets/images', express.static(srcImagesDir));
  }

  // Sitemap & Robots.txt
  app.get('/robots.txt', (_req, res) => {
    const base = (store.getState().settings.canonicalBaseUrl || '').replace(/\/$/, '');
    const lines = ['User-agent: *', 'Allow: /', 'Disallow: /admin', 'Disallow: /api/'];
    if (base) lines.push(`Sitemap: ${base}/sitemap.xml`);
    res.type('text/plain').send(lines.join('\n'));
  });

  app.get('/sitemap.xml', (_req, res) => {
    const state = store.getState();
    const base = (state.settings.canonicalBaseUrl || `http://localhost:${PORT}`).replace(/\/$/, '');
    const urls: string[] = [
      `${base}/`,
      `${base}/products`,
      `${base}/services`,
      `${base}/lets-talk`,
      `${base}/privacy-policy`,
      `${base}/terms-and-conditions`,
    ];
    for (const c of state.categories.filter((c) => c.status === 'PUBLISHED')) {
      urls.push(`${base}/products/category/${c.slug}`);
    }
    for (const p of state.products.filter((p) => p.status === 'PUBLISHED')) {
      urls.push(`${base}/products/${p.slug}`);
    }
    for (const s of state.services.filter((s) => s.status === 'PUBLISHED')) {
      urls.push(`${base}/services/${s.slug}`);
    }
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u.replaceAll('&', '&amp;')}</loc></url>`).join('\n')}
</urlset>`;
    res.type('application/xml').send(xml);
  });

  // ==========================================================
  // PUBLIC API
  // ==========================================================

  app.get('/api/public/bootstrap', (_req, res) => {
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
        sections: [...rest.sections].filter((s) => s.visible).sort((a, b) => a.displayOrder - b.displayOrder),
      };
    }

    return res.json({
      settings: state.settings,
      theme: state.theme,
      navigation,
      banners,
      bannerConfig: state.bannerConfig,
      categories,
      services,
      pages: pagesMap,
    });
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

  app.get('/api/public/products', (req, res) => {
    const state = store.getState();
    const search = String(req.query.q || '').trim().toLowerCase();
    const categorySlug = String(req.query.category || '').trim().toLowerCase();
    const sort = String(req.query.sort || 'order');
    const featured = req.query.featured === 'true';

    const catById = new Map(state.categories.filter((c) => c.status === 'PUBLISHED').map((c) => [c.id, c]));
    let list = state.products.filter((p) => p.status === 'PUBLISHED' && catById.has(p.categoryId));

    if (categorySlug && categorySlug !== 'all') {
      const matchedCat = Array.from(catById.values()).find((c) => c.slug.toLowerCase() === categorySlug);
      if (matchedCat) {
        list = list.filter((p) => p.categoryId === matchedCat.id);
      } else {
        list = [];
      }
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

  app.post('/api/public/rfq', rateLimit('rfq', 15, 10 * 60 * 1000), async (req, res) => {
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
      const existingDup = input.idempotencyKey
        ? store.getState().quotations.find((q) => q.idempotencyKey === input.idempotencyKey)
        : undefined;
      if (existingDup) {
        return res.status(200).json({
          referenceNumber: existingDup.referenceNumber,
          quotation: existingDup,
          emailStatus: existingDup.emailStatus,
          duplicate: true,
        });
      }

      const attachmentResult = saveIncomingAttachments(input.attachments);
      writtenPaths = attachmentResult.writtenPaths;

      const result = await store.mutate((draft) => {
        // Duplicate submission protection via idempotencyKey
        if (input.idempotencyKey) {
          const dup = draft.quotations.find((q) => q.idempotencyKey === input.idempotencyKey);
          if (dup) {
            return { quotation: dup, duplicate: true };
          }
        }

        // Verify products & variants against database and merge duplicates
        const mergedMap = new Map<string, { productId: string; variantId?: string; quantity: number }>();
        for (const item of input.items) {
          const key = `${item.productId}::${item.variantId || ''}`;
          const prev = mergedMap.get(key);
          if (prev) {
            prev.quantity += item.quantity;
          } else {
            mergedMap.set(key, { ...item });
          }
        }

        const snapshots = Array.from(mergedMap.values()).map((item) => {
          const prod = draft.products.find((p) => p.id === item.productId && p.status === 'PUBLISHED');
          if (!prod) {
            throw new Error('One or more selected products are no longer available.');
          }
          const cat = draft.categories.find((c) => c.id === prod.categoryId);
          const variant = item.variantId ? prod.variants.find((v) => v.id === item.variantId) : undefined;
          return {
            id: generateId('qi'),
            productId: prod.id,
            productSlug: prod.slug,
            productName: prod.name,
            categoryName: cat?.name || 'Catalogue',
            variantId: variant?.id,
            modelLabel: variant?.label,
            modelNumber: variant?.modelNumber || prod.modelNumber,
            sku: variant?.sku || prod.sku,
            quantity: item.quantity,
          };
        });

        const now = new Date().toISOString();
        const referenceNumber = store.nextRfqReference(draft);
        const quotation = {
          id: generateId('rfq'),
          referenceNumber,
          fullName: input.fullName,
          companyName: input.companyName || undefined,
          email: input.email,
          phone: input.phone || undefined,
          country: input.country || undefined,
          additionalRequirements: input.additionalRequirements || undefined,
          attachments: attachmentResult.saved.length > 0 ? attachmentResult.saved : undefined,
          items: snapshots,
          status: 'NEW' as QuotationStatus,
          internalNotes: [],
          statusHistory: [
            {
              id: generateId('sh'),
              fromStatus: 'NONE',
              toStatus: 'NEW',
              changedBy: 'Customer Portal',
              note: 'Quotation request submitted online.',
              changedAt: now,
            },
          ],
          emailStatus: 'QUEUED' as const,
          idempotencyKey: input.idempotencyKey,
          createdAt: now,
          updatedAt: now,
        };

        draft.quotations.unshift(quotation);
        return { quotation, duplicate: false };
      });

      if (result.duplicate) {
        cleanupFiles(writtenPaths);
        return res.status(200).json({
          referenceNumber: result.quotation.referenceNumber,
          quotation: result.quotation,
          emailStatus: result.quotation.emailStatus,
          duplicate: true,
        });
      }

      // Queue & attempt email dispatch honestly
      const emailPayload = buildQuotationEmailLog(result.quotation, store.getState().emailSettings);
      const dispatchResult = await dispatchEmail({
        settings: store.getState().emailSettings,
        to: emailPayload.to,
        cc: emailPayload.cc,
        replyTo: emailPayload.replyTo,
        subject: emailPayload.subject,
        htmlBody: emailPayload.htmlBody,
      });

      await store.mutate((draft) => {
        const q = draft.quotations.find((x) => x.id === result.quotation.id);
        if (q) q.emailStatus = dispatchResult.status;
        const now = new Date().toISOString();
        draft.emailLogs.unshift({
          id: generateId('eml'),
          ...emailPayload,
          status: dispatchResult.status,
          providerUsed: dispatchResult.providerUsed,
          errorMessage: dispatchResult.errorMessage,
          attempts: 1,
          createdAt: now,
          lastAttemptAt: now,
        });
      });

      return res.status(201).json({
        referenceNumber: result.quotation.referenceNumber,
        quotation: { ...result.quotation, emailStatus: dispatchResult.status },
        emailStatus: dispatchResult.status,
      });
    } catch (err) {
      cleanupFiles(writtenPaths);
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to process quotation request.',
      });
    }
  });

  app.post('/api/public/enquiries', rateLimit('enq', 20, 10 * 60 * 1000), async (req, res) => {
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
      const existingDup = input.idempotencyKey
        ? store.getState().enquiries.find((e) => e.idempotencyKey === input.idempotencyKey)
        : undefined;
      if (existingDup) {
        return res.status(200).json({
          referenceNumber: existingDup.referenceNumber,
          enquiry: existingDup,
          emailStatus: existingDup.emailStatus,
          duplicate: true,
        });
      }

      const attachmentResult = saveIncomingAttachments(input.attachments);
      writtenPaths = attachmentResult.writtenPaths;

      const result = await store.mutate((draft) => {
        if (input.idempotencyKey) {
          const dup = draft.enquiries.find((e) => e.idempotencyKey === input.idempotencyKey);
          if (dup) return { enquiry: dup, duplicate: true };
        }

        const category = input.categoryId ? draft.categories.find((c) => c.id === input.categoryId) : undefined;
        const product = input.productId ? draft.products.find((p) => p.id === input.productId) : undefined;
        const service = input.serviceId ? draft.services.find((s) => s.id === input.serviceId) : undefined;
        const now = new Date().toISOString();
        const referenceNumber = store.nextEnquiryReference(draft);

        const enquiry = {
          id: generateId('enq'),
          referenceNumber,
          enquiryType: input.enquiryType,
          fullName: input.fullName,
          companyName: input.companyName || undefined,
          email: input.email,
          phone: input.phone || undefined,
          country: input.country || undefined,
          categoryId: category?.id || product?.categoryId,
          categoryName:
            category?.name ||
            (product ? draft.categories.find((c) => c.id === product.categoryId)?.name : undefined),
          productId: product?.id,
          productName: product?.name,
          serviceId: service?.id,
          serviceName: service?.title,
          searchTerm: input.searchTerm || undefined,
          message: input.message,
          attachments: attachmentResult.saved.length > 0 ? attachmentResult.saved : undefined,
          status: 'NEW' as EnquiryStatus,
          internalNotes: [],
          statusHistory: [
            {
              id: generateId('sh'),
              fromStatus: 'NONE',
              toStatus: 'NEW',
              changedBy: 'Customer Portal',
              note: 'Enquiry submitted online.',
              changedAt: now,
            },
          ],
          emailStatus: 'QUEUED' as const,
          idempotencyKey: input.idempotencyKey,
          createdAt: now,
          updatedAt: now,
        };

        draft.enquiries.unshift(enquiry);
        return { enquiry, duplicate: false };
      });

      if (result.duplicate) {
        cleanupFiles(writtenPaths);
        return res.status(200).json({
          referenceNumber: result.enquiry.referenceNumber,
          enquiry: result.enquiry,
          emailStatus: result.enquiry.emailStatus,
          duplicate: true,
        });
      }

      const emailPayload = buildEnquiryEmailLog(result.enquiry, store.getState().emailSettings);
      const dispatchResult = await dispatchEmail({
        settings: store.getState().emailSettings,
        to: emailPayload.to,
        cc: emailPayload.cc,
        replyTo: emailPayload.replyTo,
        subject: emailPayload.subject,
        htmlBody: emailPayload.htmlBody,
      });

      await store.mutate((draft) => {
        const e = draft.enquiries.find((x) => x.id === result.enquiry.id);
        if (e) e.emailStatus = dispatchResult.status;
        const now = new Date().toISOString();
        draft.emailLogs.unshift({
          id: generateId('eml'),
          ...emailPayload,
          status: dispatchResult.status,
          providerUsed: dispatchResult.providerUsed,
          errorMessage: dispatchResult.errorMessage,
          attempts: 1,
          createdAt: now,
          lastAttemptAt: now,
        });
      });

      return res.status(201).json({
        referenceNumber: result.enquiry.referenceNumber,
        enquiry: { ...result.enquiry, emailStatus: dispatchResult.status },
        emailStatus: dispatchResult.status,
      });
    } catch (err) {
      cleanupFiles(writtenPaths);
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to submit enquiry.',
      });
    }
  });

  // ==========================================================
  // AUTHENTICATION API (Scrypt + Bearer Session Tokens)
  // ==========================================================

  app.get('/api/auth/status', (_req, res) => {
    const state = store.getState();
    const hasEnvPasscode = Boolean(process.env.ADMIN_BOOTSTRAP_PASSCODE && process.env.ADMIN_BOOTSTRAP_PASSCODE.trim());
    const hasUsers = state.users.length > 0;
    return res.json({
      needsSetup: !hasUsers && !hasEnvPasscode,
      hasEnvPasscode,
    });
  });

  app.post('/api/auth/setup', rateLimit('auth-setup', 10, 15 * 60 * 1000), async (req, res) => {
    const hasEnvPasscode = Boolean(process.env.ADMIN_BOOTSTRAP_PASSCODE && process.env.ADMIN_BOOTSTRAP_PASSCODE.trim());
    if (hasEnvPasscode) {
      return res.status(409).json({
        error: 'An administrator passcode is configured in server environment variables. Please sign in directly.',
      });
    }
    const parsed = setupSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid setup data.' });
    }

    try {
      const created = await store.mutate((draft) => {
        if (draft.users.length > 0) {
          throw new Error('ALREADY_CLAIMED');
        }
        const now = new Date().toISOString();
        const { hash, salt } = hashPassword(parsed.data.password);
        const user = {
          id: generateId('usr'),
          name: parsed.data.name,
          email: parsed.data.email.toLowerCase(),
          role: 'SUPER_ADMIN' as UserRole,
          active: true,
          passwordHash: hash,
          passwordSalt: salt,
          createdAt: now,
          updatedAt: now,
          lastLoginAt: now,
        };
        draft.users.push(user);

        const token = crypto.randomBytes(32).toString('base64url');
        draft.sessions.push({
          tokenHash: hashToken(token),
          userId: user.id,
          createdAt: now,
          expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
        });

        store.appendAudit(draft, sanitizeUser(user), 'SETUP', 'USER', 'Initial Super Admin account claimed.', user.id);
        return { token, user: sanitizeUser(user) };
      });
      return res.status(201).json(created);
    } catch (err) {
      if (err instanceof Error && err.message === 'ALREADY_CLAIMED') {
        return res.status(409).json({ error: 'Administrator setup has already been completed. Please sign in.' });
      }
      return res.status(500).json({ error: 'Unable to complete administrator setup.' });
    }
  });

  app.post('/api/auth/login', rateLimit('auth-login', 15, 10 * 60 * 1000), async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please enter valid credentials.' });
    }
    const { email, password } = parsed.data;
    const envPasscode = (process.env.ADMIN_BOOTSTRAP_PASSCODE || '').trim();

    // Check env override passcode first using constant-time compare
    if (envPasscode && password.length === envPasscode.length) {
      const a = Buffer.from(password, 'utf8');
      const b = Buffer.from(envPasscode, 'utf8');
      if (crypto.timingSafeEqual(a, b)) {
        const result = await store.mutate((draft) => {
          const now = new Date().toISOString();
          let user = draft.users.find((u) => u.role === 'SUPER_ADMIN');
          if (!user) {
            const { hash, salt } = hashPassword(crypto.randomBytes(24).toString('hex'));
            user = {
              id: 'usr-env-admin',
              name: 'Super Administrator',
              email: email.toLowerCase() || 'admin@mrcint.com',
              role: 'SUPER_ADMIN',
              active: true,
              passwordHash: hash,
              passwordSalt: salt,
              createdAt: now,
              updatedAt: now,
              lastLoginAt: now,
            };
            draft.users.push(user);
          } else {
            user.lastLoginAt = now;
          }
          const token = crypto.randomBytes(32).toString('base64url');
          draft.sessions.push({
            tokenHash: hashToken(token),
            userId: user.id,
            createdAt: now,
            expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
          });
          store.appendAudit(draft, sanitizeUser(user), 'LOGIN', 'SESSION', 'Administrator signed in.');
          return { token, user: sanitizeUser(user) };
        });
        return res.json(result);
      }
    }

    const state = store.getState();
    const matched = state.users.find((u) => u.email.toLowerCase() === email.toLowerCase() && u.active);
    if (!matched || !verifyPassword(password, matched.passwordHash, matched.passwordSalt)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const result = await store.mutate((draft) => {
      const now = new Date().toISOString();
      const user = draft.users.find((u) => u.id === matched.id);
      if (!user) throw new Error('User not found');
      user.lastLoginAt = now;
      draft.sessions = draft.sessions.filter((s) => new Date(s.expiresAt).getTime() > Date.now());
      const token = crypto.randomBytes(32).toString('base64url');
      draft.sessions.push({
        tokenHash: hashToken(token),
        userId: user.id,
        createdAt: now,
        expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
      });
      store.appendAudit(draft, sanitizeUser(user), 'LOGIN', 'SESSION', 'User signed in to CMS.');
      return { token, user: sanitizeUser(user) };
    });

    return res.json(result);
  });

  app.post('/api/auth/logout', requireAuth(CAN_VIEW_ADMIN), async (req: AuthedRequest, res) => {
    await store.mutate((draft) => {
      draft.sessions = draft.sessions.filter((s) => s.tokenHash !== req.sessionTokenHash);
      if (req.adminUser) {
        store.appendAudit(draft, req.adminUser, 'LOGOUT', 'SESSION', 'User signed out of CMS.');
      }
    });
    return res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth(CAN_VIEW_ADMIN), (req: AuthedRequest, res) => {
    return res.json({ user: req.adminUser });
  });

  // ==========================================================
  // ADMIN CMS API (RBAC Protected)
  // ==========================================================

  app.get('/api/admin/dashboard', requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    const state = store.getState();
    const totalProducts = state.products.length;
    const publishedProducts = state.products.filter((p) => p.status === 'PUBLISHED').length;
    const totalCategories = state.categories.length;
    const totalServices = state.services.length;
    const totalEnquiries = state.enquiries.length;
    const newEnquiries = state.enquiries.filter((e) => e.status === 'NEW').length;
    const pendingQuotations = state.quotations.filter(
      (q) => q.status === 'NEW' || q.status === 'UNDER_REVIEW' || q.status === 'QUOTED'
    ).length;
    const closedQuotations = state.quotations.filter((q) => q.status === 'CLOSED' || q.status === 'ACCEPTED').length;

    // Product request frequency from actual quotations & product enquiries
    const productCounts = new Map<string, { name: string; count: number }>();
    for (const q of state.quotations) {
      for (const item of q.items) {
        const cur = productCounts.get(item.productName) || { name: item.productName, count: 0 };
        cur.count += item.quantity;
        productCounts.set(item.productName, cur);
      }
    }
    for (const e of state.enquiries) {
      if (e.productName) {
        const cur = productCounts.get(e.productName) || { name: e.productName, count: 0 };
        cur.count += 1;
        productCounts.set(e.productName, cur);
      }
    }

    const serviceCounts = new Map<string, { name: string; count: number }>();
    for (const e of state.enquiries) {
      if (e.serviceName) {
        const cur = serviceCounts.get(e.serviceName) || { name: e.serviceName, count: 0 };
        cur.count += 1;
        serviceCounts.set(e.serviceName, cur);
      }
    }

    // Build 7-day trend from real records
    const trendDays: Array<{ date: string; enquiries: number; quotations: number }> = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dayKey = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      trendDays.push({
        date: label,
        enquiries: state.enquiries.filter((e) => e.createdAt.slice(0, 10) === dayKey).length,
        quotations: state.quotations.filter((q) => q.createdAt.slice(0, 10) === dayKey).length,
      });
    }

    const recentSubmissions = [
      ...state.quotations.slice(0, 6).map((q) => ({
        id: q.id,
        type: 'QUOTATION' as const,
        referenceNumber: q.referenceNumber,
        customerName: q.fullName,
        companyName: q.companyName || '',
        status: q.status,
        summary: `${q.items.length} item${q.items.length === 1 ? '' : 's'} requested`,
        createdAt: q.createdAt,
      })),
      ...state.enquiries.slice(0, 6).map((e) => ({
        id: e.id,
        type: 'ENQUIRY' as const,
        referenceNumber: e.referenceNumber,
        customerName: e.fullName,
        companyName: e.companyName || '',
        status: e.status,
        summary: e.serviceName || e.productName || `${e.enquiryType} enquiry`,
        createdAt: e.createdAt,
      })),
    ]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 8);

    return res.json({
      metrics: {
        totalProducts,
        publishedProducts,
        totalCategories,
        totalServices,
        totalEnquiries,
        newEnquiries,
        pendingQuotations,
        closedQuotations,
      },
      trends: trendDays,
      topProducts: Array.from(productCounts.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 5),
      topServices: Array.from(serviceCounts.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 5),
      recentSubmissions,
    });
  });

  // Categories
  app.get('/api/admin/categories', requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    const state = store.getState();
    const list = [...state.categories]
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((c) => ({
        ...c,
        productCount: state.products.filter((p) => p.categoryId === c.id).length,
      }));
    return res.json({ categories: list });
  });

  app.post('/api/admin/categories', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(100),
      slug: z.string().trim().optional(),
      shortDescription: z.string().trim().max(500).default(''),
      imageUrl: safeUrlSchema.default(''),
      displayOrder: z.number().int().min(0).default(1),
      status: z.enum(['PUBLISHED', 'DRAFT', 'ARCHIVED']).default('PUBLISHED'),
      seoTitle: z.string().trim().max(160).optional(),
      seoDescription: z.string().trim().max(320).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid category.' });

    const created = await store.mutate((draft) => {
      const slug = slugify(parsed.data.slug || parsed.data.name);
      if (!slug) throw new Error('Invalid category slug.');
      const exists = draft.categories.some((c) => c.slug === slug);
      const finalSlug = exists ? `${slug}-${Date.now().toString().slice(-4)}` : slug;
      const now = new Date().toISOString();
      const category = {
        id: generateId('cat'),
        slug: finalSlug,
        name: parsed.data.name,
        shortDescription: parsed.data.shortDescription,
        imageUrl: parsed.data.imageUrl,
        displayOrder: parsed.data.displayOrder,
        status: parsed.data.status as PublicationStatus,
        seoTitle: parsed.data.seoTitle,
        seoDescription: parsed.data.seoDescription,
        createdAt: now,
        updatedAt: now,
      };
      draft.categories.push(category);
      store.appendAudit(draft, req.adminUser!, 'CREATE', 'CATEGORY', `Created category "${category.name}".`, category.id);
      return category;
    });
    return res.status(201).json({ category: created });
  });

  app.put('/api/admin/categories/:id', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(100),
      slug: z.string().trim().optional(),
      shortDescription: z.string().trim().max(500).default(''),
      imageUrl: safeUrlSchema.default(''),
      displayOrder: z.number().int().min(0).default(1),
      status: z.enum(['PUBLISHED', 'DRAFT', 'ARCHIVED']).default('PUBLISHED'),
      seoTitle: z.string().trim().max(160).optional(),
      seoDescription: z.string().trim().max(320).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid category.' });

    try {
      const updated = await store.mutate((draft) => {
        const cat = draft.categories.find((c) => c.id === req.params.id);
        if (!cat) throw new Error('NOT_FOUND');
        cat.name = parsed.data.name;
        if (parsed.data.slug) cat.slug = slugify(parsed.data.slug) || cat.slug;
        cat.shortDescription = parsed.data.shortDescription;
        cat.imageUrl = parsed.data.imageUrl;
        cat.displayOrder = parsed.data.displayOrder;
        cat.status = parsed.data.status as PublicationStatus;
        cat.seoTitle = parsed.data.seoTitle;
        cat.seoDescription = parsed.data.seoDescription;
        cat.updatedAt = new Date().toISOString();
        store.appendAudit(draft, req.adminUser!, 'UPDATE', 'CATEGORY', `Updated category "${cat.name}".`, cat.id);
        return cat;
      });
      return res.json({ category: updated });
    } catch {
      return res.status(404).json({ error: 'Category not found.' });
    }
  });

  app.delete('/api/admin/categories/:id', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    try {
      await store.mutate((draft) => {
        const hasProducts = draft.products.some((p) => p.categoryId === req.params.id && p.status !== 'ARCHIVED');
        if (hasProducts) {
          throw new Error('HAS_PRODUCTS');
        }
        const idx = draft.categories.findIndex((c) => c.id === req.params.id);
        if (idx === -1) throw new Error('NOT_FOUND');
        const [removed] = draft.categories.splice(idx, 1);
        store.appendAudit(draft, req.adminUser!, 'DELETE', 'CATEGORY', `Deleted category "${removed.name}".`, removed.id);
      });
      return res.json({ ok: true });
    } catch (err) {
      if (err instanceof Error && err.message === 'HAS_PRODUCTS') {
        return res.status(409).json({ error: 'Archive or reassign products in this category before deleting it.' });
      }
      return res.status(404).json({ error: 'Category not found.' });
    }
  });

  // Products
  const productSchema = z.object({
    name: z.string().trim().min(2).max(160),
    slug: z.string().trim().optional(),
    categoryId: z.string().trim().min(1),
    shortName: z.string().trim().max(40).optional().default(''),
    acronyms: z.array(z.string().trim().max(40)).optional().default([]),
    manufacturer: z.string().trim().max(100).optional().default(''),
    modelNumber: z.string().trim().max(100).optional().default(''),
    sku: z.string().trim().max(100).optional().default(''),
    shortDescription: z.string().trim().max(500).default(''),
    description: z.string().trim().max(5000).default(''),
    applications: z.array(z.string().trim().max(200)).optional().default([]),
    imageUrl: safeUrlSchema.default(''),
    gallery: z.array(safeUrlSchema).optional().default([]),
    variants: z
      .array(
        z.object({
          id: z.string().trim().min(1),
          label: z.string().trim().min(1).max(120),
          modelNumber: z.string().trim().max(100).optional(),
          sku: z.string().trim().max(100).optional(),
        })
      )
      .optional()
      .default([]),
    specifications: z
      .array(
        z.object({
          id: z.string().trim().min(1),
          name: z.string().trim().min(1).max(120),
          value: z.string().trim().min(1).max(240),
          unit: z.string().trim().max(40).optional(),
          displayOrder: z.number().int().min(0).default(0),
        })
      )
      .optional()
      .default([]),
    documents: z
      .array(
        z.object({
          id: z.string().trim().min(1),
          title: z.string().trim().min(1).max(160),
          url: safeUrlSchema,
          fileType: z.string().trim().max(20).default('PDF'),
          fileSizeLabel: z.string().trim().max(30).optional(),
        })
      )
      .optional()
      .default([]),
    relatedProductIds: z.array(z.string().trim()).optional().default([]),
    featured: z.boolean().optional().default(false),
    displayOrder: z.number().int().min(0).default(1),
    status: z.enum(['PUBLISHED', 'DRAFT', 'ARCHIVED']).default('DRAFT'),
    seoTitle: z.string().trim().max(160).optional(),
    seoDescription: z.string().trim().max(320).optional(),
  });

  app.get('/api/admin/products', requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    const state = store.getState();
    const list = [...state.products]
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((p) => ({
        ...p,
        categoryName: state.categories.find((c) => c.id === p.categoryId)?.name || 'Unassigned',
      }));
    return res.json({ products: list });
  });

  app.post('/api/admin/products', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    const parsed = productSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid product.' });

    try {
      const created = await store.mutate((draft) => {
        if (!draft.categories.some((c) => c.id === parsed.data.categoryId)) {
          throw new Error('INVALID_CATEGORY');
        }
        const baseSlug = slugify(parsed.data.slug || parsed.data.name) || `product-${Date.now()}`;
        const finalSlug = draft.products.some((p) => p.slug === baseSlug)
          ? `${baseSlug}-${Date.now().toString().slice(-4)}`
          : baseSlug;
        const now = new Date().toISOString();
        const product = {
          id: generateId('prod'),
          slug: finalSlug,
          ...parsed.data,
          createdAt: now,
          updatedAt: now,
        };
        draft.products.push(product);
        store.appendAudit(draft, req.adminUser!, 'CREATE', 'PRODUCT', `Created product "${product.name}".`, product.id);
        return product;
      });
      return res.status(201).json({ product: created });
    } catch {
      return res.status(400).json({ error: 'Selected category does not exist.' });
    }
  });

  app.put('/api/admin/products/:id', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    const parsed = productSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid product.' });

    try {
      const updated = await store.mutate((draft) => {
        const prod = draft.products.find((p) => p.id === req.params.id);
        if (!prod) throw new Error('NOT_FOUND');
        if (!draft.categories.some((c) => c.id === parsed.data.categoryId)) throw new Error('INVALID_CATEGORY');
        const nextSlug = parsed.data.slug ? slugify(parsed.data.slug) || prod.slug : prod.slug;
        Object.assign(prod, parsed.data, {
          slug: nextSlug,
          updatedAt: new Date().toISOString(),
        });
        store.appendAudit(draft, req.adminUser!, 'UPDATE', 'PRODUCT', `Updated product "${prod.name}".`, prod.id);
        return prod;
      });
      return res.json({ product: updated });
    } catch (err) {
      if (err instanceof Error && err.message === 'INVALID_CATEGORY') {
        return res.status(400).json({ error: 'Selected category does not exist.' });
      }
      return res.status(404).json({ error: 'Product not found.' });
    }
  });

  app.post('/api/admin/products/:id/duplicate', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    try {
      const dup = await store.mutate((draft) => {
        const src = draft.products.find((p) => p.id === req.params.id);
        if (!src) throw new Error('NOT_FOUND');
        const now = new Date().toISOString();
        const copy = {
          ...structuredClone(src),
          id: generateId('prod'),
          name: `${src.name} (Copy)`,
          slug: `${src.slug}-copy-${Date.now().toString().slice(-4)}`,
          status: 'DRAFT' as PublicationStatus,
          createdAt: now,
          updatedAt: now,
        };
        draft.products.push(copy);
        store.appendAudit(draft, req.adminUser!, 'DUPLICATE', 'PRODUCT', `Duplicated product "${src.name}".`, copy.id);
        return copy;
      });
      return res.status(201).json({ product: dup });
    } catch {
      return res.status(404).json({ error: 'Product not found.' });
    }
  });

  // Services
  const serviceSchema = z.object({
    numberLabel: z.string().trim().max(10).default('01'),
    title: z.string().trim().min(2).max(160),
    slug: z.string().trim().optional(),
    shortDescription: z.string().trim().max(600).default(''),
    detailedDescription: z.string().trim().max(5000).default(''),
    highlights: z.array(z.string().trim().max(200)).optional().default([]),
    imageUrl: safeUrlSchema.default(''),
    iconName: z.string().trim().max(50).default('Compass'),
    ctaLabel: z.string().trim().max(60).default('Enquire Now'),
    displayOrder: z.number().int().min(0).default(1),
    status: z.enum(['PUBLISHED', 'DRAFT', 'ARCHIVED']).default('PUBLISHED'),
    seoTitle: z.string().trim().max(160).optional(),
    seoDescription: z.string().trim().max(320).optional(),
  });

  app.get('/api/admin/services', requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    const services = [...store.getState().services].sort((a, b) => a.displayOrder - b.displayOrder);
    return res.json({ services });
  });

  app.post('/api/admin/services', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    const parsed = serviceSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid service.' });

    const created = await store.mutate((draft) => {
      const slug = slugify(parsed.data.slug || parsed.data.title) || `service-${Date.now()}`;
      const now = new Date().toISOString();
      const service = {
        id: generateId('srv'),
        slug: draft.services.some((s) => s.slug === slug) ? `${slug}-${Date.now().toString().slice(-4)}` : slug,
        ...parsed.data,
        createdAt: now,
        updatedAt: now,
      };
      draft.services.push(service);
      store.appendAudit(draft, req.adminUser!, 'CREATE', 'SERVICE', `Created service "${service.title}".`, service.id);
      return service;
    });
    return res.status(201).json({ service: created });
  });

  app.put('/api/admin/services/:id', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    const parsed = serviceSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid service.' });

    try {
      const updated = await store.mutate((draft) => {
        const srv = draft.services.find((s) => s.id === req.params.id);
        if (!srv) throw new Error('NOT_FOUND');
        Object.assign(srv, parsed.data, {
          slug: parsed.data.slug ? slugify(parsed.data.slug) || srv.slug : srv.slug,
          updatedAt: new Date().toISOString(),
        });
        store.appendAudit(draft, req.adminUser!, 'UPDATE', 'SERVICE', `Updated service "${srv.title}".`, srv.id);
        return srv;
      });
      return res.json({ service: updated });
    } catch {
      return res.status(404).json({ error: 'Service not found.' });
    }
  });

  // Banners
  const bannerSchema = z.object({
    label: z.string().trim().max(80).default(''),
    headline: z.string().trim().min(2).max(160),
    description: z.string().trim().max(500).default(''),
    mediaType: z.enum(['IMAGE', 'VIDEO']).default('IMAGE'),
    desktopImageUrl: safeUrlSchema.default(''),
    mobileImageUrl: safeUrlSchema.optional().default(''),
    videoUrl: safeUrlSchema.optional().default(''),
    videoPosterUrl: safeUrlSchema.optional().default(''),
    primaryCtaLabel: z.string().trim().max(60).default('Explore Products'),
    primaryCtaLink: safeUrlSchema.default('/products'),
    secondaryCtaLabel: z.string().trim().max(60).default('Request a Quote'),
    secondaryCtaLink: safeUrlSchema.default('/request-quote'),
    textAlignment: z.enum(['left', 'center']).default('left'),
    overlayOpacity: z.number().min(0).max(0.95).default(0.75),
    transitionDurationMs: z.number().int().min(300).max(2000).default(900),
    animationStyle: z.enum(['crossfade', 'zoom', 'slide']).default('crossfade'),
    displayOrder: z.number().int().min(0).default(1),
    status: z.enum(['PUBLISHED', 'DRAFT', 'ARCHIVED']).default('PUBLISHED'),
  });

  app.get('/api/admin/banners', requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    const state = store.getState();
    return res.json({
      banners: [...state.banners].sort((a, b) => a.displayOrder - b.displayOrder),
      config: state.bannerConfig,
    });
  });

  app.post('/api/admin/banners', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    const parsed = bannerSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid banner.' });
    const created = await store.mutate((draft) => {
      const now = new Date().toISOString();
      const banner = { id: generateId('banner'), ...parsed.data, createdAt: now, updatedAt: now };
      draft.banners.push(banner);
      store.appendAudit(draft, req.adminUser!, 'CREATE', 'BANNER', `Created banner "${banner.headline}".`, banner.id);
      return banner;
    });
    return res.status(201).json({ banner: created });
  });

  app.put('/api/admin/banners/config', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    const schema = z.object({
      autoplay: z.boolean(),
      intervalMs: z.number().int().min(3000).max(20000),
      pauseOnHover: z.boolean(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid banner configuration.' });
    const config = await store.mutate((draft) => {
      draft.bannerConfig = parsed.data;
      store.appendAudit(draft, req.adminUser!, 'UPDATE', 'BANNER_CONFIG', 'Updated hero banner slider settings.');
      return draft.bannerConfig;
    });
    return res.json({ config });
  });

  app.put('/api/admin/banners/:id', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    const parsed = bannerSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid banner.' });
    try {
      const updated = await store.mutate((draft) => {
        const b = draft.banners.find((x) => x.id === req.params.id);
        if (!b) throw new Error('NOT_FOUND');
        Object.assign(b, parsed.data, { updatedAt: new Date().toISOString() });
        store.appendAudit(draft, req.adminUser!, 'UPDATE', 'BANNER', `Updated banner "${b.headline}".`, b.id);
        return b;
      });
      return res.json({ banner: updated });
    } catch {
      return res.status(404).json({ error: 'Banner not found.' });
    }
  });

  app.delete('/api/admin/banners/:id', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    await store.mutate((draft) => {
      const idx = draft.banners.findIndex((b) => b.id === req.params.id);
      if (idx !== -1) {
        const [removed] = draft.banners.splice(idx, 1);
        store.appendAudit(draft, req.adminUser!, 'DELETE', 'BANNER', `Deleted banner "${removed.headline}".`, removed.id);
      }
    });
    return res.json({ ok: true });
  });

  // Pages & Revisions
  app.get('/api/admin/pages', requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    return res.json({ pages: store.getState().pages });
  });

  app.put('/api/admin/pages/:id', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    const schema = z.object({
      title: z.string().trim().min(1).max(200),
      seoTitle: z.string().trim().max(200).default(''),
      seoDescription: z.string().trim().max(400).default(''),
      status: z.enum(['PUBLISHED', 'DRAFT', 'ARCHIVED']).default('PUBLISHED'),
      revisionNote: z.string().trim().max(200).optional(),
      sections: z.array(
        z.object({
          id: z.string().trim().min(1),
          key: z.string().trim().min(1),
          label: z.string().trim().max(100).optional(),
          title: z.string().trim().max(200).default(''),
          subtitle: z.string().trim().max(400).optional(),
          body: z.string().trim().max(5000).optional(),
          secondaryBody: z.string().trim().max(5000).optional(),
          imageUrl: safeUrlSchema.optional(),
          ctaLabel: z.string().trim().max(80).optional(),
          ctaLink: safeUrlSchema.optional(),
          secondaryCtaLabel: z.string().trim().max(80).optional(),
          secondaryCtaLink: safeUrlSchema.optional(),
          visible: z.boolean().default(true),
          displayOrder: z.number().int().min(0).default(1),
        })
      ),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid page data.' });

    try {
      const updated = await store.mutate((draft) => {
        const page = draft.pages.find((p) => p.id === req.params.id);
        if (!page) throw new Error('NOT_FOUND');
        const now = new Date().toISOString();
        // Save revision snapshot before overwriting
        page.revisions.unshift({
          id: generateId('rev'),
          pageId: page.id,
          savedAt: now,
          savedBy: req.adminUser!.name,
          note: parsed.data.revisionNote || 'Updated page content',
          snapshot: {
            title: page.title,
            seoTitle: page.seoTitle,
            seoDescription: page.seoDescription,
            status: page.status,
            sections: structuredClone(page.sections),
          },
        });
        if (page.revisions.length > 25) page.revisions = page.revisions.slice(0, 25);

        page.title = parsed.data.title;
        page.seoTitle = parsed.data.seoTitle;
        page.seoDescription = parsed.data.seoDescription;
        page.status = parsed.data.status;
        page.sections = parsed.data.sections;
        page.updatedAt = now;
        store.appendAudit(draft, req.adminUser!, 'UPDATE', 'PAGE', `Updated page "${page.name}".`, page.id);
        return page;
      });
      return res.json({ page: updated });
    } catch {
      return res.status(404).json({ error: 'Page not found.' });
    }
  });

  app.post('/api/admin/pages/:id/restore/:revId', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    try {
      const restored = await store.mutate((draft) => {
        const page = draft.pages.find((p) => p.id === req.params.id);
        if (!page) throw new Error('NOT_FOUND');
        const rev = page.revisions.find((r) => r.id === req.params.revId);
        if (!rev) throw new Error('REV_NOT_FOUND');
        page.title = rev.snapshot.title;
        page.seoTitle = rev.snapshot.seoTitle;
        page.seoDescription = rev.snapshot.seoDescription;
        page.status = rev.snapshot.status;
        page.sections = structuredClone(rev.snapshot.sections);
        page.updatedAt = new Date().toISOString();
        store.appendAudit(draft, req.adminUser!, 'RESTORE', 'PAGE', `Restored revision on "${page.name}".`, page.id);
        return page;
      });
      return res.json({ page: restored });
    } catch {
      return res.status(404).json({ error: 'Revision not found.' });
    }
  });

  // Enquiries
  app.get('/api/admin/enquiries', requireAuth(CAN_VIEW_ADMIN), (req, res) => {
    const state = store.getState();
    const type = String(req.query.type || 'ALL');
    const status = String(req.query.status || 'ALL');
    const search = String(req.query.q || '').trim().toLowerCase();

    let list = [...state.enquiries];
    if (type !== 'ALL') list = list.filter((e) => e.enquiryType === type);
    if (status !== 'ALL') list = list.filter((e) => e.status === status);
    if (search) {
      list = list.filter((e) =>
        [e.referenceNumber, e.fullName, e.companyName || '', e.email, e.productName || '', e.serviceName || '', e.message]
          .join(' ')
          .toLowerCase()
          .includes(search)
      );
    }
    return res.json({ enquiries: list });
  });

  app.get('/api/admin/enquiries/export.csv', requireAuth(['SUPER_ADMIN', 'SALES_USER', 'READ_ONLY']), (_req, res) => {
    const rows = [
      ['Reference', 'Type', 'Status', 'Full Name', 'Company', 'Email', 'Phone', 'Country', 'Product', 'Service', 'Email Status', 'Submitted'],
      ...store.getState().enquiries.map((e) => [
        e.referenceNumber,
        e.enquiryType,
        e.status,
        e.fullName,
        e.companyName || '',
        e.email,
        e.phone || '',
        e.country || '',
        e.productName || '',
        e.serviceName || '',
        e.emailStatus,
        e.createdAt,
      ]),
    ];
    const csv = rows.map((r) => r.map(csvCell).join(',')).join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="mrc-enquiries.csv"');
    return res.send(csv);
  });

  app.put('/api/admin/enquiries/:id', requireAuth(CAN_MANAGE_SALES), async (req: AuthedRequest, res) => {
    const schema = z.object({
      status: z.enum(['NEW', 'ASSIGNED', 'IN_PROGRESS', 'AWAITING_CUSTOMER', 'RESOLVED', 'CLOSED']).optional(),
      assignedUserId: z.string().trim().optional(),
      followUpDate: z.string().trim().optional(),
      noteText: z.string().trim().max(2000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid update payload.' });

    try {
      const updated = await store.mutate((draft) => {
        const enq = draft.enquiries.find((e) => e.id === req.params.id);
        if (!enq) throw new Error('NOT_FOUND');
        const now = new Date().toISOString();
        if (parsed.data.status && parsed.data.status !== enq.status) {
          enq.statusHistory.unshift({
            id: generateId('sh'),
            fromStatus: enq.status,
            toStatus: parsed.data.status,
            changedBy: req.adminUser!.name,
            changedAt: now,
          });
          enq.status = parsed.data.status;
        }
        if (parsed.data.assignedUserId !== undefined) enq.assignedUserId = parsed.data.assignedUserId || undefined;
        if (parsed.data.followUpDate !== undefined) enq.followUpDate = parsed.data.followUpDate || undefined;
        if (parsed.data.noteText) {
          enq.internalNotes.unshift({
            id: generateId('note'),
            authorName: req.adminUser!.name,
            text: parsed.data.noteText,
            createdAt: now,
          });
        }
        enq.updatedAt = now;
        store.appendAudit(draft, req.adminUser!, 'UPDATE', 'ENQUIRY', `Updated enquiry ${enq.referenceNumber}.`, enq.id);
        return enq;
      });
      return res.json({ enquiry: updated });
    } catch {
      return res.status(404).json({ error: 'Enquiry not found.' });
    }
  });

  // Quotations
  app.get('/api/admin/quotations', requireAuth(CAN_VIEW_ADMIN), (req, res) => {
    const state = store.getState();
    const status = String(req.query.status || 'ALL');
    const search = String(req.query.q || '').trim().toLowerCase();
    let list = [...state.quotations];
    if (status !== 'ALL') list = list.filter((q) => q.status === status);
    if (search) {
      list = list.filter((q) =>
        [
          q.referenceNumber,
          q.fullName,
          q.companyName || '',
          q.email,
          ...q.items.map((i) => i.productName),
        ]
          .join(' ')
          .toLowerCase()
          .includes(search)
      );
    }
    return res.json({ quotations: list });
  });

  app.get('/api/admin/quotations/export.csv', requireAuth(['SUPER_ADMIN', 'SALES_USER', 'READ_ONLY']), (_req, res) => {
    const rows = [
      ['Reference', 'Status', 'Full Name', 'Company', 'Email', 'Phone', 'Country', 'Items', 'Email Status', 'Submitted'],
      ...store.getState().quotations.map((q) => [
        q.referenceNumber,
        q.status,
        q.fullName,
        q.companyName || '',
        q.email,
        q.phone || '',
        q.country || '',
        q.items.map((i) => `${i.productName} x${i.quantity}`).join('; '),
        q.emailStatus,
        q.createdAt,
      ]),
    ];
    const csv = rows.map((r) => r.map(csvCell).join(',')).join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="mrc-quotations.csv"');
    return res.send(csv);
  });

  app.put('/api/admin/quotations/:id', requireAuth(CAN_MANAGE_SALES), async (req: AuthedRequest, res) => {
    const schema = z.object({
      status: z.enum(['NEW', 'UNDER_REVIEW', 'QUOTED', 'ACCEPTED', 'DECLINED', 'CLOSED']).optional(),
      assignedUserId: z.string().trim().optional(),
      followUpDate: z.string().trim().optional(),
      noteText: z.string().trim().max(2000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid update payload.' });

    try {
      const updated = await store.mutate((draft) => {
        const q = draft.quotations.find((x) => x.id === req.params.id);
        if (!q) throw new Error('NOT_FOUND');
        const now = new Date().toISOString();
        if (parsed.data.status && parsed.data.status !== q.status) {
          q.statusHistory.unshift({
            id: generateId('sh'),
            fromStatus: q.status,
            toStatus: parsed.data.status,
            changedBy: req.adminUser!.name,
            changedAt: now,
          });
          q.status = parsed.data.status;
        }
        if (parsed.data.assignedUserId !== undefined) q.assignedUserId = parsed.data.assignedUserId || undefined;
        if (parsed.data.followUpDate !== undefined) q.followUpDate = parsed.data.followUpDate || undefined;
        if (parsed.data.noteText) {
          q.internalNotes.unshift({
            id: generateId('note'),
            authorName: req.adminUser!.name,
            text: parsed.data.noteText,
            createdAt: now,
          });
        }
        q.updatedAt = now;
        store.appendAudit(draft, req.adminUser!, 'UPDATE', 'QUOTATION', `Updated quotation ${q.referenceNumber}.`, q.id);
        return q;
      });
      return res.json({ quotation: updated });
    } catch {
      return res.status(404).json({ error: 'Quotation not found.' });
    }
  });

  // Authenticated Download for Enquiry / RFQ Attachments
  app.get('/api/admin/attachments/:storedName', requireAuth(CAN_VIEW_ADMIN), (req, res) => {
    const rawName = path.basename(req.params.storedName);
    if (!/^att-[a-zA-Z0-9._-]+$/.test(rawName)) {
      return res.status(400).json({ error: 'Invalid attachment reference.' });
    }
    const resolved = path.resolve(ATTACHMENTS_DIR, rawName);
    if (!resolved.startsWith(ATTACHMENTS_DIR + path.sep)) {
      return res.status(400).json({ error: 'Invalid attachment path.' });
    }
    if (!fs.existsSync(resolved)) {
      return res.status(404).json({ error: 'Attachment not found.' });
    }
    const state = store.getState();
    const match =
      state.enquiries.flatMap((e) => e.attachments || []).find((a) => a.storedName === rawName) ||
      state.quotations.flatMap((q) => q.attachments || []).find((a) => a.storedName === rawName);
    const downloadName = sanitizeDisplayFileName(match?.fileName || rawName);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', `attachment; filename="${downloadName.replaceAll('"', '')}"`);
    if (match?.mimeType) {
      res.setHeader('Content-Type', match.mimeType);
    }
    return res.sendFile(resolved);
  });

  // Media Library & Safe Upload
  app.get('/api/admin/media', requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    return res.json({ media: store.getState().media });
  });

  app.post('/api/admin/media/upload', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    const schema = z.object({
      title: z.string().trim().min(1).max(160),
      mimeType: z.string().trim(),
      dataBase64: z.string().min(1),
      altText: z.string().trim().max(240).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid upload payload.' });

    const rule = ALLOWED_UPLOAD_MIMES[parsed.data.mimeType];
    if (!rule) {
      return res.status(400).json({ error: 'Unsupported file type. Upload JPG, PNG, WebP, GIF, PDF, MP4, or WebM.' });
    }

    const base64Clean = parsed.data.dataBase64.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(base64Clean, 'base64');
    if (buffer.length === 0 || buffer.length > rule.maxBytes) {
      return res.status(400).json({
        error: `File size exceeds limit (${Math.round(rule.maxBytes / (1024 * 1024))} MB).`,
      });
    }

    const safeFileName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${rule.ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, safeFileName);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      return res.status(400).json({ error: 'Invalid destination path.' });
    }

    fs.writeFileSync(targetPath, buffer);
    const asset = await store.mutate((draft) => {
      const entry = {
        id: generateId('media'),
        title: parsed.data.title,
        url: `/uploads/${safeFileName}`,
        mimeType: parsed.data.mimeType,
        kind: rule.kind,
        sizeBytes: buffer.length,
        altText: parsed.data.altText,
        source: 'UPLOADED' as const,
        createdAt: new Date().toISOString(),
      };
      draft.media.unshift(entry);
      store.appendAudit(draft, req.adminUser!, 'UPLOAD', 'MEDIA', `Uploaded media "${entry.title}".`, entry.id);
      return entry;
    });
    return res.status(201).json({ asset });
  });

  app.delete('/api/admin/media/:id', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    await store.mutate((draft) => {
      const idx = draft.media.findIndex((m) => m.id === req.params.id);
      if (idx !== -1) {
        const [removed] = draft.media.splice(idx, 1);
        if (removed.source === 'UPLOADED' && removed.url.startsWith('/uploads/')) {
          const fileName = path.basename(removed.url);
          const resolved = path.resolve(UPLOADS_DIR, fileName);
          if (resolved.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(resolved)) {
            try {
              fs.unlinkSync(resolved);
            } catch {
              // ignore unlink error
            }
          }
        }
        store.appendAudit(draft, req.adminUser!, 'DELETE', 'MEDIA', `Removed media "${removed.title}".`, removed.id);
      }
    });
    return res.json({ ok: true });
  });

  // Navigation
  app.get('/api/admin/navigation', requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    return res.json({ navigation: store.getState().navigation });
  });

  app.put('/api/admin/navigation', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    const schema = z.object({
      items: z.array(
        z.object({
          id: z.string().trim().min(1),
          label: z.string().trim().min(1).max(60),
          url: safeUrlSchema,
          location: z.enum(['HEADER', 'FOOTER_COMPANY', 'FOOTER_LEGAL']),
          description: z.string().trim().max(200).optional(),
          parentId: z.string().trim().optional(),
          displayOrder: z.number().int().min(0),
          visible: z.boolean(),
        })
      ),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid navigation.' });
    const navigation = await store.mutate((draft) => {
      draft.navigation = parsed.data.items;
      store.appendAudit(draft, req.adminUser!, 'UPDATE', 'NAVIGATION', 'Updated site navigation links.');
      return draft.navigation;
    });
    return res.json({ navigation });
  });

  // Theme & Appearance
  app.get('/api/admin/theme', requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    return res.json({ theme: store.getState().theme });
  });

  app.put('/api/admin/theme', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    const hexSchema = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Colors must be 6-digit hex codes.');
    const schema = z.object({
      ivoryBg: hexSchema,
      ivoryWarmBg: hexSchema,
      sandBg: hexSchema,
      champagneGold: hexSchema,
      primaryRed: hexSchema,
      primaryRedHover: hexSchema,
      primaryRedPressed: hexSchema,
      buttonRadiusPx: z.number().int().min(0).max(24),
      headingFont: z.string().trim().min(2).max(80),
      bodyFont: z.string().trim().min(2).max(80),
      headerStyle: z.enum(['transparent_hero', 'solid_ivory']),
      footerBg: hexSchema,
      animationsEnabled: z.boolean(),
      logoText: z.string().trim().min(2).max(80),
      logoImageUrl: safeUrlSchema.optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid theme.' });
    const theme = await store.mutate((draft) => {
      draft.theme = { ...parsed.data, updatedAt: new Date().toISOString() };
      store.appendAudit(draft, req.adminUser!, 'UPDATE', 'THEME', 'Updated site theme and appearance.');
      return draft.theme;
    });
    return res.json({ theme });
  });

  // General Settings & SEO
  app.get('/api/admin/settings', requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    return res.json({ settings: store.getState().settings });
  });

  app.put('/api/admin/settings', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    const schema = z.object({
      companyName: z.string().trim().min(2).max(120),
      companyIntro: z.string().trim().max(600),
      address: z.string().trim().max(240),
      directionsUrl: safeUrlSchema,
      email: z.string().trim().email(),
      mobile: z.string().trim().max(40),
      mobileHref: safeUrlSchema,
      landline: z.string().trim().max(40),
      landlineHref: safeUrlSchema,
      copyrightText: z.string().trim().max(200),
      maintenanceMode: z.boolean(),
      defaultSeoTitle: z.string().trim().max(200),
      defaultSeoDescription: z.string().trim().max(400),
      canonicalBaseUrl: safeUrlSchema,
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings.' });
    const settings = await store.mutate((draft) => {
      draft.settings = { ...parsed.data, updatedAt: new Date().toISOString() };
      store.appendAudit(draft, req.adminUser!, 'UPDATE', 'SETTINGS', 'Updated global company and SEO settings.');
      return draft.settings;
    });
    return res.json({ settings });
  });

  // Email Settings & Logs
  app.get('/api/admin/email-settings', requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    const state = store.getState();
    const envConfigured = Boolean(process.env.RESEND_API_KEY || process.env.SMTP_HOST);
    return res.json({
      emailSettings: state.emailSettings,
      envConfigured,
      detectedProvider: process.env.RESEND_API_KEY ? 'resend' : process.env.SMTP_HOST ? 'smtp' : 'none',
    });
  });

  app.put('/api/admin/email-settings', requireAuth(ONLY_SUPER_ADMIN), async (req: AuthedRequest, res) => {
    const ruleSchema = z.object({
      to: z.array(z.string().trim().email()).min(1),
      cc: z.array(z.string().trim().email()).default([]),
      subjectTemplate: z.string().trim().min(3).max(200),
      sendAcknowledgement: z.boolean(),
      acknowledgementSubject: z.string().trim().min(3).max(200),
    });
    const schema = z.object({
      provider: z.enum(['none', 'smtp', 'resend']),
      fromName: z.string().trim().max(100),
      fromEmail: z.string().trim().email(),
      routing: z.object({
        GENERAL: ruleSchema,
        PRODUCT: ruleSchema,
        SERVICE: ruleSchema,
        QUOTATION: ruleSchema,
      }),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid email settings.' });
    const emailSettings = await store.mutate((draft) => {
      draft.emailSettings = { ...parsed.data, updatedAt: new Date().toISOString() };
      store.appendAudit(draft, req.adminUser!, 'UPDATE', 'EMAIL_SETTINGS', 'Updated email routing settings.');
      return draft.emailSettings;
    });
    return res.json({ emailSettings });
  });

  app.get('/api/admin/email-logs', requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    return res.json({ logs: store.getState().emailLogs });
  });

  app.post('/api/admin/email-logs/:id/retry', requireAuth(['SUPER_ADMIN', 'SALES_USER']), async (req: AuthedRequest, res) => {
    const log = store.getState().emailLogs.find((l) => l.id === req.params.id);
    if (!log) return res.status(404).json({ error: 'Email log not found.' });
    const result = await dispatchEmail({
      settings: store.getState().emailSettings,
      to: log.to,
      cc: log.cc,
      replyTo: log.replyTo,
      subject: log.subject,
      htmlBody: log.htmlBody,
    });
    const updated = await store.mutate((draft) => {
      const target = draft.emailLogs.find((l) => l.id === log.id);
      if (!target) throw new Error('NOT_FOUND');
      target.status = result.status;
      target.providerUsed = result.providerUsed;
      target.errorMessage = result.errorMessage;
      target.attempts += 1;
      target.lastAttemptAt = new Date().toISOString();
      if (target.relatedType === 'QUOTATION') {
        const q = draft.quotations.find((x) => x.id === target.relatedId);
        if (q) q.emailStatus = result.status;
      } else if (target.relatedType === 'ENQUIRY') {
        const e = draft.enquiries.find((x) => x.id === target.relatedId);
        if (e) e.emailStatus = result.status;
      }
      store.appendAudit(draft, req.adminUser!, 'RETRY_EMAIL', 'EMAIL', `Retried notification ${target.referenceNumber} (${result.status}).`, target.id);
      return target;
    });
    return res.json({ log: updated });
  });

  app.post('/api/admin/email/test', requireAuth(ONLY_SUPER_ADMIN), async (req: AuthedRequest, res) => {
    const schema = z.object({ toEmail: z.string().trim().email() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please enter a valid recipient email address.' });
    const htmlBody = buildBrandedEmailHtml({
      heading: 'Email Configuration Test',
      referenceNumber: 'TEST-CHECK',
      submittedAt: new Date().toUTCString(),
      intro: 'This is a verification message sent from the MRC International CMS.',
      rows: [{ label: 'Initiated By', value: req.adminUser!.name }],
    });
    const result = await dispatchEmail({
      settings: store.getState().emailSettings,
      to: [parsed.data.toEmail],
      subject: 'MRC International | Email Configuration Test',
      htmlBody,
    });
    await store.mutate((draft) => {
      const now = new Date().toISOString();
      draft.emailLogs.unshift({
        id: generateId('eml'),
        relatedType: 'TEST',
        relatedId: 'test',
        referenceNumber: 'TEST-CHECK',
        to: [parsed.data.toEmail],
        cc: [],
        subject: 'MRC International | Email Configuration Test',
        htmlBody,
        status: result.status,
        providerUsed: result.providerUsed,
        errorMessage: result.errorMessage,
        attempts: 1,
        createdAt: now,
        lastAttemptAt: now,
      });
    });
    return res.json({ result });
  });

  // Users & Roles (Super Admin)
  app.get('/api/admin/users', requireAuth(ONLY_SUPER_ADMIN), (_req, res) => {
    return res.json({ users: store.getState().users.map(sanitizeUser) });
  });

  app.post('/api/admin/users', requireAuth(ONLY_SUPER_ADMIN), async (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(100),
      email: z.string().trim().email().max(180),
      role: z.enum(['SUPER_ADMIN', 'CONTENT_ADMIN', 'SALES_USER', 'READ_ONLY']),
      password: z.string().min(10).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid user data.' });
    try {
      const user = await store.mutate((draft) => {
        if (draft.users.some((u) => u.email.toLowerCase() === parsed.data.email.toLowerCase())) {
          throw new Error('DUPLICATE_EMAIL');
        }
        const now = new Date().toISOString();
        const { hash, salt } = hashPassword(parsed.data.password);
        const record = {
          id: generateId('usr'),
          name: parsed.data.name,
          email: parsed.data.email.toLowerCase(),
          role: parsed.data.role as UserRole,
          active: true,
          passwordHash: hash,
          passwordSalt: salt,
          createdAt: now,
          updatedAt: now,
        };
        draft.users.push(record);
        store.appendAudit(draft, req.adminUser!, 'CREATE', 'USER', `Added user ${record.email} (${record.role}).`, record.id);
        return sanitizeUser(record);
      });
      return res.status(201).json({ user });
    } catch {
      return res.status(409).json({ error: 'A user with this email already exists.' });
    }
  });

  app.put('/api/admin/users/:id', requireAuth(ONLY_SUPER_ADMIN), async (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(100),
      role: z.enum(['SUPER_ADMIN', 'CONTENT_ADMIN', 'SALES_USER', 'READ_ONLY']),
      active: z.boolean(),
      newPassword: z.string().min(10).max(128).optional().or(z.literal('')),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid user update.' });
    try {
      const user = await store.mutate((draft) => {
        const record = draft.users.find((u) => u.id === req.params.id);
        if (!record) throw new Error('NOT_FOUND');
        record.name = parsed.data.name;
        record.role = parsed.data.role;
        record.active = parsed.data.active;
        if (parsed.data.newPassword) {
          const { hash, salt } = hashPassword(parsed.data.newPassword);
          record.passwordHash = hash;
          record.passwordSalt = salt;
        }
        record.updatedAt = new Date().toISOString();
        if (!record.active) {
          draft.sessions = draft.sessions.filter((s) => s.userId !== record.id);
        }
        store.appendAudit(draft, req.adminUser!, 'UPDATE', 'USER', `Updated user ${record.email}.`, record.id);
        return sanitizeUser(record);
      });
      return res.json({ user });
    } catch {
      return res.status(404).json({ error: 'User not found.' });
    }
  });

  // Audit Logs
  app.get('/api/admin/audit-logs', requireAuth(ONLY_SUPER_ADMIN), (_req, res) => {
    return res.json({ logs: store.getState().auditLogs });
  });

  // Unmatched API routes return JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Vite middleware in dev vs static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MRC International server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
