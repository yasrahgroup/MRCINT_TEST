import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { createApiApp } from './server/apiApp.ts';
import {
  buildRobotsTxt,
  createBoundedRateLimiter,
  staticAssetHeadersMiddleware,
} from './server/botProtection.ts';
import { store, UPLOADS_DIR } from './server/store.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);

async function startServer() {
  const mediaRateLimit = createBoundedRateLimiter({
    keyPrefix: 'media-assets',
    maxRequests: 120,
    windowMs: 60 * 1000,
  });

  const app = createApiApp({
    isServerless: false,
    mountExtraRoutes: (expressApp) => {
      // Always serve robots.txt before bot filtering so compliant crawlers receive Disallow: /
      expressApp.get('/robots.txt', (_req, res) => {
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.type('text/plain').send(buildRobotsTxt());
      });

      // Serve uploaded files safely with path confinement, anti-index headers, and rate limiting
      expressApp.get('/uploads/:filename', mediaRateLimit, staticAssetHeadersMiddleware, (req, res) => {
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
        expressApp.use('/src/assets/images', mediaRateLimit, staticAssetHeadersMiddleware, express.static(srcImagesDir));
      }

      expressApp.use('/assets', staticAssetHeadersMiddleware);

      // Sitemap disabled by default; only served when ALLOW_SITEMAP=true
      expressApp.get('/sitemap.xml', async (_req, res) => {
        try {
          await store.ensureFresh();
        } catch {
          return res.status(503).type('text/plain').send('Sitemap temporarily unavailable.');
        }
        const state = store.getState();
        const base = (state.settings.canonicalBaseUrl || `http://localhost:${PORT}`).replace(/\/$/, '');
        const urls: string[] = [
          `${base}/`,
          `${base}/products`,
          `${base}/services`,
          `${base}/lets-talk`,
        ];
        const protectedSlugs = new Set(['home', 'privacy-policy', 'terms-and-conditions']);
        for (const p of state.pages.filter((p) => p.status === 'PUBLISHED')) {
          if (p.slug === 'privacy-policy' || p.slug === 'terms-and-conditions') {
            urls.push(`${base}/${p.slug}`);
          } else if (!protectedSlugs.has(p.slug)) {
            urls.push(`${base}/pages/${p.slug}`);
          }
        }
        for (const c of state.categories.filter((c) => c.status === 'PUBLISHED')) {
          urls.push(`${base}/products/category/${c.slug}`);
        }
        for (const p of state.products.filter((p) => p.status === 'PUBLISHED')) {
          urls.push(`${base}/products/${p.slug}`);
        }
        for (const s of state.services.filter((s) => s.status === 'PUBLISHED')) {
          urls.push(`${base}/services/${s.slug}`);
        }
        const escapeXml = (s: string) =>
          s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${escapeXml(u)}</loc></url>`).join('\n')}
</urlset>`;
        res.type('application/xml').send(xml);
      });
    },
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
