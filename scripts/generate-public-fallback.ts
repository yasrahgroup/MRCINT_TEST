import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInitialSeed } from '../server/seed.ts';
import {
  DEFAULT_FOOTER_CREDIT,
  DEFAULT_PARTNERS_COPY,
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
import type { PublicBootstrapPayload } from '../shared/types.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function enrichSettings(s: ReturnType<typeof createInitialSeed>['settings']) {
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

const state = createInitialSeed();

const products = state.products
  .filter((p) => p.status === 'PUBLISHED')
  .sort((a, b) => {
    const ca = state.categories.find((c) => c.id === a.categoryId)?.displayOrder ?? 99;
    const cb = state.categories.find((c) => c.id === b.categoryId)?.displayOrder ?? 99;
    if (ca !== cb) return ca - cb;
    return a.displayOrder - b.displayOrder;
  })
  .map((p) => ({
    ...p,
    categoryName: state.categories.find((c) => c.id === p.categoryId)?.name || '',
    categorySlug: state.categories.find((c) => c.id === p.categoryId)?.slug || '',
  }));

const categories = state.categories
  .filter((c) => c.status === 'PUBLISHED')
  .sort((a, b) => a.displayOrder - b.displayOrder)
  .map((cat) => ({
    ...cat,
    productCount: products.filter((p) => p.categoryId === cat.id).length,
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

const bootstrap: PublicBootstrapPayload = {
  settings: enrichSettings(state.settings) as PublicBootstrapPayload['settings'],
  theme: {
    ...state.theme,
    logoImageUrl: state.theme.logoImageUrl || '',
    colorMode: state.theme.colorMode || 'light',
  },
  navigation,
  banners,
  bannerConfig: state.bannerConfig,
  categories,
  services,
  pages: pagesMap as PublicBootstrapPayload['pages'],
};

const out = { bootstrap, products };
writeFileSync(
  join(root, 'src/lib/publicFallbackData.json'),
  JSON.stringify(out, null, 2) + '\n',
  'utf8'
);
console.log(`Wrote ${products.length} products, ${categories.length} categories, ${services.length} services, ${banners.length} banners, ${Object.keys(pagesMap).length} pages.`);
