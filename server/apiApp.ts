import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import type {
  EmailDeliveryLog,
  EnquiryStatus,
  FormAttachment,
  PublicationStatus,
  QuotationStatus,
  SafeAdminUser,
  UserRole,
} from '../shared/types.ts';
import {
  buildBrandedEmailHtml,
  buildPasswordResetEmailHtml,
  defaultMailboxAddress,
  dispatchEmail,
  resolveActiveProvider,
  resolveRuntimeEmailSettings,
  resolveSmtpConfig,
  themeToEmailColors,
} from './email.ts';
import {
  describeDbErrorHint,
  findAttachmentInNeon,
  getEmailLogByIdFromNeon,
  getSubmissionAttachmentsFromNeon,
  isNeonConfigured,
  listCustomersFromNeon,
  listEmailLogsFromNeon,
  listEnquiriesFromNeon,
  listQuotationsFromNeon,
  reserveEmailLogInNeon,
  updateEmailLogResultInNeon,
  updateEnquiryInNeon,
  updateQuotationInNeon,
} from './neonDb.ts';
import {
  cleanupAttachmentFiles,
  enquirySchema,
  isSpamSubmission,
  loadSavedEmailAttachments,
  redactErrorText,
  rfqSchema,
  sanitizeDisplayFileName,
  saveIncomingAttachments,
} from './submissionHelpers.ts';
import { processEnquirySubmission, processRfqSubmission } from './submissions.ts';
import {
  DEFAULT_FOOTER_CREDIT,
  DEFAULT_LOGO_URL,
  DEFAULT_PARTNERS_COPY,
  DEFAULT_WEBSITE_SETTINGS,
  DEFAULT_WHY_CHOOSE_COPY,
  resolveCorePillars,
  resolveHomeMetrics,
  resolveHomeModules,
  resolvePartnerBrands,
  resolvePartnerships,
  resolvePurposeCards,
  resolveQuickConnect,
  resolveReferencePrefixes,
  resolveSeoSettings,
  resolveSiteUiCopy,
} from '../shared/defaults.ts';
import {
  addNavItem,
  moveNavItem,
  normalizeLocationOrders,
  removeNavItem,
  updateNavItem,
} from '../shared/navigation.ts';
import {
  createSessionExpiry,
  isSessionExpired,
  parseStatelessSessionPayload,
  SESSION_INACTIVITY_MS,
  shouldTouchSession,
  signStatelessSessionToken,
  touchSessionRecord,
  verifyStatelessSessionToken,
} from './auth.ts';
import {
  deleteStoredMediaObject,
  findMediaAssetReferences,
  getActiveMediaProvider,
  isDurableMediaConfigured,
  uploadMediaAsset,
} from './mediaStorage.ts';
import {
  generateId,
  hashPassword,
  hashToken,
  sanitizeUser,
  store,
  UPLOADS_DIR,
  verifyPassword,
} from './store.ts';
import {
  antiIndexMiddleware,
  botProtectionMiddleware,
  createBoundedRateLimiter,
  DISCOVERY_PATHS,
  publicApiHeadersMiddleware,
} from './botProtection.ts';

const SESSION_TTL_MS = SESSION_INACTIVITY_MS;

interface AuthedRequest extends Request {
  adminUser?: SafeAdminUser;
  sessionTokenHash?: string;
  sessionExpiresAt?: string;
}

function rateLimit(keyPrefix: string, maxRequests: number, windowMs: number) {
  return createBoundedRateLimiter({ keyPrefix, maxRequests, windowMs });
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

function getSigningSecret(userPasswordHash?: string): string {
  const envSecret = (process.env.SESSION_SECRET || '').trim();
  if (envSecret.length >= 12) return envSecret;
  const envPasscode = (process.env.ADMIN_BOOTSTRAP_PASSCODE || '').trim();
  if (envPasscode.length > 0) return `passcode:${envPasscode}:${userPasswordHash || ''}`;
  return userPasswordHash ? `user:${userPasswordHash}` : '';
}

function issueSessionToken(
  user: { id: string; email: string; name: string; role: UserRole; passwordHash: string },
  nowMs: number,
  expiresAtMs: number
): string {
  const secret = getSigningSecret(user.passwordHash);
  if (secret) {
    return signStatelessSessionToken(
      {
        uid: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        iat: nowMs,
        exp: expiresAtMs,
      },
      secret
    );
  }
  return crypto.randomBytes(32).toString('base64url');
}

function requireAuth(allowedRoles?: UserRole[]) {
  return async (req: AuthedRequest, res: Response, next: NextFunction) => {
    const token = getBearerToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    const tokenHash = hashToken(token);
    const state = store.getState();
    const nowMs = Date.now();
    const isServerlessRuntime = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);

    // 1. Check HMAC-signed stateless token (ensures logins work seamlessly across serverless instances)
    if (token.startsWith('v1.')) {
      const unverified = parseStatelessSessionPayload(token);
      if (!unverified) {
        return res.status(401).json({ error: 'Session expired due to inactivity. Please sign in again.' });
      }
      const matchedUser = state.users.find((u) => u.id === unverified.uid && u.active);
      const envPasscode = (process.env.ADMIN_BOOTSTRAP_PASSCODE || '').trim();

      let secret = '';
      let resolvedUser: SafeAdminUser | null = null;
      if (matchedUser) {
        secret = getSigningSecret(matchedUser.passwordHash);
        resolvedUser = sanitizeUser(matchedUser);
      } else if (unverified.uid === 'usr-env-admin' && envPasscode) {
        secret = getSigningSecret('');
        resolvedUser = {
          id: 'usr-env-admin',
          name: unverified.name || 'Super Administrator',
          email: unverified.email || defaultMailboxAddress('admin'),
          role: 'SUPER_ADMIN',
          active: true,
          createdAt: new Date(unverified.iat).toISOString(),
          updatedAt: new Date(unverified.iat).toISOString(),
          lastLoginAt: new Date(unverified.iat).toISOString(),
        };
      }

      const verified = resolvedUser && secret ? verifyStatelessSessionToken(token, secret, nowMs) : null;
      if (!verified || !resolvedUser) {
        return res.status(401).json({ error: 'Session expired due to inactivity. Please sign in again.' });
      }

      // On persistent single-server Node runtimes, enforce server-side session revocation on logout
      const session = state.sessions.find((s) => s.tokenHash === tokenHash);
      if (!isServerlessRuntime && (!session || isSessionExpired(session, nowMs))) {
        return res.status(401).json({ error: 'Session expired due to inactivity. Please sign in again.' });
      }

      if (allowedRoles && !allowedRoles.includes(resolvedUser.role)) {
        return res.status(403).json({ error: 'You do not have permission to perform this action.' });
      }

      let nextExpiresAt = new Date(verified.exp).toISOString();
      if (session && shouldTouchSession(session, nowMs)) {
        try {
          nextExpiresAt = await store.mutate((draft) => {
            const targetIdx = draft.sessions.findIndex((s) => s.tokenHash === tokenHash);
            if (targetIdx === -1) return new Date(verified.exp).toISOString();
            const touched = touchSessionRecord(draft.sessions[targetIdx], nowMs);
            draft.sessions[targetIdx] = touched;
            return touched.expiresAt;
          });
        } catch {
          nextExpiresAt = new Date(verified.exp).toISOString();
        }
      }

      req.adminUser = resolvedUser;
      req.sessionTokenHash = tokenHash;
      req.sessionExpiresAt = nextExpiresAt;
      return next();
    }

    // 2. Legacy opaque session token lookup
    const session = state.sessions.find((s) => s.tokenHash === tokenHash);
    if (!session || isSessionExpired(session, nowMs)) {
      if (session) {
        await store
          .mutate((draft) => {
            draft.sessions = draft.sessions.filter((s) => !isSessionExpired(s, nowMs));
          })
          .catch(() => {});
      }
      return res.status(401).json({ error: 'Session expired due to inactivity. Please sign in again.' });
    }
    const user = state.users.find((u) => u.id === session.userId && u.active);
    if (!user) {
      return res.status(401).json({ error: 'Account unavailable. Please sign in again.' });
    }
    if (allowedRoles && !allowedRoles.includes(user.role)) {
      return res.status(403).json({ error: 'You do not have permission to perform this action.' });
    }

    let nextExpiresAt = session.expiresAt;
    if (shouldTouchSession(session, nowMs)) {
      try {
        nextExpiresAt = await store.mutate((draft) => {
          const targetIdx = draft.sessions.findIndex((s) => s.tokenHash === tokenHash);
          if (targetIdx === -1) return createSessionExpiry(nowMs);
          const touched = touchSessionRecord(draft.sessions[targetIdx], nowMs);
          draft.sessions[targetIdx] = touched;
          return touched.expiresAt;
        });
      } catch {
        nextExpiresAt = createSessionExpiry(nowMs);
      }
    }

    req.adminUser = sanitizeUser(user);
    req.sessionTokenHash = tokenHash;
    req.sessionExpiresAt = nextExpiresAt;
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

const ATTACHMENTS_DIR = path.resolve(UPLOADS_DIR, 'attachments');

const setupSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(180),
  password: z.string().min(10, 'Password must be at least 10 characters.').max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email().optional().default(''),
  password: z.string().min(1).max(200),
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email().max(180),
});

const resetPasswordSchema = z.object({
  token: z.string().trim().min(20).max(240),
  password: z.string().min(10, 'Password must be at least 10 characters.').max(128),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(10, 'Password must be at least 10 characters.').max(128),
});

const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;

const ALLOWED_UPLOAD_MIMES: Record<string, { ext: string; kind: 'IMAGE' | 'VIDEO' | 'DOCUMENT'; maxBytes: number }> = {
  'image/jpeg': { ext: '.jpg', kind: 'IMAGE', maxBytes: 8 * 1024 * 1024 },
  'image/png': { ext: '.png', kind: 'IMAGE', maxBytes: 8 * 1024 * 1024 },
  'image/webp': { ext: '.webp', kind: 'IMAGE', maxBytes: 8 * 1024 * 1024 },
  'image/gif': { ext: '.gif', kind: 'IMAGE', maxBytes: 6 * 1024 * 1024 },
  'application/pdf': { ext: '.pdf', kind: 'DOCUMENT', maxBytes: 12 * 1024 * 1024 },
  'video/mp4': { ext: '.mp4', kind: 'VIDEO', maxBytes: 16 * 1024 * 1024 },
  'video/webm': { ext: '.webm', kind: 'VIDEO', maxBytes: 16 * 1024 * 1024 },
};

export interface CreateApiAppOptions {
  isServerless?: boolean;
  mountExtraRoutes?: (app: express.Express) => void;
}

export function createApiApp(options: CreateApiAppOptions = {}): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Baseline security headers on all responses; public pages can opt into indexing via CMS SEO settings.
  app.use((req, res, next) => {
    const isPublicPage = req.method === 'GET' && !req.path.startsWith('/api') && !req.path.startsWith('/admin');
    const indexingEnabled = isPublicPage && resolveSeoSettings(store.getState().settings.seo).searchIndexingEnabled;
    if (!indexingEnabled) {
      antiIndexMiddleware(req, res, next);
      return;
    }
    res.removeHeader('X-Robots-Tag');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // Layered AI crawler, scraper UA, and cross-origin public API protections
  app.use(botProtectionMiddleware);

  // Block sitemap, feed, and AI-discovery index routes so URLs cannot be enumerated
  app.use((req, res, next) => {
    const p = (req.path || '').toLowerCase();
    if (DISCOVERY_PATHS.has(p)) {
      res.setHeader('Cache-Control', 'no-store');
      const sitemapAllowed =
        process.env.ALLOW_SITEMAP === 'true' ||
        resolveSeoSettings(store.getState().settings.seo).allowSitemap;
      if (p === '/sitemap.xml' && sitemapAllowed) {
        return next();
      }
      return res.status(410).type('text/plain').send('Not available.');
    }
    return next();
  });

  app.use(express.json({ limit: '20mb' }));

  const publicBurstLimit = rateLimit('public-burst', 25, 5 * 1000);
  const publicReadLimit = rateLimit('public-read', 90, 60 * 1000);
  const publicSearchLimit = rateLimit('public-search', 45, 60 * 1000);

  if (options.mountExtraRoutes) {
    options.mountExtraRoutes(app);
  }

  // Ensure authoritative Neon PostgreSQL CMS state is synchronized across serverless instances
  app.use('/api', async (req, res, next) => {
    if (req.path === '/health' || !isNeonConfigured()) {
      return next();
    }
    try {
      await store.ensureFresh();
      return next();
    } catch (err) {
      const hint = describeDbErrorHint(err);
      console.error('[api] Neon CMS sync failed:', redactErrorText(err));
      return res.status(500).json({ error: `Unable to load data from the database. ${hint}` });
    }
  });

  // Apply non-caching, same-origin resource policy, and rate limits across public APIs
  app.use('/api/public', publicApiHeadersMiddleware, publicBurstLimit, publicReadLimit);
  app.get('/api/public/products', publicSearchLimit);

  // ==========================================================
  // HEALTH & PUBLIC API
  // ==========================================================

  app.get('/api/health', (_req, res) => {
    const emailSettings = resolveRuntimeEmailSettings(store.getState().emailSettings);
    const provider = resolveActiveProvider(emailSettings.provider);
    const smtp = resolveSmtpConfig();
    const neonConfigured = isNeonConfigured();
    return res.json({
      ok: true,
      authAvailable: true,
      storageMode: neonConfigured ? 'neon' : 'local',
      neonConfigured,
      mediaStorage: getActiveMediaProvider(),
      durableMediaConfigured: isDurableMediaConfigured(),
      smtpConfigured: Boolean(smtp && (!smtp.isGmail || (smtp.user && smtp.pass))),
      emailProviderActive: provider.provider !== 'none',
    });
  });

  const SITEMAP_STATIC_PATHS = ['/', '/products', '/services', '/lets-talk', '/request-quote'];
  const SITEMAP_RESERVED_SLUGS = new Set([
    'admin',
    'api',
    'products',
    'services',
    'lets-talk',
    'quote-list',
    'request-quote',
    'confirmation',
    'pages',
    'uploads',
    'assets',
  ]);

  function escapeXmlText(value: string): string {
    return value
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&apos;');
  }

  app.get('/sitemap.xml', async (req, res) => {
    try {
      await store.ensureFresh();
    } catch {
      // Fall back to the last known state if the CMS store is temporarily unavailable.
    }
    const state = store.getState();
    const seo = resolveSeoSettings(state.settings.seo);
    if (!seo.allowSitemap || !seo.searchIndexingEnabled) {
      return res.status(410).type('text/plain').send('Not available.');
    }
    const base = (process.env.APP_URL || state.settings.canonicalBaseUrl || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
    const entries: Array<{ loc: string; lastmod?: string; priority: string }> = [];

    for (const p of SITEMAP_STATIC_PATHS) {
      entries.push({ loc: `${base}${p === '/' ? '/' : p}`, priority: p === '/' ? '1.0' : '0.8' });
    }
    for (const cat of state.categories.filter((c) => c.status === 'PUBLISHED')) {
      entries.push({
        loc: `${base}/products/category/${encodeURIComponent(cat.slug)}`,
        lastmod: cat.updatedAt,
        priority: '0.7',
      });
    }
    for (const product of state.products.filter((p) => p.status === 'PUBLISHED')) {
      entries.push({
        loc: `${base}/products/${encodeURIComponent(product.slug)}`,
        lastmod: product.updatedAt,
        priority: '0.8',
      });
    }
    for (const service of state.services.filter((s) => s.status === 'PUBLISHED')) {
      entries.push({
        loc: `${base}/services/${encodeURIComponent(service.slug)}`,
        lastmod: service.updatedAt,
        priority: '0.7',
      });
    }
    for (const page of state.pages.filter((p) => p.status === 'PUBLISHED')) {
      if (SITEMAP_RESERVED_SLUGS.has(page.slug)) continue;
      entries.push({
        loc: `${base}/${encodeURIComponent(page.slug)}`,
        lastmod: page.updatedAt,
        priority: '0.5',
      });
    }

    const body = entries
      .map(
        (e) => `  <url>
    <loc>${escapeXmlText(e.loc)}</loc>${e.lastmod ? `\n    <lastmod>${escapeXmlText(e.lastmod.slice(0, 10))}</lastmod>` : ''}
    <changefreq>weekly</changefreq>
    <priority>${e.priority}</priority>
  </url>`
      )
      .join('\n');

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`);
  });

  function buildPublicBootstrap(includeDrafts: boolean) {
    const state = store.getState();
    const relevantProducts = includeDrafts
      ? state.products
      : state.products.filter((p) => p.status === 'PUBLISHED');
    const categories = state.categories
      .filter((c) => includeDrafts || c.status === 'PUBLISHED')
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((cat) => ({
        ...cat,
        productCount: relevantProducts.filter((p) => p.categoryId === cat.id).length,
      }));
    const services = state.services
      .filter((s) => includeDrafts || s.status === 'PUBLISHED')
      .sort((a, b) => a.displayOrder - b.displayOrder);
    const banners = state.banners
      .filter((b) => includeDrafts || b.status === 'PUBLISHED')
      .sort((a, b) => a.displayOrder - b.displayOrder);
    const navigation = state.navigation
      .filter((n) => includeDrafts || n.visible)
      .sort((a, b) => a.displayOrder - b.displayOrder);

    const pagesMap: Record<string, unknown> = {};
    for (const page of state.pages.filter((p) => includeDrafts || p.status === 'PUBLISHED')) {
      const { revisions: _rev, ...rest } = page;
      pagesMap[page.slug] = {
        ...rest,
        sections: [...rest.sections]
          .filter((s) => includeDrafts || s.visible)
          .sort((a, b) => a.displayOrder - b.displayOrder),
      };
    }

    const theme = {
      ...state.theme,
      logoImageUrl: state.theme.logoImageUrl || DEFAULT_LOGO_URL,
      colorMode: state.theme.colorMode || 'light',
    };
    const settings = enrichSettingsForResponse(state.settings);

    return {
      settings,
      theme,
      navigation,
      banners,
      bannerConfig: state.bannerConfig,
      categories,
      services,
      pages: pagesMap,
    };
  }

  app.get('/api/public/bootstrap', (_req, res) => {
    return res.json(buildPublicBootstrap(false));
  });

  app.get('/api/admin/preview/bootstrap', requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    return res.json({ ...buildPublicBootstrap(true), isPreview: true });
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
    if (isSpamSubmission(input)) {
      return res.status(400).json({ error: 'Unable to verify submission. Please reload the page and try again.' });
    }
    let writtenPaths: string[] = [];

    try {
      const attachmentResult = saveIncomingAttachments(input.attachments, ATTACHMENTS_DIR);
      writtenPaths = attachmentResult.writtenPaths;

      const state = store.getState();
      const emailSettings = resolveRuntimeEmailSettings(state.emailSettings);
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
        emailAttachments: attachmentResult.emailAttachments,
        emailSettings,
        branding: {
          companyName: state.settings.companyName,
          companyAddress: state.settings.address,
          colors: themeToEmailColors(state.theme),
        },
      });

      if (outcome.duplicate) {
        cleanupAttachmentFiles(writtenPaths, ATTACHMENTS_DIR);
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
      cleanupAttachmentFiles(writtenPaths, ATTACHMENTS_DIR);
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

  app.post('/api/public/enquiries', rateLimit('enq', 20, 10 * 60 * 1000), async (req, res) => {
    const parsed = enquirySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Please check your enquiry details.',
        issues: parsed.error.issues,
      });
    }
    const input = parsed.data;
    if (isSpamSubmission(input)) {
      return res.status(400).json({ error: 'Unable to verify submission. Please reload the page and try again.' });
    }
    let writtenPaths: string[] = [];

    try {
      const attachmentResult = saveIncomingAttachments(input.attachments, ATTACHMENTS_DIR);
      writtenPaths = attachmentResult.writtenPaths;

      const state = store.getState();
      const emailSettings = resolveRuntimeEmailSettings(state.emailSettings);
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
        emailAttachments: attachmentResult.emailAttachments,
        emailSettings,
        branding: {
          companyName: state.settings.companyName,
          companyAddress: state.settings.address,
          colors: themeToEmailColors(state.theme),
        },
      });

      if (outcome.duplicate) {
        cleanupAttachmentFiles(writtenPaths, ATTACHMENTS_DIR);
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
      cleanupAttachmentFiles(writtenPaths, ATTACHMENTS_DIR);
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

        const nowMs = Date.now();
        const expiresAtMs = nowMs + SESSION_TTL_MS;
        const token = issueSessionToken(user, nowMs, expiresAtMs);
        const expiresAt = new Date(expiresAtMs).toISOString();
        draft.sessions.push({
          tokenHash: hashToken(token),
          userId: user.id,
          createdAt: now,
          lastActivityAt: now,
          expiresAt,
        });

        store.appendAudit(draft, sanitizeUser(user), 'SETUP', 'USER', 'Initial Super Admin account claimed.', user.id);
        return { token, user: sanitizeUser(user), expiresAt, inactivityTimeoutMs: SESSION_TTL_MS };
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

    try {
      // Check env override passcode first using constant-time compare
      if (envPasscode && password.length === envPasscode.length) {
        const a = Buffer.from(password, 'utf8');
        const b = Buffer.from(envPasscode, 'utf8');
        if (crypto.timingSafeEqual(a, b)) {
          const result = await store.mutate((draft) => {
            const nowMs = Date.now();
            const now = new Date(nowMs).toISOString();
            let user = draft.users.find((u) => u.role === 'SUPER_ADMIN');
            if (!user) {
              const { hash, salt } = hashPassword(crypto.randomBytes(24).toString('hex'));
              user = {
                id: 'usr-env-admin',
                name: 'Super Administrator',
                email: email.toLowerCase() || defaultMailboxAddress('admin'),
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
            const expiresAtMs = nowMs + SESSION_TTL_MS;
            const token = issueSessionToken(user, nowMs, expiresAtMs);
            const expiresAt = new Date(expiresAtMs).toISOString();
            draft.sessions.push({
              tokenHash: hashToken(token),
              userId: user.id,
              createdAt: now,
              lastActivityAt: now,
              expiresAt,
            });
            store.appendAudit(draft, sanitizeUser(user), 'LOGIN', 'SESSION', 'Administrator signed in.');
            return { token, user: sanitizeUser(user), expiresAt, inactivityTimeoutMs: SESSION_TTL_MS };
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
        const nowMs = Date.now();
        const now = new Date(nowMs).toISOString();
        const user = draft.users.find((u) => u.id === matched.id);
        if (!user) throw new Error('User not found');
        user.lastLoginAt = now;
        draft.sessions = draft.sessions.filter((s) => !isSessionExpired(s, nowMs));
        const expiresAtMs = nowMs + SESSION_TTL_MS;
        const token = issueSessionToken(user, nowMs, expiresAtMs);
        const expiresAt = new Date(expiresAtMs).toISOString();
        draft.sessions.push({
          tokenHash: hashToken(token),
          userId: user.id,
          createdAt: now,
          lastActivityAt: now,
          expiresAt,
        });
        store.appendAudit(draft, sanitizeUser(user), 'LOGIN', 'SESSION', 'User signed in to CMS.');
        return { token, user: sanitizeUser(user), expiresAt, inactivityTimeoutMs: SESSION_TTL_MS };
      });

      return res.json(result);
    } catch (err) {
      console.error('[api] /api/auth/login failed:', redactErrorText(err));
      return res.status(500).json({ error: `Unable to complete sign-in. ${describeDbErrorHint(err)}` });
    }
  });

  app.post('/api/auth/forgot-password', rateLimit('auth-forgot', 8, 15 * 60 * 1000), async (req, res) => {
    const parsed = forgotPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    const email = parsed.data.email.toLowerCase();
    const state = store.getState();
    const user = state.users.find((u) => u.email.toLowerCase() === email && u.active);
    if (!user) {
      return res.json({
        ok: true,
        message: 'If an account exists for that email, a password reset link has been sent.',
      });
    }

    const rawToken = crypto.randomBytes(32).toString('base64url');
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + PASSWORD_RESET_TTL_MS).toISOString();
    const tokenId = generateId('prt');

    try {
      await store.mutate((draft) => {
        draft.passwordResetTokens = draft.passwordResetTokens.filter(
          (t) => t.userId !== user.id || t.usedAt || new Date(t.expiresAt).getTime() <= nowMs
        );
        draft.passwordResetTokens.push({
          id: tokenId,
          userId: user.id,
          email: user.email,
          tokenHash: hashToken(rawToken),
          createdAt: now,
          expiresAt,
        });
        store.appendAudit(
          draft,
          { name: user.name, email: user.email, role: user.role },
          'PASSWORD_RESET_REQUESTED',
          'USER',
          `Password reset requested for ${user.email}.`,
          user.id
        );
      });

      const settings = store.getState().settings;
      const baseUrl = (process.env.APP_URL || settings.canonicalBaseUrl || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
      const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
      const emailSettings = resolveRuntimeEmailSettings(store.getState().emailSettings);
      const subject = `${settings.companyName || DEFAULT_WEBSITE_SETTINGS.companyName} | CMS Password Reset`;
      const htmlBody = buildPasswordResetEmailHtml({
        resetUrl,
        expiresAt: new Date(expiresAt).toUTCString(),
        userName: user.name,
        companyName: settings.companyName,
        companyAddress: settings.address,
        colors: themeToEmailColors(store.getState().theme),
      });
      const result = await dispatchEmail({
        settings: emailSettings,
        to: [user.email],
        subject,
        htmlBody,
      });
      if (result.status !== 'SENT') {
        console.warn('[api/auth/forgot-password] Reset email not sent:', result.errorMessage || result.status);
      }

      try {
        const logBase = {
          relatedType: 'PASSWORD_RESET' as const,
          relatedId: tokenId,
          referenceNumber: `PWD-${tokenId.slice(-8).toUpperCase()}`,
          recipientRole: 'USER' as const,
          dedupeKey: `PASSWORD_RESET:${tokenId}:USER`,
          to: [user.email],
          cc: [] as string[],
          subject,
          htmlBody,
        };
        if (isNeonConfigured()) {
          const reserved = await reserveEmailLogInNeon(logBase);
          if (reserved.log) {
            await updateEmailLogResultInNeon({
              logId: reserved.log.id,
              relatedType: 'PASSWORD_RESET',
              relatedId: tokenId,
              recipientRole: 'USER',
              status: result.status,
              providerUsed: result.providerUsed,
              providerMessageId: result.providerMessageId,
              errorMessage: result.errorMessage,
              attemptsUsed: result.attemptsUsed,
            });
          }
        } else {
          const logTime = new Date().toISOString();
          await store.mutate((draft) => {
            draft.emailLogs.unshift({
              id: generateId('eml'),
              ...logBase,
              status: result.status,
              providerUsed: result.providerUsed,
              providerMessageId: result.providerMessageId,
              errorMessage: result.errorMessage,
              attempts: result.attemptsUsed,
              createdAt: logTime,
              lastAttemptAt: logTime,
              sentAt: result.status === 'SENT' ? logTime : undefined,
            });
          });
        }
      } catch (logErr) {
        console.error('[api/auth/forgot-password] Failed to record email log:', redactErrorText(logErr));
      }
    } catch (err) {
      console.error('[api/auth/forgot-password] failed:', redactErrorText(err));
      return res.status(500).json({ error: `Unable to process password reset request. ${describeDbErrorHint(err)}` });
    }

    return res.json({
      ok: true,
      message: 'If an account exists for that email, a password reset link has been sent.',
    });
  });

  app.post('/api/auth/reset-password', rateLimit('auth-reset', 10, 15 * 60 * 1000), async (req, res) => {
    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reset request.' });
    }

    const tokenHash = hashToken(parsed.data.token);
    const nowMs = Date.now();
    const record = store
      .getState()
      .passwordResetTokens.find((t) => t.tokenHash === tokenHash && !t.usedAt && new Date(t.expiresAt).getTime() > nowMs);
    if (!record) {
      return res.status(400).json({ error: 'This password reset link is invalid or has expired.' });
    }

    try {
      const session = await store.mutate((draft) => {
        const idx = draft.passwordResetTokens.findIndex((t) => t.id === record.id && !t.usedAt);
        if (idx === -1 || new Date(draft.passwordResetTokens[idx].expiresAt).getTime() <= Date.now()) {
          throw new Error('INVALID_TOKEN');
        }
        const user = draft.users.find((u) => u.id === record.userId && u.active);
        if (!user) throw new Error('USER_NOT_FOUND');
        const { hash, salt } = hashPassword(parsed.data.password);
        user.passwordHash = hash;
        user.passwordSalt = salt;
        user.updatedAt = new Date().toISOString();
        draft.passwordResetTokens[idx].usedAt = new Date().toISOString();
        draft.sessions = draft.sessions.filter((s) => s.userId !== user.id);
        const sessionNowMs = Date.now();
        const sessionNow = new Date(sessionNowMs).toISOString();
        const sessionExpiresAtMs = sessionNowMs + SESSION_TTL_MS;
        const sessionToken = issueSessionToken(user, sessionNowMs, sessionExpiresAtMs);
        const sessionExpiresAt = new Date(sessionExpiresAtMs).toISOString();
        draft.sessions.push({
          tokenHash: hashToken(sessionToken),
          userId: user.id,
          createdAt: sessionNow,
          lastActivityAt: sessionNow,
          expiresAt: sessionExpiresAt,
        });
        store.appendAudit(
          draft,
          { name: user.name, email: user.email, role: user.role },
          'PASSWORD_RESET',
          'USER',
          `Password reset completed for ${user.email}.`,
          user.id
        );
        store.appendAudit(draft, sanitizeUser(user), 'LOGIN', 'SESSION', 'User signed in after password reset.');
        return { token: sessionToken, user: sanitizeUser(user), expiresAt: sessionExpiresAt, inactivityTimeoutMs: SESSION_TTL_MS };
      });
      return res.json({ ok: true, message: 'Password updated. Signing you in…', ...session });
    } catch (err) {
      if (err instanceof Error && (err.message === 'INVALID_TOKEN' || err.message === 'USER_NOT_FOUND')) {
        return res.status(400).json({ error: 'This password reset link is invalid or has expired.' });
      }
      console.error('[api/auth/reset-password] failed:', redactErrorText(err));
      return res.status(500).json({ error: `Unable to reset password. ${describeDbErrorHint(err)}` });
    }
  });

  app.post('/api/auth/logout', requireAuth(CAN_VIEW_ADMIN), async (req: AuthedRequest, res) => {
    try {
      await store.mutate((draft) => {
        draft.sessions = draft.sessions.filter((s) => s.tokenHash !== req.sessionTokenHash);
        if (req.adminUser) {
          store.appendAudit(draft, req.adminUser, 'LOGOUT', 'SESSION', 'User signed out of CMS.');
        }
      });
      return res.json({ ok: true });
    } catch (err) {
      console.error('[api] /api/auth/logout failed:', redactErrorText(err));
      return res.status(500).json({ error: `Unable to sign out cleanly. ${describeDbErrorHint(err)}` });
    }
  });

  app.get('/api/auth/me', requireAuth(CAN_VIEW_ADMIN), (req: AuthedRequest, res) => {
    return res.json({
      user: req.adminUser,
      expiresAt: req.sessionExpiresAt,
      inactivityTimeoutMs: SESSION_TTL_MS,
    });
  });

  app.post('/api/auth/change-password', rateLimit('auth-change-password', 10, 15 * 60 * 1000), requireAuth(CAN_VIEW_ADMIN), async (req: AuthedRequest, res) => {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password update request.' });
    }

    const state = store.getState();
    const user = state.users.find((u) => u.id === req.adminUser?.id);
    if (!user) {
      return res.status(404).json({ error: 'User account not found.' });
    }

    const envPasscode = (process.env.ADMIN_BOOTSTRAP_PASSCODE || '').trim();
    let currentPasswordValid = Boolean(user.passwordHash && verifyPassword(parsed.data.currentPassword, user.passwordHash, user.passwordSalt));
    if (!currentPasswordValid && envPasscode && user.role === 'SUPER_ADMIN' && parsed.data.currentPassword.length === envPasscode.length) {
      const a = Buffer.from(parsed.data.currentPassword, 'utf8');
      const b = Buffer.from(envPasscode, 'utf8');
      currentPasswordValid = crypto.timingSafeEqual(a, b);
    }
    if (!currentPasswordValid) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }

    try {
      const result = await store.mutate((draft) => {
        const target = draft.users.find((u) => u.id === user.id);
        if (!target) throw new Error('USER_NOT_FOUND');
        const { hash, salt } = hashPassword(parsed.data.newPassword);
        target.passwordHash = hash;
        target.passwordSalt = salt;
        target.updatedAt = new Date().toISOString();
        draft.sessions = draft.sessions.filter((s) => s.userId !== target.id);
        const nowMs = Date.now();
        const expiresAtMs = nowMs + SESSION_TTL_MS;
        const token = issueSessionToken(target, nowMs, expiresAtMs);
        const expiresAt = new Date(expiresAtMs).toISOString();
        const now = new Date(nowMs).toISOString();
        draft.sessions.push({
          tokenHash: hashToken(token),
          userId: target.id,
          createdAt: now,
          lastActivityAt: now,
          expiresAt,
        });
        store.appendAudit(
          draft,
          req.adminUser!,
          'PASSWORD_CHANGE',
          'USER',
          `Password changed for ${target.email}.`,
          target.id
        );
        return { token, user: sanitizeUser(target), expiresAt, inactivityTimeoutMs: SESSION_TTL_MS };
      });
      return res.json({ ok: true, message: 'Password updated successfully.', ...result });
    } catch (err) {
      console.error('[api/auth/change-password] failed:', redactErrorText(err));
      return res.status(500).json({ error: `Unable to update password. ${describeDbErrorHint(err)}` });
    }
  });

  // ==========================================================
  // ADMIN CMS API (RBAC Protected)
  // ==========================================================

  app.get('/api/admin/dashboard', requireAuth(CAN_VIEW_ADMIN), async (_req, res) => {
    const state = store.getState();
    let enquiries = state.enquiries;
    let quotations = state.quotations;
    if (isNeonConfigured()) {
      try {
        [enquiries, quotations] = await Promise.all([
          listEnquiriesFromNeon(),
          listQuotationsFromNeon(),
        ]);
      } catch (err) {
        const hint = describeDbErrorHint(err);
        console.error('[api/admin/dashboard] Neon read failed:', err instanceof Error ? err.message : err);
        return res.status(500).json({ error: `Unable to load dashboard metrics from the database. ${hint}` });
      }
    }

    const totalProducts = state.products.length;
    const publishedProducts = state.products.filter((p) => p.status === 'PUBLISHED').length;
    const totalCategories = state.categories.length;
    const totalServices = state.services.length;
    const totalEnquiries = enquiries.length;
    const newEnquiries = enquiries.filter((e) => e.status === 'NEW').length;
    const pendingQuotations = quotations.filter(
      (q) => q.status === 'NEW' || q.status === 'UNDER_REVIEW' || q.status === 'QUOTED'
    ).length;
    const closedQuotations = quotations.filter((q) => q.status === 'CLOSED' || q.status === 'ACCEPTED').length;

    // Product request frequency from actual quotations & product enquiries
    const productCounts = new Map<string, { name: string; count: number }>();
    for (const q of quotations) {
      for (const item of q.items) {
        const cur = productCounts.get(item.productName) || { name: item.productName, count: 0 };
        cur.count += item.quantity;
        productCounts.set(item.productName, cur);
      }
    }
    for (const e of enquiries) {
      if (e.productName) {
        const cur = productCounts.get(e.productName) || { name: e.productName, count: 0 };
        cur.count += 1;
        productCounts.set(e.productName, cur);
      }
    }

    const serviceCounts = new Map<string, { name: string; count: number }>();
    for (const e of enquiries) {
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
        enquiries: enquiries.filter((e) => e.createdAt.slice(0, 10) === dayKey).length,
        quotations: quotations.filter((q) => q.createdAt.slice(0, 10) === dayKey).length,
      });
    }

    const recentSubmissions = [
      ...quotations.slice(0, 6).map((q) => ({
        id: q.id,
        type: 'QUOTATION' as const,
        referenceNumber: q.referenceNumber,
        customerName: q.fullName,
        companyName: q.companyName || '',
        status: q.status,
        summary: `${q.items.length} item${q.items.length === 1 ? '' : 's'} requested`,
        createdAt: q.createdAt,
      })),
      ...enquiries.slice(0, 6).map((e) => ({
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
    const hexColorSchema = z
      .string()
      .trim()
      .regex(/^#[0-9a-fA-F]{6}$/, 'Accent color must be a valid 6-digit hex color (e.g. #RRGGBB).')
      .optional();
    const schema = z.object({
      name: z.string().trim().min(2).max(100),
      slug: z.string().trim().optional(),
      shortDescription: z.string().trim().max(500).default(''),
      imageUrl: safeUrlSchema.default(''),
      accentHex: hexColorSchema,
      accentTextHex: hexColorSchema,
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
        accentHex: parsed.data.accentHex,
        accentTextHex: parsed.data.accentTextHex,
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
    const hexColorSchema = z
      .string()
      .trim()
      .regex(/^#[0-9a-fA-F]{6}$/, 'Accent color must be a valid 6-digit hex color (e.g. #RRGGBB).')
      .optional();
    const schema = z.object({
      name: z.string().trim().min(2).max(100),
      slug: z.string().trim().optional(),
      shortDescription: z.string().trim().max(500).default(''),
      imageUrl: safeUrlSchema.default(''),
      accentHex: hexColorSchema,
      accentTextHex: hexColorSchema,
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
        cat.accentHex = parsed.data.accentHex;
        cat.accentTextHex = parsed.data.accentTextHex;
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
    imageFocalPosition: z.string().trim().max(40).optional(),
    imageStyleKey: z.string().trim().max(60).optional(),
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
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_FOUND') {
        return res.status(404).json({ error: 'Product not found.' });
      }
      return res.status(500).json({ error: `Unable to duplicate product. ${describeDbErrorHint(err)}` });
    }
  });

  app.delete('/api/admin/products/:id', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    try {
      await store.mutate((draft) => {
        const idx = draft.products.findIndex((p) => p.id === req.params.id);
        if (idx === -1) throw new Error('NOT_FOUND');
        const [removed] = draft.products.splice(idx, 1);
        for (const p of draft.products) {
          if (p.relatedProductIds.includes(removed.id)) {
            p.relatedProductIds = p.relatedProductIds.filter((rid) => rid !== removed.id);
          }
        }
        store.appendAudit(draft, req.adminUser!, 'DELETE', 'PRODUCT', `Deleted product "${removed.name}".`, removed.id);
      });
      return res.json({ ok: true });
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_FOUND') {
        return res.status(404).json({ error: 'Product not found.' });
      }
      return res.status(500).json({ error: `Unable to delete product. ${describeDbErrorHint(err)}` });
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
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_FOUND') {
        return res.status(404).json({ error: 'Service not found.' });
      }
      return res.status(500).json({ error: `Unable to update service. ${describeDbErrorHint(err)}` });
    }
  });

  app.delete('/api/admin/services/:id', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    try {
      await store.mutate((draft) => {
        const idx = draft.services.findIndex((s) => s.id === req.params.id);
        if (idx === -1) throw new Error('NOT_FOUND');
        const [removed] = draft.services.splice(idx, 1);
        store.appendAudit(draft, req.adminUser!, 'DELETE', 'SERVICE', `Deleted service "${removed.title}".`, removed.id);
      });
      return res.json({ ok: true });
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_FOUND') {
        return res.status(404).json({ error: 'Service not found.' });
      }
      return res.status(500).json({ error: `Unable to delete service. ${describeDbErrorHint(err)}` });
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
  const PROTECTED_PAGE_SLUGS = new Set(['home', 'privacy-policy', 'terms-and-conditions']);

  app.get('/api/admin/pages', requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    return res.json({ pages: store.getState().pages });
  });

  app.post('/api/admin/pages', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(120),
      slug: z.string().trim().min(1).max(120).optional(),
      title: z.string().trim().min(2).max(200),
      seoTitle: z.string().trim().max(200).optional().default(''),
      seoDescription: z.string().trim().max(400).optional().default(''),
      status: z.enum(['PUBLISHED', 'DRAFT', 'ARCHIVED']).optional().default('DRAFT'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid page data.' });
    }
    try {
      const created = await store.mutate((draft) => {
        const cleanSlug = slugify(parsed.data.slug || parsed.data.name);
        if (!cleanSlug) throw new Error('INVALID_SLUG');
        if (draft.pages.some((p) => p.slug === cleanSlug)) throw new Error('DUPLICATE_SLUG');
        const now = new Date().toISOString();
        const page = {
          id: generateId('page'),
          slug: cleanSlug,
          name: parsed.data.name,
          title: parsed.data.title,
          seoTitle: parsed.data.seoTitle || `${parsed.data.title} | ${draft.settings.companyName || DEFAULT_WEBSITE_SETTINGS.companyName}`,
          seoDescription: parsed.data.seoDescription,
          status: parsed.data.status,
          sections: [
            {
              id: generateId('sec'),
              key: 'intro',
              label: 'Introduction',
              title: parsed.data.title,
              body: '',
              visible: true,
              displayOrder: 1,
            },
          ],
          updatedAt: now,
          revisions: [],
        };
        draft.pages.push(page);
        store.appendAudit(draft, req.adminUser!, 'CREATE', 'PAGE', `Created page "${page.name}".`, page.id);
        return page;
      });
      return res.status(201).json({ page: created });
    } catch (err) {
      if (err instanceof Error && err.message === 'INVALID_SLUG') {
        return res.status(400).json({ error: 'Please provide a valid page slug.' });
      }
      if (err instanceof Error && err.message === 'DUPLICATE_SLUG') {
        return res.status(409).json({ error: 'A page with this slug already exists.' });
      }
      return res.status(500).json({ error: `Unable to create page. ${describeDbErrorHint(err)}` });
    }
  });

  app.delete('/api/admin/pages/:id', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    try {
      await store.mutate((draft) => {
        const idx = draft.pages.findIndex((p) => p.id === req.params.id);
        if (idx === -1) throw new Error('NOT_FOUND');
        if (PROTECTED_PAGE_SLUGS.has(draft.pages[idx].slug)) throw new Error('PROTECTED_PAGE');
        const [removed] = draft.pages.splice(idx, 1);
        store.appendAudit(draft, req.adminUser!, 'DELETE', 'PAGE', `Deleted page "${removed.name}".`, removed.id);
      });
      return res.json({ ok: true });
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_FOUND') {
        return res.status(404).json({ error: 'Page not found.' });
      }
      if (err instanceof Error && err.message === 'PROTECTED_PAGE') {
        return res.status(409).json({ error: 'Core system pages cannot be deleted; unpublish or edit them instead.' });
      }
      return res.status(500).json({ error: `Unable to delete page. ${describeDbErrorHint(err)}` });
    }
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
          type: z.enum(['text', 'hero', 'media_text', 'cards', 'gallery', 'cta_band', 'stats']).optional(),
          title: z.string().trim().max(200).default(''),
          subtitle: z.string().trim().max(400).optional(),
          label: z.string().trim().max(100).optional(),
          body: z.string().trim().max(5000).optional(),
          secondaryBody: z.string().trim().max(5000).optional(),
          imageUrl: safeUrlSchema.optional(),
          ctaLabel: z.string().trim().max(80).optional(),
          ctaLink: safeUrlSchema.optional(),
          secondaryCtaLabel: z.string().trim().max(80).optional(),
          secondaryCtaLink: safeUrlSchema.optional(),
          items: z.array(z.object({
            id: z.string().trim().min(1),
            title: z.string().trim().max(200).default(''),
            body: z.string().trim().max(2000).optional(),
            detail: z.string().trim().max(500).optional(),
            value: z.string().trim().max(120).optional(),
            suffix: z.string().trim().max(40).optional(),
            imageUrl: safeUrlSchema.optional(),
            iconName: z.string().trim().max(80).optional(),
            accentHex: z.string().trim().max(20).optional(),
            ctaLabel: z.string().trim().max(80).optional(),
            ctaLink: safeUrlSchema.optional(),
            visible: z.boolean().optional(),
          })).max(50).optional(),
          columns: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(),
          align: z.enum(['left', 'center']).optional(),
          background: z.enum(['default', 'surface', 'dark']).optional(),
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
  app.get('/api/admin/enquiries', requireAuth(CAN_VIEW_ADMIN), async (req, res) => {
    const type = String(req.query.type || 'ALL');
    const status = String(req.query.status || 'ALL');
    const search = String(req.query.q || '').trim();

    if (isNeonConfigured()) {
      try {
        const list = await listEnquiriesFromNeon({ type, status, search });
        return res.json({ enquiries: list });
      } catch (err) {
        const hint = describeDbErrorHint(err);
        console.error('[api/admin/enquiries] Neon read failed:', err instanceof Error ? err.message : err);
        return res.status(500).json({ error: `Unable to retrieve enquiries. ${hint}` });
      }
    }

    const state = store.getState();
    const q = search.toLowerCase();
    let list = [...state.enquiries];
    if (type !== 'ALL') list = list.filter((e) => e.enquiryType === type);
    if (status !== 'ALL') list = list.filter((e) => e.status === status);
    if (q) {
      list = list.filter((e) =>
        [e.referenceNumber, e.fullName, e.companyName || '', e.email, e.productName || '', e.serviceName || '', e.message]
          .join(' ')
          .toLowerCase()
          .includes(q)
      );
    }
    return res.json({ enquiries: list });
  });

  app.get('/api/admin/enquiries/export.csv', requireAuth(['SUPER_ADMIN', 'SALES_USER', 'READ_ONLY']), async (_req, res) => {
    let list = store.getState().enquiries;
    if (isNeonConfigured()) {
      try {
        list = await listEnquiriesFromNeon();
      } catch (err) {
        return res.status(500).json({ error: `Unable to export enquiries. ${describeDbErrorHint(err)}` });
      }
    }
    const rows = [
      ['Reference', 'Type', 'Status', 'Full Name', 'Company', 'Email', 'Phone', 'Country', 'Product', 'Service', 'Email Status', 'Ack Status', 'Submitted'],
      ...list.map((e) => [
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
        e.ackEmailStatus || '',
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

    if (isNeonConfigured()) {
      try {
        const updated = await updateEnquiryInNeon(req.params.id, parsed.data, req.adminUser!.name);
        if (!updated) return res.status(404).json({ error: 'Enquiry not found.' });
        await store
          .mutate((draft) => {
            store.appendAudit(draft, req.adminUser!, 'UPDATE', 'ENQUIRY', `Updated enquiry ${updated.referenceNumber}.`, updated.id);
          })
          .catch(() => {});
        return res.json({ enquiry: updated });
      } catch (err) {
        const hint = describeDbErrorHint(err);
        console.error('[api/admin/enquiries/:id] Neon update failed:', err instanceof Error ? err.message : err);
        return res.status(500).json({ error: `Unable to update enquiry. ${hint}` });
      }
    }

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
  app.get('/api/admin/quotations', requireAuth(CAN_VIEW_ADMIN), async (req, res) => {
    const status = String(req.query.status || 'ALL');
    const search = String(req.query.q || '').trim();

    if (isNeonConfigured()) {
      try {
        const list = await listQuotationsFromNeon({ status, search });
        return res.json({ quotations: list });
      } catch (err) {
        const hint = describeDbErrorHint(err);
        console.error('[api/admin/quotations] Neon read failed:', err instanceof Error ? err.message : err);
        return res.status(500).json({ error: `Unable to retrieve quotations. ${hint}` });
      }
    }

    const state = store.getState();
    const qLower = search.toLowerCase();
    let list = [...state.quotations];
    if (status !== 'ALL') list = list.filter((q) => q.status === status);
    if (qLower) {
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
          .includes(qLower)
      );
    }
    return res.json({ quotations: list });
  });

  app.get('/api/admin/quotations/export.csv', requireAuth(['SUPER_ADMIN', 'SALES_USER', 'READ_ONLY']), async (_req, res) => {
    let list = store.getState().quotations;
    if (isNeonConfigured()) {
      try {
        list = await listQuotationsFromNeon();
      } catch (err) {
        return res.status(500).json({ error: `Unable to export quotations. ${describeDbErrorHint(err)}` });
      }
    }
    const rows = [
      ['Reference', 'Status', 'Full Name', 'Company', 'Email', 'Phone', 'Country', 'Items', 'Email Status', 'Ack Status', 'Submitted'],
      ...list.map((q) => [
        q.referenceNumber,
        q.status,
        q.fullName,
        q.companyName || '',
        q.email,
        q.phone || '',
        q.country || '',
        q.items.map((i) => `${i.productName} x${i.quantity}`).join('; '),
        q.emailStatus,
        q.ackEmailStatus || '',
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

    if (isNeonConfigured()) {
      try {
        const updated = await updateQuotationInNeon(req.params.id, parsed.data, req.adminUser!.name);
        if (!updated) return res.status(404).json({ error: 'Quotation not found.' });
        await store
          .mutate((draft) => {
            store.appendAudit(draft, req.adminUser!, 'UPDATE', 'QUOTATION', `Updated quotation ${updated.referenceNumber}.`, updated.id);
          })
          .catch(() => {});
        return res.json({ quotation: updated });
      } catch (err) {
        const hint = describeDbErrorHint(err);
        console.error('[api/admin/quotations/:id] Neon update failed:', err instanceof Error ? err.message : err);
        return res.status(500).json({ error: `Unable to update quotation. ${hint}` });
      }
    }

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

  // Customers (RBAC protected — ready for admin dashboard integration)
  app.get('/api/admin/customers', requireAuth(CAN_VIEW_ADMIN), async (req, res) => {
    const search = String(req.query.q || '').trim();
    if (isNeonConfigured()) {
      try {
        const customers = await listCustomersFromNeon(search);
        return res.json({ customers });
      } catch (err) {
        const hint = describeDbErrorHint(err);
        console.error('[api/admin/customers] Neon read failed:', err instanceof Error ? err.message : err);
        return res.status(500).json({ error: `Unable to retrieve customer records. ${hint}` });
      }
    }

    const state = store.getState();
    const map = new Map<
      string,
      {
        id: string;
        email: string;
        fullName: string;
        companyName?: string;
        phone?: string;
        country?: string;
        enquiryCount: number;
        quotationCount: number;
        lastSubmissionAt?: string;
        createdAt: string;
        updatedAt: string;
      }
    >();
    for (const e of state.enquiries) {
      const key = e.email.toLowerCase();
      const prev = map.get(key);
      if (prev) {
        prev.enquiryCount += 1;
        if (e.createdAt > (prev.lastSubmissionAt || '')) {
          prev.lastSubmissionAt = e.createdAt;
          prev.updatedAt = e.updatedAt;
          prev.fullName = e.fullName;
          if (e.companyName) prev.companyName = e.companyName;
          if (e.phone) prev.phone = e.phone;
          if (e.country) prev.country = e.country;
        }
        if (e.createdAt < prev.createdAt) prev.createdAt = e.createdAt;
      } else {
        map.set(key, {
          id: `cust-${key}`,
          email: key,
          fullName: e.fullName,
          companyName: e.companyName,
          phone: e.phone,
          country: e.country,
          enquiryCount: 1,
          quotationCount: 0,
          lastSubmissionAt: e.createdAt,
          createdAt: e.createdAt,
          updatedAt: e.updatedAt,
        });
      }
    }
    for (const q of state.quotations) {
      const key = q.email.toLowerCase();
      const prev = map.get(key);
      if (prev) {
        prev.quotationCount += 1;
        if (q.createdAt > (prev.lastSubmissionAt || '')) {
          prev.lastSubmissionAt = q.createdAt;
          prev.updatedAt = q.updatedAt;
          prev.fullName = q.fullName;
          if (q.companyName) prev.companyName = q.companyName;
          if (q.phone) prev.phone = q.phone;
          if (q.country) prev.country = q.country;
        }
        if (q.createdAt < prev.createdAt) prev.createdAt = q.createdAt;
      } else {
        map.set(key, {
          id: `cust-${key}`,
          email: key,
          fullName: q.fullName,
          companyName: q.companyName,
          phone: q.phone,
          country: q.country,
          enquiryCount: 0,
          quotationCount: 1,
          lastSubmissionAt: q.createdAt,
          createdAt: q.createdAt,
          updatedAt: q.updatedAt,
        });
      }
    }
    let customers = Array.from(map.values()).sort((a, b) =>
      (b.lastSubmissionAt || '').localeCompare(a.lastSubmissionAt || '')
    );
    if (search) {
      const s = search.toLowerCase();
      customers = customers.filter((c) =>
        [c.email, c.fullName, c.companyName || '', c.phone || ''].join(' ').toLowerCase().includes(s)
      );
    }
    return res.json({ customers });
  });

  // Authenticated Download for Enquiry / RFQ Attachments
  app.get('/api/admin/attachments/:storedName', requireAuth(CAN_VIEW_ADMIN), async (req, res) => {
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
    let match = isNeonConfigured() ? await findAttachmentInNeon(rawName) : null;
    if (!match) {
      const state = store.getState();
      match =
        state.enquiries.flatMap((e) => e.attachments || []).find((a) => a.storedName === rawName) ||
        state.quotations.flatMap((q) => q.attachments || []).find((a) => a.storedName === rawName) ||
        null;
    }
    const downloadName = sanitizeDisplayFileName(match?.fileName || rawName);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', `attachment; filename="${downloadName.replaceAll('"', '')}"`);
    if (match?.mimeType) {
      res.setHeader('Content-Type', match.mimeType);
    }
    return res.sendFile(resolved);
  });

  // Media Library & Durable Upload (Cloudinary / S3 / Local Dev)
  app.get('/api/admin/media', requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    return res.json({
      media: store.getState().media,
      storageProvider: getActiveMediaProvider(),
      durableMediaConfigured: isDurableMediaConfigured(),
    });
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

    let uploaded;
    try {
      uploaded = await uploadMediaAsset(
        buffer,
        `${slugify(parsed.data.title) || 'asset'}${rule.ext}`,
        parsed.data.mimeType,
        rule.ext,
        { isServerless: Boolean(options.isServerless || process.env.VERCEL || process.env.VERCEL_ENV) }
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to upload media file.';
      const status = msg.includes('Durable media storage is not configured') ? 503 : 500;
      return res.status(status).json({ error: msg });
    }

    const asset = await store.mutate((draft) => {
      const entry = {
        id: generateId('media'),
        title: parsed.data.title,
        url: uploaded.url,
        mimeType: parsed.data.mimeType,
        kind: rule.kind,
        sizeBytes: buffer.length,
        altText: parsed.data.altText,
        source: 'UPLOADED' as const,
        storageProvider: uploaded.provider,
        storageKey: uploaded.storageKey,
        createdAt: new Date().toISOString(),
      };
      draft.media.unshift(entry);
      store.appendAudit(
        draft,
        req.adminUser!,
        'UPLOAD',
        'MEDIA',
        `Uploaded media "${entry.title}" (${uploaded.provider}).`,
        entry.id
      );
      return entry;
    });
    return res.status(201).json({ asset });
  });

  app.post('/api/admin/media/external', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    const schema = z.object({
      title: z.string().trim().min(1).max(160),
      url: safeUrlSchema.refine((v) => v.startsWith('https://') || v.startsWith('http://') || v.startsWith('/'), {
        message: 'Enter a valid https://, http://, or relative URL.',
      }),
      kind: z.enum(['IMAGE', 'VIDEO', 'DOCUMENT']).default('IMAGE'),
      mimeType: z.string().trim().max(100).optional().default(''),
      altText: z.string().trim().max(240).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid external media URL.' });

    const mimeType =
      parsed.data.mimeType ||
      (parsed.data.kind === 'VIDEO'
        ? 'video/mp4'
        : parsed.data.kind === 'DOCUMENT'
          ? 'application/pdf'
          : 'image/jpeg');

    const asset = await store.mutate((draft) => {
      const entry = {
        id: generateId('media'),
        title: parsed.data.title,
        url: parsed.data.url,
        mimeType,
        kind: parsed.data.kind,
        altText: parsed.data.altText,
        source: 'EXTERNAL' as const,
        createdAt: new Date().toISOString(),
      };
      draft.media.unshift(entry);
      store.appendAudit(draft, req.adminUser!, 'CREATE', 'MEDIA', `Registered external media "${entry.title}".`, entry.id);
      return entry;
    });
    return res.status(201).json({ asset });
  });

  app.put('/api/admin/media/:id', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    const schema = z.object({
      title: z.string().trim().min(1).max(160),
      altText: z.string().trim().max(240).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid media metadata.' });

    try {
      const updated = await store.mutate((draft) => {
        const asset = draft.media.find((m) => m.id === req.params.id);
        if (!asset) throw new Error('NOT_FOUND');
        asset.title = parsed.data.title;
        asset.altText = parsed.data.altText;
        store.appendAudit(draft, req.adminUser!, 'UPDATE', 'MEDIA', `Updated media metadata for "${asset.title}".`, asset.id);
        return asset;
      });
      return res.json({ asset: updated });
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_FOUND') {
        return res.status(404).json({ error: 'Media asset not found.' });
      }
      return res.status(500).json({ error: `Unable to update media asset. ${describeDbErrorHint(err)}` });
    }
  });

  app.get('/api/admin/media/:id/usage', requireAuth(CAN_VIEW_ADMIN), (req, res) => {
    const state = store.getState();
    const asset = state.media.find((m) => m.id === req.params.id);
    if (!asset) return res.status(404).json({ error: 'Media asset not found.' });
    const references = findMediaAssetReferences(state, asset.url);
    return res.json({ references });
  });

  app.delete('/api/admin/media/:id', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    const force = req.query.force === 'true';
    try {
      const state = store.getState();
      const target = state.media.find((m) => m.id === req.params.id);
      if (!target) return res.status(404).json({ error: 'Media asset not found.' });
      const references = findMediaAssetReferences(state, target.url);
      if (references.length > 0 && !force) {
        return res.status(409).json({
          error: `This asset is currently used in ${references.length} place(s). Remove its references or confirm forced deletion.`,
          references,
        });
      }

      await deleteStoredMediaObject(target);
      await store.mutate((draft) => {
        const idx = draft.media.findIndex((m) => m.id === req.params.id);
        if (idx !== -1) {
          const [removed] = draft.media.splice(idx, 1);
          store.appendAudit(draft, req.adminUser!, 'DELETE', 'MEDIA', `Removed media "${removed.title}".`, removed.id);
        }
      });
      return res.json({ ok: true });
    } catch (err) {
      return res.status(500).json({ error: `Unable to delete media asset. ${describeDbErrorHint(err)}` });
    }
  });

  // Navigation
  const navItemSchema = z.object({
    id: z.string().trim().min(1).max(80),
    label: z.string().trim().min(1).max(60),
    url: safeUrlSchema.refine((v) => v.trim().length > 0, { message: 'Link URL is required.' }),
    location: z.enum(['HEADER', 'FOOTER_COMPANY', 'FOOTER_LEGAL']),
    description: z.string().trim().max(200).optional(),
    parentId: z.string().trim().max(80).optional(),
    displayOrder: z.number().int().min(0),
    visible: z.boolean(),
    openInNewTab: z.boolean().optional(),
    isCta: z.boolean().optional(),
  });

  app.get('/api/admin/navigation', requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    return res.json({ navigation: store.getState().navigation });
  });

  app.put('/api/admin/navigation', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    const schema = z.object({ items: z.array(navItemSchema) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid navigation.' });
    const navigation = await store.mutate((draft) => {
      let normalized = parsed.data.items;
      normalized = normalizeLocationOrders(normalized, 'HEADER');
      normalized = normalizeLocationOrders(normalized, 'FOOTER_COMPANY');
      normalized = normalizeLocationOrders(normalized, 'FOOTER_LEGAL');
      draft.navigation = normalized;
      store.appendAudit(draft, req.adminUser!, 'UPDATE', 'NAVIGATION', 'Updated site navigation links.');
      return draft.navigation;
    });
    return res.json({ navigation });
  });

  app.post('/api/admin/navigation/items', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    const createSchema = navItemSchema.omit({ id: true, displayOrder: true }).extend({
      id: z.string().trim().min(1).max(80).optional(),
    });
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid navigation item.' });
    const id = parsed.data.id || generateId('nav');
    const result = await store.mutate((draft) => {
      const nextList = addNavItem(draft.navigation, { ...parsed.data, id });
      draft.navigation = nextList;
      const item = draft.navigation.find((n) => n.id === id)!;
      store.appendAudit(draft, req.adminUser!, 'CREATE', 'NAVIGATION', `Added navigation item "${item.label}".`, id);
      return { item, navigation: draft.navigation };
    });
    return res.status(201).json(result);
  });

  app.put('/api/admin/navigation/items/:id', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    const patchSchema = navItemSchema.partial().omit({ id: true });
    const parsed = patchSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid navigation item.' });
    const direction = req.body?.direction;
    const id = req.params.id;
    const result = await store.mutate((draft) => {
      if (!draft.navigation.some((n) => n.id === id)) return null;
      let nextList = updateNavItem(draft.navigation, id, parsed.data);
      if (direction === 'up' || direction === 'down') {
        nextList = moveNavItem(nextList, id, direction);
      }
      draft.navigation = nextList;
      const item = draft.navigation.find((n) => n.id === id)!;
      store.appendAudit(draft, req.adminUser!, 'UPDATE', 'NAVIGATION', `Updated navigation item "${item.label}".`, id);
      return { item, navigation: draft.navigation };
    });
    if (!result) return res.status(404).json({ error: 'Navigation item not found.' });
    return res.json(result);
  });

  app.delete('/api/admin/navigation/items/:id', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    const id = req.params.id;
    const result = await store.mutate((draft) => {
      const target = draft.navigation.find((n) => n.id === id);
      if (!target) return null;
      draft.navigation = removeNavItem(draft.navigation, id);
      store.appendAudit(draft, req.adminUser!, 'DELETE', 'NAVIGATION', `Removed navigation item "${target.label}".`, id);
      return { navigation: draft.navigation };
    });
    if (!result) return res.status(404).json({ error: 'Navigation item not found.' });
    return res.json(result);
  });

  // Theme & Appearance
  app.get('/api/admin/theme', requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    return res.json({
      theme: {
        ...store.getState().theme,
        logoImageUrl: store.getState().theme.logoImageUrl || DEFAULT_LOGO_URL,
        colorMode: store.getState().theme.colorMode || 'light',
      },
    });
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
      accentRed: hexSchema.optional(),
      accentRedHover: hexSchema.optional(),
      accentRedPressed: hexSchema.optional(),
      accentRedTint: hexSchema.optional(),
      inkColor: hexSchema.optional(),
      textSecondaryColor: hexSchema.optional(),
      textMutedColor: hexSchema.optional(),
      borderColor: hexSchema.optional(),
      buttonRadiusPx: z.number().int().min(0).max(24),
      headingFont: z.string().trim().min(2).max(80),
      bodyFont: z.string().trim().min(2).max(80),
      headerStyle: z.enum(['transparent_hero', 'solid_ivory']),
      footerBg: hexSchema,
      animationsEnabled: z.boolean(),
      logoText: z.string().trim().min(2).max(80),
      logoImageUrl: safeUrlSchema.optional(),
      colorMode: z.enum(['light', 'dark']).optional().default('light'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid theme.' });
    const theme = await store.mutate((draft) => {
      draft.theme = { ...draft.theme, ...parsed.data, updatedAt: new Date().toISOString() };
      store.appendAudit(draft, req.adminUser!, 'UPDATE', 'THEME', 'Updated site theme and appearance.');
      return draft.theme;
    });
    return res.json({ theme });
  });

  // General Settings & SEO
  function enrichSettingsForResponse(s: ReturnType<typeof store.getState>['settings']) {
    return {
      ...s,
      footerCreditText: s.footerCreditText ?? DEFAULT_FOOTER_CREDIT,
      partnersEyebrow: s.partnersEyebrow ?? DEFAULT_PARTNERS_COPY.eyebrow,
      partnersHeadline: s.partnersHeadline ?? DEFAULT_PARTNERS_COPY.headline,
      partnersDescription: s.partnersDescription ?? DEFAULT_PARTNERS_COPY.description,
      partnersEnabled: s.partnersEnabled ?? true,
      partnerBrands: resolvePartnerBrands(s.partnerBrands),
      whyChooseUsEyebrow: s.whyChooseUsEyebrow ?? DEFAULT_WHY_CHOOSE_COPY.eyebrow,
      whyChooseUsHeadline: s.whyChooseUsHeadline ?? DEFAULT_WHY_CHOOSE_COPY.headline,
      whyChooseUsDescription: s.whyChooseUsDescription ?? DEFAULT_WHY_CHOOSE_COPY.description,
      whyChooseUsEnabled: s.whyChooseUsEnabled ?? true,
      purposeCards: resolvePurposeCards(s.purposeCards),
      corePillars: resolveCorePillars(s.corePillars),
      homeMetrics: resolveHomeMetrics(s.homeMetrics),
      partnerships: resolvePartnerships(s.partnerships),
      uiCopy: resolveSiteUiCopy(s.uiCopy),
      quickConnect: resolveQuickConnect(s.quickConnect),
      seo: resolveSeoSettings(s.seo),
      homeModules: resolveHomeModules(s.homeModules),
      referencePrefixes: resolveReferencePrefixes(s.referencePrefixes),
    };
  }

  app.get('/api/admin/settings', requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    return res.json({
      settings: enrichSettingsForResponse(store.getState().settings),
    });
  });

  app.put('/api/admin/settings', requireAuth(CAN_EDIT_CONTENT), async (req: AuthedRequest, res) => {
    const hexColorSchema = z
      .string()
      .trim()
      .regex(/^#[0-9a-fA-F]{6}$/, 'Accent color must be a valid 6-digit hex color (e.g. #RRGGBB).');
    const optionalHttpUrlSchema = z
      .string()
      .trim()
      .max(500)
      .refine((v) => v === '' || v.startsWith('/') || /^https?:\/\//i.test(v), {
        message: 'URL must start with https://, http://, or /.',
      })
      .optional();
    const homeMetricSchema = z.object({
      id: z.string().trim().min(1).max(80),
      value: z.number().finite().min(0).max(1000000),
      suffix: z.string().max(16).default(''),
      label: z.string().trim().min(1).max(120),
      detail: z.string().trim().max(260).default(''),
      accentHex: hexColorSchema,
      useLiveCount: z.enum(['none', 'products', 'categories', 'services']).optional().default('none'),
      visible: z.boolean().default(true),
    });
    const partnershipSchema = z.object({
      id: z.string().trim().min(1).max(80),
      index: z.string().trim().min(1).max(12),
      title: z.string().trim().min(1).max(120),
      body: z.string().trim().max(600).default(''),
      visible: z.boolean().default(true),
    });
    const purposeCardSchema = z.object({
      id: z.string().trim().min(1).max(80),
      index: z.string().trim().min(1).max(12),
      title: z.string().trim().min(1).max(100),
      tag: z.string().trim().max(80).default(''),
      quote: z.string().trim().max(600).default(''),
      accentHex: hexColorSchema,
      iconName: z.string().trim().min(1).max(40).default('Layers'),
      visible: z.boolean().default(true),
    });
    const corePillarSchema = z.object({
      id: z.string().trim().min(1).max(80),
      number: z.string().trim().min(1).max(12),
      label: z.string().trim().min(1).max(60),
      headline: z.string().trim().min(1).max(140),
      description: z.string().trim().max(700).default(''),
      points: z.array(z.string().trim().max(160)).max(8).default([]),
      accentHex: hexColorSchema,
      iconName: z.string().trim().min(1).max(40).default('Wrench'),
      visible: z.boolean().default(true),
    });
    const partnerBrandSchema = z.object({
      id: z.string().trim().min(1).max(80),
      name: z.string().trim().min(1).max(100),
      categoryLabel: z.string().trim().max(100).default(''),
      accentHex: hexColorSchema,
      wordmarkKey: z.string().trim().max(60).optional(),
      logoImageUrl: optionalHttpUrlSchema,
      websiteUrl: optionalHttpUrlSchema,
      visible: z.boolean().default(true),
    });
    const uiCopySchema = z
      .object({
        home: z.record(z.string(), z.string().trim().max(300)).optional(),
        footer: z.record(z.string(), z.string().trim().max(200)).optional(),
        quickConnectUi: z.record(z.string(), z.string().trim().max(200)).optional(),
        services: z.record(z.string(), z.string().trim().max(500)).optional(),
        catalogue: z.record(z.string(), z.string().trim().max(300)).optional(),
        productDetail: z.record(z.string(), z.string().trim().max(400)).optional(),
        forms: z.record(z.string(), z.string().trim().max(400)).optional(),
        quoteList: z.record(z.string(), z.string().trim().max(400)).optional(),
        quoteDrawer: z.record(z.string(), z.string().trim().max(400)).optional(),
        confirmation: z.record(z.string(), z.string().trim().max(500)).optional(),
        notFound: z.record(z.string(), z.string().trim().max(400)).optional(),
        common: z.record(z.string(), z.string().trim().max(300)).optional(),
      })
      .optional();
    const quickConnectTopicSchema = z.object({
      id: z.string().trim().min(1).max(80),
      label: z.string().trim().min(1).max(80),
      text: z.string().trim().min(1).max(400),
    });
    const quickConnectSchema = z.object({
      enabled: z.boolean(),
      title: z.string().trim().min(1).max(60),
      statusText: z.string().trim().min(1).max(80),
      greeting: z.string().trim().max(400),
      whatsappNumber: z.string().trim().max(30),
      whatsappDisplay: z.string().trim().max(40),
      email: z.union([z.literal(''), z.string().trim().email()]),
      mobile: z.string().trim().max(40),
      mobileHref: safeUrlSchema,
      defaultMessage: z.string().trim().max(400),
      topics: z.array(quickConnectTopicSchema).max(10),
    });
    const seoSchema = z.object({
      siteName: z.string().trim().min(2).max(120),
      defaultOgTitle: z.string().trim().min(2).max(200),
      defaultOgDescription: z.string().trim().max(400),
      defaultOgImage: safeUrlSchema,
      faviconUrl: safeUrlSchema,
      twitterCard: z.enum(['summary', 'summary_large_image']),
      twitterHandle: z.string().trim().max(80),
      searchIndexingEnabled: z.boolean(),
      allowSitemap: z.boolean(),
    }).optional();
    const homeModuleSchema = z.object({
      id: z.string().trim().min(1).max(80),
      type: z.enum(['hero', 'metrics', 'who_we_are', 'categories', 'services', 'why_choose_us', 'partners', 'contact_cta', 'custom_sections']),
      visible: z.boolean(),
      displayOrder: z.number().int().min(0).max(999),
    });
    const referencePrefixesSchema = z.object({
      rfq: z.string().trim().min(2).max(30),
      enquiry: z.string().trim().min(2).max(30),
    }).optional();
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
      footerCreditText: z.string().trim().max(200).optional(),
      partnersEyebrow: z.string().trim().max(100).optional(),
      partnersHeadline: z.string().trim().max(240).optional(),
      partnersDescription: z.string().trim().max(500).optional(),
      partnersEnabled: z.boolean().optional(),
      partnerBrands: z.array(partnerBrandSchema).max(30).optional(),
      whyChooseUsEyebrow: z.string().trim().max(100).optional(),
      whyChooseUsHeadline: z.string().trim().max(240).optional(),
      whyChooseUsDescription: z.string().trim().max(500).optional(),
      whyChooseUsEnabled: z.boolean().optional(),
      purposeCards: z.array(purposeCardSchema).max(12).optional(),
      corePillars: z.array(corePillarSchema).max(12).optional(),
      homeMetrics: z.array(homeMetricSchema).max(12).optional(),
      partnerships: z.array(partnershipSchema).max(12).optional(),
      uiCopy: uiCopySchema,
      quickConnect: quickConnectSchema.optional(),
      maintenanceMode: z.boolean(),
      defaultSeoTitle: z.string().trim().max(200),
      defaultSeoDescription: z.string().trim().max(400),
      canonicalBaseUrl: safeUrlSchema,
      seo: seoSchema,
      homeModules: z.array(homeModuleSchema).max(20).optional(),
      referencePrefixes: referencePrefixesSchema,
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings.' });
    const settings = await store.mutate((draft) => {
      draft.settings = {
        ...draft.settings,
        ...parsed.data,
        partnersEnabled: parsed.data.partnersEnabled ?? draft.settings.partnersEnabled ?? true,
        partnerBrands: parsed.data.partnerBrands
          ? resolvePartnerBrands(parsed.data.partnerBrands)
          : draft.settings.partnerBrands,
        whyChooseUsEnabled: parsed.data.whyChooseUsEnabled ?? draft.settings.whyChooseUsEnabled ?? true,
        purposeCards: parsed.data.purposeCards
          ? resolvePurposeCards(parsed.data.purposeCards)
          : draft.settings.purposeCards,
        corePillars: parsed.data.corePillars
          ? resolveCorePillars(parsed.data.corePillars)
          : draft.settings.corePillars,
        homeMetrics: parsed.data.homeMetrics
          ? resolveHomeMetrics(parsed.data.homeMetrics)
          : draft.settings.homeMetrics,
        partnerships: parsed.data.partnerships
          ? resolvePartnerships(parsed.data.partnerships)
          : draft.settings.partnerships,
        uiCopy: parsed.data.uiCopy
          ? resolveSiteUiCopy(parsed.data.uiCopy)
          : draft.settings.uiCopy,
        quickConnect: parsed.data.quickConnect
          ? resolveQuickConnect(parsed.data.quickConnect)
          : resolveQuickConnect(draft.settings.quickConnect),
        seo: parsed.data.seo
          ? resolveSeoSettings({ ...draft.settings.seo, ...parsed.data.seo })
          : resolveSeoSettings(draft.settings.seo),
        homeModules: parsed.data.homeModules
          ? resolveHomeModules(parsed.data.homeModules)
          : resolveHomeModules(draft.settings.homeModules),
        referencePrefixes: parsed.data.referencePrefixes
          ? resolveReferencePrefixes({ ...draft.settings.referencePrefixes, ...parsed.data.referencePrefixes })
          : resolveReferencePrefixes(draft.settings.referencePrefixes),
        updatedAt: new Date().toISOString(),
      };
      store.appendAudit(draft, req.adminUser!, 'UPDATE', 'SETTINGS', 'Updated global company, homepage modules, Quick Connect, UI copy, and SEO settings.');
      return enrichSettingsForResponse(draft.settings);
    });
    return res.json({ settings });
  });

  // Email Settings & Logs
  app.get('/api/admin/email-settings', requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    const state = store.getState();
    const emailSettings = resolveRuntimeEmailSettings(state.emailSettings);
    const smtpCfg = resolveSmtpConfig();
    const resolution = resolveActiveProvider(emailSettings.provider);
    const envConfigured = resolution.provider !== 'none';
    return res.json({
      emailSettings,
      envConfigured,
      detectedProvider: resolution.provider === 'none' ? 'none' : resolution.providerUsed,
      smtpConfigured: Boolean(smtpCfg && (!smtpCfg.isGmail || (smtpCfg.user && smtpCfg.pass))),
      neonConfigured: isNeonConfigured(),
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

  app.get('/api/admin/email-logs', requireAuth(CAN_VIEW_ADMIN), async (_req, res) => {
    if (isNeonConfigured()) {
      try {
        const logs = await listEmailLogsFromNeon();
        return res.json({ logs });
      } catch (err) {
        const hint = describeDbErrorHint(err);
        console.error('[api/admin/email-logs] Neon read failed:', err instanceof Error ? err.message : err);
        return res.status(500).json({ error: `Unable to retrieve email delivery logs. ${hint}` });
      }
    }
    return res.json({ logs: store.getState().emailLogs });
  });

  app.post('/api/admin/email-logs/:id/retry', requireAuth(['SUPER_ADMIN', 'SALES_USER']), async (req: AuthedRequest, res) => {
    if (isNeonConfigured()) {
      try {
        const log = await getEmailLogByIdFromNeon(req.params.id);
        if (!log) return res.status(404).json({ error: 'Email log not found.' });
        if (log.status === 'SENT') {
          return res.json({ log, alreadySent: true });
        }
        const relatedAttachments =
          log.recipientRole === 'INTERNAL' &&
          (log.relatedType === 'ENQUIRY' || log.relatedType === 'QUOTATION')
            ? await getSubmissionAttachmentsFromNeon(log.relatedType, log.relatedId)
            : undefined;
        const result = await dispatchEmail({
          settings: resolveRuntimeEmailSettings(store.getState().emailSettings),
          to: log.to,
          cc: log.cc,
          replyTo: log.replyTo,
          subject: log.subject,
          htmlBody: log.htmlBody,
          attachments: loadSavedEmailAttachments(relatedAttachments, ATTACHMENTS_DIR),
        });
        const updated = await updateEmailLogResultInNeon({
          logId: log.id,
          relatedType: log.relatedType,
          relatedId: log.relatedId,
          recipientRole: log.recipientRole,
          status: result.status,
          providerUsed: result.providerUsed,
          providerMessageId: result.providerMessageId,
          errorMessage: result.errorMessage,
          attemptsUsed: result.attemptsUsed,
        });
        await store
          .mutate((draft) => {
            store.appendAudit(draft, req.adminUser!, 'RETRY_EMAIL', 'EMAIL', `Retried notification ${log.referenceNumber} (${result.status}).`, log.id);
          })
          .catch(() => {});
        return res.json({ log: updated ?? log });
      } catch (err) {
        console.error('[api/admin/email-logs/:id/retry] Error:', err instanceof Error ? err.message : err);
        return res.status(500).json({ error: 'Unable to retry email notification.' });
      }
    }

    const log = store.getState().emailLogs.find((l) => l.id === req.params.id);
    if (!log) return res.status(404).json({ error: 'Email log not found.' });
    if (log.status === 'SENT') {
      return res.json({ log, alreadySent: true });
    }
    const stateSnapshot = store.getState();
    const relatedAttachments =
      log.recipientRole === 'INTERNAL'
        ? log.relatedType === 'QUOTATION'
          ? stateSnapshot.quotations.find((q) => q.id === log.relatedId)?.attachments
          : log.relatedType === 'ENQUIRY'
          ? stateSnapshot.enquiries.find((e) => e.id === log.relatedId)?.attachments
          : undefined
        : undefined;
    const result = await dispatchEmail({
      settings: resolveRuntimeEmailSettings(stateSnapshot.emailSettings),
      to: log.to,
      cc: log.cc,
      replyTo: log.replyTo,
      subject: log.subject,
      htmlBody: log.htmlBody,
      attachments: loadSavedEmailAttachments(relatedAttachments, ATTACHMENTS_DIR),
    });
    const updated = await store.mutate((draft) => {
      const target = draft.emailLogs.find((l) => l.id === log.id);
      if (!target) throw new Error('NOT_FOUND');
      const now = new Date().toISOString();
      target.status = result.status;
      target.providerUsed = result.providerUsed;
      if (result.providerMessageId) target.providerMessageId = result.providerMessageId;
      target.errorMessage = result.errorMessage;
      target.attempts += result.attemptsUsed;
      target.lastAttemptAt = now;
      if (result.status === 'SENT') target.sentAt = now;
      if (target.relatedType === 'QUOTATION') {
        const q = draft.quotations.find((x) => x.id === target.relatedId);
        if (q) {
          if (target.recipientRole === 'CUSTOMER') {
            q.ackEmailStatus = result.status;
          } else {
            q.emailStatus = result.status;
          }
        }
      } else if (target.relatedType === 'ENQUIRY') {
        const e = draft.enquiries.find((x) => x.id === target.relatedId);
        if (e) {
          if (target.recipientRole === 'CUSTOMER') {
            e.ackEmailStatus = result.status;
          } else {
            e.emailStatus = result.status;
          }
        }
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
    const companyName = store.getState().settings.companyName || DEFAULT_WEBSITE_SETTINGS.companyName;
    const testSubject = `${companyName} | Email Configuration Test`;
    const htmlBody = buildBrandedEmailHtml({
      eyebrow: 'Verification Check',
      heading: 'Email Configuration Test',
      referenceNumber: 'TEST-CHECK',
      submittedAt: new Date().toUTCString(),
      intro: `This is a verification message sent from the ${companyName} CMS.`,
      companyName,
      colors: themeToEmailColors(store.getState().theme),
      rows: [{ label: 'Initiated By', value: req.adminUser!.name }],
      nextSteps: 'If you received this email, outbound delivery is properly configured.',
    });
    const result = await dispatchEmail({
      settings: resolveRuntimeEmailSettings(store.getState().emailSettings),
      to: [parsed.data.toEmail],
      subject: testSubject,
      htmlBody,
    });
    if (isNeonConfigured()) {
      try {
        const reserved = await reserveEmailLogInNeon({
          relatedType: 'TEST',
          relatedId: 'test',
          referenceNumber: 'TEST-CHECK',
          recipientRole: 'TEST',
          to: [parsed.data.toEmail],
          cc: [],
          subject: testSubject,
          htmlBody,
        });
        if (reserved.log) {
          await updateEmailLogResultInNeon({
            logId: reserved.log.id,
            relatedType: 'TEST',
            relatedId: 'test',
            recipientRole: 'TEST',
            status: result.status,
            providerUsed: result.providerUsed,
            providerMessageId: result.providerMessageId,
            errorMessage: result.errorMessage,
            attemptsUsed: result.attemptsUsed,
          });
        }
      } catch (err) {
        console.error('[api/admin/email/test] Failed to persist test log in Neon:', err instanceof Error ? err.message : err);
      }
    } else {
      await store.mutate((draft) => {
        const now = new Date().toISOString();
        draft.emailLogs.unshift({
          id: generateId('eml'),
          relatedType: 'TEST',
          relatedId: 'test',
          referenceNumber: 'TEST-CHECK',
          recipientRole: 'TEST',
          to: [parsed.data.toEmail],
          cc: [],
          subject: testSubject,
          htmlBody,
          status: result.status,
          providerUsed: result.providerUsed,
          providerMessageId: result.providerMessageId,
          errorMessage: result.errorMessage,
          attempts: result.attemptsUsed,
          createdAt: now,
          lastAttemptAt: now,
          sentAt: result.status === 'SENT' ? now : undefined,
        });
      });
    }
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
    } catch (err) {
      if (err instanceof Error && err.message === 'DUPLICATE_EMAIL') {
        return res.status(409).json({ error: 'A user with this email already exists.' });
      }
      return res.status(500).json({ error: `Unable to create user. ${describeDbErrorHint(err)}` });
    }
  });

  app.put('/api/admin/users/:id', requireAuth(ONLY_SUPER_ADMIN), async (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(100),
      email: z.string().trim().email().max(180).optional(),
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
        if (record.id === req.adminUser!.id && (!parsed.data.active || parsed.data.role !== 'SUPER_ADMIN')) {
          throw new Error('SELF_PROTECT');
        }
        const activeSuperAdmins = draft.users.filter((u) => u.role === 'SUPER_ADMIN' && u.active);
        if (
          record.role === 'SUPER_ADMIN' &&
          record.active &&
          (!parsed.data.active || parsed.data.role !== 'SUPER_ADMIN') &&
          activeSuperAdmins.length <= 1
        ) {
          throw new Error('LAST_SUPER_ADMIN');
        }
        if (parsed.data.email) {
          const nextEmail = parsed.data.email.toLowerCase();
          const emailTaken = draft.users.some(
            (u) => u.id !== record.id && u.email.toLowerCase() === nextEmail
          );
          if (emailTaken) throw new Error('EMAIL_TAKEN');
          record.email = nextEmail;
        }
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
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_FOUND') {
        return res.status(404).json({ error: 'User not found.' });
      }
      if (err instanceof Error && err.message === 'SELF_PROTECT') {
        return res.status(409).json({ error: 'You cannot deactivate or demote your own account.' });
      }
      if (err instanceof Error && err.message === 'EMAIL_TAKEN') {
        return res.status(409).json({ error: 'That email address is already used by another account.' });
      }
      if (err instanceof Error && err.message === 'LAST_SUPER_ADMIN') {
        return res.status(409).json({ error: 'At least one active Super Admin account must remain.' });
      }
      return res.status(500).json({ error: `Unable to update user. ${describeDbErrorHint(err)}` });
    }
  });

  app.delete('/api/admin/users/:id', requireAuth(ONLY_SUPER_ADMIN), async (req: AuthedRequest, res) => {
    try {
      await store.mutate((draft) => {
        const idx = draft.users.findIndex((u) => u.id === req.params.id);
        if (idx === -1) throw new Error('NOT_FOUND');
        const target = draft.users[idx];
        if (target.id === req.adminUser!.id) throw new Error('SELF_PROTECT');
        const activeSuperAdmins = draft.users.filter((u) => u.role === 'SUPER_ADMIN' && u.active);
        if (target.role === 'SUPER_ADMIN' && target.active && activeSuperAdmins.length <= 1) {
          throw new Error('LAST_SUPER_ADMIN');
        }
        draft.users.splice(idx, 1);
        draft.sessions = draft.sessions.filter((s) => s.userId !== target.id);
        store.appendAudit(draft, req.adminUser!, 'DELETE', 'USER', `Deleted user ${target.email}.`, target.id);
      });
      return res.json({ ok: true });
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_FOUND') {
        return res.status(404).json({ error: 'User not found.' });
      }
      if (err instanceof Error && err.message === 'SELF_PROTECT') {
        return res.status(409).json({ error: 'You cannot delete your own active account.' });
      }
      if (err instanceof Error && err.message === 'LAST_SUPER_ADMIN') {
        return res.status(409).json({ error: 'At least one active Super Admin account must remain.' });
      }
      return res.status(500).json({ error: `Unable to delete user. ${describeDbErrorHint(err)}` });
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

  // Ensure JSON/body-parser and unhandled API errors always return clean JSON (never HTML stack traces)
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    const status =
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      Number.isInteger((err as { status?: unknown }).status)
        ? Number((err as { status: number }).status)
        : 500;
    const isApiOrBodyError =
      req.path.startsWith('/api') || status === 400 || status === 413;
    if (!isApiOrBodyError) {
      return next(err);
    }
    console.error('[api] Unhandled error:', redactErrorText(err));
    if (res.headersSent) return;
    return res.status(status >= 400 && status < 600 ? status : 500).json({
      error:
        status === 413
          ? 'Request payload is too large.'
          : status === 400
            ? 'Invalid request body.'
            : 'Server error. Please try again shortly.',
    });
  });

  return app;
}
