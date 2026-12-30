import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'path';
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
import {
  resolveActiveProvider,
  resolveRuntimeEmailSettings,
  resolveSmtpConfig,
} from './email.ts';
import { isNeonConfigured } from './neonDb.ts';
import { store, UPLOADS_DIR } from './store.ts';
import {
  cleanupAttachmentFiles,
  enquirySchema,
  isSpamSubmission,
  redactErrorText,
  rfqSchema,
  saveIncomingAttachments,
} from './submissionHelpers.ts';
import { processEnquirySubmission, processRfqSubmission } from './submissions.ts';

const ATTACHMENTS_DIR = path.resolve(UPLOADS_DIR, 'attachments');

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
  const emailSettings = resolveRuntimeEmailSettings(store.getState().emailSettings);
  const provider = resolveActiveProvider(emailSettings.provider);
  const smtp = resolveSmtpConfig();
  return res.json({
    ok: true,
    neonConfigured: isNeonConfigured(),
    smtpConfigured: Boolean(smtp && (!smtp.isGmail || (smtp.user && smtp.pass))),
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
  if (isSpamSubmission(input)) {
    return res.status(400).json({ error: 'Unable to verify submission. Please reload the page and try again.' });
  }
  let writtenPaths: string[] = [];

  try {
    const attachmentResult = saveIncomingAttachments(input.attachments, ATTACHMENTS_DIR);
    writtenPaths = attachmentResult.writtenPaths;

    const emailSettings = resolveRuntimeEmailSettings(store.getState().emailSettings);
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

app.post('/api/public/enquiries', enquiryLimit, async (req, res) => {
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

    const emailSettings = resolveRuntimeEmailSettings(store.getState().emailSettings);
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
