import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, it } from 'node:test';
import {
  DEFAULT_CORE_PILLARS,
  DEFAULT_HOME_METRICS,
  DEFAULT_PARTNERSHIPS,
  DEFAULT_PARTNER_BRANDS,
  DEFAULT_PURPOSE_CARDS,
  DEFAULT_SITE_UI_COPY,
  DEFAULT_THEME_SETTINGS,
  resolveCorePillars,
  resolveHomeMetrics,
  resolveHomeModules,
  resolvePartnerBrands,
  resolveReferencePrefixes,
  resolveSeoSettings,
  resolvePartnerships,
  resolvePurposeCards,
  resolveSiteUiCopy,
  resolveThemeSettings,
  resolveWebsiteSettings,
} from '../shared/defaults.ts';
import { createApiApp } from '../server/apiApp.ts';
import { signStatelessSessionToken } from '../server/auth.ts';
import { hashToken, store } from '../server/store.ts';

function startTestServer() {
  const app = createApiApp();
  const server = http.createServer(app);
  return new Promise<{ server: http.Server; baseUrl: string }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

describe('CMS content resolvers and defaults', () => {
  it('returns exact default datasets when CMS input is missing or empty', () => {
    assert.deepEqual(resolveHomeMetrics(undefined), DEFAULT_HOME_METRICS);
    assert.deepEqual(resolveHomeMetrics([]), DEFAULT_HOME_METRICS);
    assert.deepEqual(resolvePartnerships(null), DEFAULT_PARTNERSHIPS);
    assert.deepEqual(resolvePurposeCards(undefined), DEFAULT_PURPOSE_CARDS);
    assert.deepEqual(resolveCorePillars(undefined), DEFAULT_CORE_PILLARS);
    assert.deepEqual(resolvePartnerBrands(undefined), DEFAULT_PARTNER_BRANDS);
    assert.deepEqual(resolveSiteUiCopy(undefined), DEFAULT_SITE_UI_COPY);
    assert.equal(Object.keys(resolveSiteUiCopy(undefined)).length, 12);
  });

  it('sanitizes malformed hex colors, unsafe URLs, and invalid live count sources', () => {
    const metrics = resolveHomeMetrics([
      {
        id: 'm1',
        value: 42.6,
        suffix: '+',
        label: ' Custom Metric ',
        detail: ' Detail ',
        accentHex: 'not-a-hex',
        useLiveCount: 'invalid' as 'none',
        visible: true,
      },
    ]);
    assert.equal(metrics.length, 1);
    assert.equal(metrics[0].value, 43);
    assert.equal(metrics[0].label, 'Custom Metric');
    assert.equal(metrics[0].accentHex, '#1A4378');
    assert.equal(metrics[0].useLiveCount, 'none');

    const brands = resolvePartnerBrands([
      {
        id: 'b1',
        name: ' Safe Brand ',
        categoryLabel: 'Power',
        accentHex: '#c93e3c',
        logoImageUrl: 'javascript:alert(1)',
        websiteUrl: 'https://example.com',
        visible: true,
      },
    ]);
    assert.equal(brands.length, 1);
    assert.equal(brands[0].name, 'Safe Brand');
    assert.equal(brands[0].accentHex, '#C93E3C');
    assert.equal(brands[0].logoImageUrl, undefined);
    assert.equal(brands[0].websiteUrl, 'https://example.com');
  });

  it('preserves valid custom items and supports reordering, visibility toggles, and points cleanup', () => {
    const pillars = resolveCorePillars([
      {
        id: 'p2',
        number: '01',
        label: 'Speed',
        headline: 'Fast Delivery',
        description: 'Quick regional fulfillment.',
        points: ['  Same-day dispatch  ', '', '   '],
        accentHex: '#1A4378',
        iconName: 'Zap',
        visible: true,
      },
      {
        id: 'p1',
        number: '02',
        label: 'Trust',
        headline: 'Verified Supply',
        description: 'Authorized lines.',
        points: ['ISO checked'],
        accentHex: '#C89028',
        iconName: 'Award',
        visible: false,
      },
    ]);
    assert.equal(pillars.length, 2);
    assert.equal(pillars[0].label, 'Speed');
    assert.deepEqual(pillars[0].points, ['Same-day dispatch']);
    assert.equal(pillars[1].visible, false);
  });

  it('merges partial UI copy overrides across all 12 groups while falling back on blank values', () => {
    const copy = resolveSiteUiCopy({
      footer: {
        headOffice: 'Regional HQ',
        backToTop: '   ',
      },
      common: {
        legalPrivacyTitle: 'Custom Privacy Notice',
      },
      notFound: {
        heading: 'Lost Page',
      },
    });
    assert.equal(copy.footer.headOffice, 'Regional HQ');
    assert.equal(copy.footer.backToTop, DEFAULT_SITE_UI_COPY.footer.backToTop);
    assert.equal(copy.common.legalPrivacyTitle, 'Custom Privacy Notice');
    assert.equal(copy.common.breadcrumbAriaLabel, DEFAULT_SITE_UI_COPY.common.breadcrumbAriaLabel);
    assert.equal(copy.notFound.heading, 'Lost Page');
    assert.equal(copy.notFound.returnHomeLabel, DEFAULT_SITE_UI_COPY.notFound.returnHomeLabel);
    assert.deepEqual(copy.catalogue, DEFAULT_SITE_UI_COPY.catalogue);
    assert.deepEqual(copy.productDetail, DEFAULT_SITE_UI_COPY.productDetail);
    assert.deepEqual(copy.forms, DEFAULT_SITE_UI_COPY.forms);
    assert.deepEqual(copy.quoteDrawer, DEFAULT_SITE_UI_COPY.quoteDrawer);
    assert.deepEqual(copy.confirmation, DEFAULT_SITE_UI_COPY.confirmation);
  });

  it('resolves theme and website settings defaults safely', () => {
    const theme = resolveThemeSettings(undefined);
    assert.equal(theme.logoImageUrl, DEFAULT_THEME_SETTINGS.logoImageUrl);
    assert.equal(theme.headingFont, DEFAULT_THEME_SETTINGS.headingFont);

    const settings = resolveWebsiteSettings(undefined);
    assert.equal(settings.companyName, 'MRC International');
    assert.deepEqual(settings.homeMetrics, DEFAULT_HOME_METRICS);
    assert.deepEqual(settings.partnerships, DEFAULT_PARTNERSHIPS);
    assert.deepEqual(settings.purposeCards, DEFAULT_PURPOSE_CARDS);
    assert.deepEqual(settings.corePillars, DEFAULT_CORE_PILLARS);
    assert.deepEqual(settings.partnerBrands, DEFAULT_PARTNER_BRANDS);
    assert.deepEqual(settings.uiCopy, DEFAULT_SITE_UI_COPY);
    assert.equal(settings.seo?.searchIndexingEnabled, false);
    assert.equal(settings.seo?.allowSitemap, false);
    assert.equal(settings.homeModules?.length, 9);
    assert.equal(settings.referencePrefixes?.rfq, 'MRC-RFQ');
    assert.equal(resolveSeoSettings({ siteName: '  ' }).siteName, 'MRC International');
    assert.equal(resolveHomeModules([{ id: 'x', type: 'hero', visible: true, displayOrder: 5 }]).length, 1);
    assert.equal(resolveReferencePrefixes({ rfq: 'bad prefix!' }).rfq, 'BADPREFIX');
  });
});

describe('CMS customization API read, write, validation, and reset', () => {
  it('enforces auth, validates payloads, persists updates, and restores defaults cleanly', async () => {
    const prevEnvPasscode = process.env.ADMIN_BOOTSTRAP_PASSCODE;
    const prevSessionSecret = process.env.SESSION_SECRET;
    process.env.ADMIN_BOOTSTRAP_PASSCODE = 'test-cms-passcode-12345';
    process.env.SESSION_SECRET = 'test-session-secret-key-987654';

    const originalSnapshot = structuredClone(store.getState());
    const { server, baseUrl } = await startTestServer();
    const browserHeaders = {
      'user-agent': 'Mozilla/5.0 Chrome/130.0.0.0',
      'content-type': 'application/json',
    };

    try {
      const nowMs = Date.now();
      const expMs = nowMs + 60 * 60 * 1000;
      const token = signStatelessSessionToken(
        {
          uid: 'usr-env-admin',
          email: 'admin@mrcint.com',
          name: 'Test Admin',
          role: 'SUPER_ADMIN',
          iat: nowMs,
          exp: expMs,
        },
        process.env.SESSION_SECRET
      );
      await store.mutate((draft) => {
        draft.sessions.push({
          tokenHash: hashToken(token),
          userId: 'usr-env-admin',
          createdAt: new Date(nowMs).toISOString(),
          lastActivityAt: new Date(nowMs).toISOString(),
          expiresAt: new Date(expMs).toISOString(),
        });
      });
      const authHeaders = { ...browserHeaders, authorization: `Bearer ${token}` };

      // 1. Public bootstrap returns all resolved defaults
      const pubRes = await fetch(`${baseUrl}/api/public/bootstrap`, { headers: browserHeaders });
      assert.equal(pubRes.status, 200);
      const pubData = (await pubRes.json()) as { settings: Record<string, unknown> };
      assert.ok(Array.isArray(pubData.settings.homeMetrics));
      assert.ok(Array.isArray(pubData.settings.partnerships));
      assert.ok(Array.isArray(pubData.settings.purposeCards));
      assert.ok(Array.isArray(pubData.settings.corePillars));
      assert.ok(Array.isArray(pubData.settings.partnerBrands));
      assert.equal(Object.keys(pubData.settings.uiCopy as Record<string, unknown>).length, 12);

      // 2. Unauthenticated PUT /api/admin/settings is blocked
      const unauthRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: browserHeaders,
        body: JSON.stringify(pubData.settings),
      });
      assert.equal(unauthRes.status, 401);

      // 3. Invalid hex color fails validation
      const badRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({
          ...pubData.settings,
          homeMetrics: [
            {
              id: 'm1',
              value: 10,
              suffix: '+',
              label: 'Test',
              detail: 'Detail',
              accentHex: 'INVALID',
              useLiveCount: 'none',
              visible: true,
            },
          ],
        }),
      });
      assert.equal(badRes.status, 400);

      // 4. Valid update persists & reflects on /api/public/bootstrap
      const updatedRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({
          ...pubData.settings,
          whyChooseUsEnabled: false,
          partnersEnabled: false,
          uiCopy: {
            ...(pubData.settings.uiCopy as Record<string, Record<string, string>>),
            footer: {
              ...((pubData.settings.uiCopy as Record<string, Record<string, string>>).footer),
              headOffice: 'Ajman HQ (CMS Updated)',
            },
            common: {
              ...((pubData.settings.uiCopy as Record<string, Record<string, string>>).common),
              legalPrivacyTitle: 'Privacy Policy (CMS)',
            },
          },
        }),
      });
      assert.equal(updatedRes.status, 200);

      const verifyRes = await fetch(`${baseUrl}/api/public/bootstrap`, { headers: browserHeaders });
      const verifyData = (await verifyRes.json()) as {
        settings: {
          whyChooseUsEnabled: boolean;
          partnersEnabled: boolean;
          uiCopy: { footer: { headOffice: string }; common: { legalPrivacyTitle: string } };
        };
      };
      assert.equal(verifyData.settings.whyChooseUsEnabled, false);
      assert.equal(verifyData.settings.partnersEnabled, false);
      assert.equal(verifyData.settings.uiCopy.footer.headOffice, 'Ajman HQ (CMS Updated)');
      assert.equal(verifyData.settings.uiCopy.common.legalPrivacyTitle, 'Privacy Policy (CMS)');

      // 5. Page section update preserves subtitle, secondaryBody, secondary CTA, and order
      const homePage = store.getState().pages.find((p) => p.slug === 'home');
      if (homePage && homePage.sections.length > 0) {
        const nextSections = homePage.sections.map((s, i) => ({
          ...s,
          subtitle: i === 0 ? 'Edited Subtitle' : s.subtitle,
          secondaryBody: i === 0 ? 'Edited Secondary Body' : s.secondaryBody,
          secondaryCtaLabel: i === 0 ? 'Learn More' : s.secondaryCtaLabel,
          secondaryCtaLink: i === 0 ? '/services' : s.secondaryCtaLink,
        }));
        const pagePutRes = await fetch(`${baseUrl}/api/admin/pages/${homePage.id}`, {
          method: 'PUT',
          headers: authHeaders,
          body: JSON.stringify({
            title: homePage.title,
            seoTitle: homePage.seoTitle,
            seoDescription: homePage.seoDescription,
            status: homePage.status,
            sections: nextSections,
          }),
        });
        assert.equal(pagePutRes.status, 200);
        const pageAfter = (await pagePutRes.json()) as { page: { sections: Array<{ subtitle?: string; secondaryBody?: string; secondaryCtaLabel?: string; secondaryCtaLink?: string }> } };
        assert.equal(pageAfter.page.sections[0].subtitle, 'Edited Subtitle');
        assert.equal(pageAfter.page.sections[0].secondaryBody, 'Edited Secondary Body');
        assert.equal(pageAfter.page.sections[0].secondaryCtaLabel, 'Learn More');
        assert.equal(pageAfter.page.sections[0].secondaryCtaLink, '/services');
      }

      // 6. Banner update persists secondary CTA & textAlignment
      const firstBanner = store.getState().banners[0];
      if (firstBanner) {
        const bannerPutRes = await fetch(`${baseUrl}/api/admin/banners/${firstBanner.id}`, {
          method: 'PUT',
          headers: authHeaders,
          body: JSON.stringify({
            ...firstBanner,
            secondaryCtaLabel: 'Contact Team',
            secondaryCtaLink: '/lets-talk',
            textAlignment: 'center',
          }),
        });
        assert.equal(bannerPutRes.status, 200);
        const bannerAfter = (await bannerPutRes.json()) as { banner: { secondaryCtaLabel: string; secondaryCtaLink: string; textAlignment: string } };
        assert.equal(bannerAfter.banner.secondaryCtaLabel, 'Contact Team');
        assert.equal(bannerAfter.banner.secondaryCtaLink, '/lets-talk');
        assert.equal(bannerAfter.banner.textAlignment, 'center');
      }

      // 7. Service update persists numberLabel, iconName, ctaLabel, highlights, SEO
      const firstService = store.getState().services[0];
      if (firstService) {
        const srvPutRes = await fetch(`${baseUrl}/api/admin/services/${firstService.id}`, {
          method: 'PUT',
          headers: authHeaders,
          body: JSON.stringify({
            ...firstService,
            numberLabel: '09',
            iconName: 'ShieldCheck',
            ctaLabel: 'Talk to Engineer',
            highlights: ['Verified spec review', 'Rapid response'],
            seoTitle: 'Custom Service SEO',
            seoDescription: 'Custom service description',
          }),
        });
        assert.equal(srvPutRes.status, 200);
        const srvAfter = (await srvPutRes.json()) as { service: { numberLabel: string; iconName: string; ctaLabel: string; highlights: string[]; seoTitle: string } };
        assert.equal(srvAfter.service.numberLabel, '09');
        assert.equal(srvAfter.service.iconName, 'ShieldCheck');
        assert.equal(srvAfter.service.ctaLabel, 'Talk to Engineer');
        assert.deepEqual(srvAfter.service.highlights, ['Verified spec review', 'Rapid response']);
        assert.equal(srvAfter.service.seoTitle, 'Custom Service SEO');
      }
    } finally {
      // Restore original in-memory/file state so test never pollutes local DB
      await store.mutate((draft) => {
        draft.settings = originalSnapshot.settings;
        draft.pages = originalSnapshot.pages;
        draft.banners = originalSnapshot.banners;
        draft.services = originalSnapshot.services;
        draft.sessions = originalSnapshot.sessions;
        draft.auditLogs = originalSnapshot.auditLogs;
      });
      await new Promise<void>((resolve) => server.close(() => resolve()));
      if (prevEnvPasscode === undefined) delete process.env.ADMIN_BOOTSTRAP_PASSCODE;
      else process.env.ADMIN_BOOTSTRAP_PASSCODE = prevEnvPasscode;
      if (prevSessionSecret === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = prevSessionSecret;
    }
  });
});
