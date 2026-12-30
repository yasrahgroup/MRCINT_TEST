import type {
  CorePillarItem,
  HomeMetricItem,
  LiveMetricSource,
  PartnerBrandItem,
  PartnershipItem,
  PurposeCardItem,
  QuickConnectSettings,
  SiteUiCopy,
} from './types.ts';

export const DEFAULT_LOGO_URL = '/assets/aistudio/mrc-logo.png';

export const DEFAULT_QUICK_CONNECT: QuickConnectSettings = {
  enabled: true,
  title: 'Quick Connect',
  statusText: 'Chris is Online',
  greeting: 'Need pricing or a quick technical answer? Send a note below to speak directly with our team.',
  whatsappNumber: '971547795472',
  whatsappDisplay: '+971 54 779 5472',
  email: 'info@mrcint.com',
  mobile: '+971 50 550 8798',
  mobileHref: 'tel:+971505508798',
  defaultMessage: 'Hello, I would like to connect with MRC International FZE.',
  topics: [
    {
      id: 'topic-quote',
      label: 'Request a Quote',
      text: 'Hello, I would like to request a product quotation from MRC International.',
    },
    {
      id: 'topic-tech',
      label: 'Technical Support',
      text: 'Hello, I would like technical assistance from the MRC International team.',
    },
    {
      id: 'topic-general',
      label: 'General Enquiry',
      text: 'Hello, I have a general enquiry about your products and services.',
    },
  ],
};

export const DEFAULT_FOOTER_CREDIT = 'Digital Experience by Azaroth Tech-Hive';

export const DEFAULT_PARTNERS_COPY = {
  eyebrow: 'Leading Supply Partners',
  headline: 'Trusted by 200+ world-class industrial brands and organizations of all sizes.',
  description:
    'We proudly supply products from leading names in semiconductors, personal safety equipment, and industrial motors — ensuring dependable quality across every order.',
};

export const DEFAULT_WHY_CHOOSE_COPY = {
  eyebrow: 'Why Choose Us',
  headline: 'Real People. Real Work. Real Rewards.',
  description:
    'Empowering real individuals through hard work and dedication, leading to meaningful and tangible rewards.',
};

export const DEFAULT_HOME_METRICS: HomeMetricItem[] = [
  {
    id: 'metric-experience',
    value: 20,
    suffix: '+',
    label: 'Years of Experience',
    detail: 'Two decades supplying industrial projects from Ajman Freezone, UAE.',
    accentHex: '#1A4378',
    useLiveCount: 'none',
    visible: true,
  },
  {
    id: 'metric-orgs',
    value: 200,
    suffix: '+',
    label: 'Organizations Worldwide',
    detail: 'Companies across regions trusting MRC International for sourcing.',
    accentHex: '#C89028',
    useLiveCount: 'none',
    visible: true,
  },
  {
    id: 'metric-manufacturers',
    value: 150,
    suffix: '+',
    label: 'Global Manufacturers',
    detail: 'International semiconductor and industrial component lines supported.',
    accentHex: '#C93E3C',
    useLiveCount: 'none',
    visible: true,
  },
  {
    id: 'metric-products',
    value: 21,
    suffix: '',
    label: 'Core Product Families',
    detail: 'Across {categoryCount} dedicated verticals ready for tailored quotations.',
    accentHex: '#1A4378',
    useLiveCount: 'products',
    visible: true,
  },
];

export const DEFAULT_PARTNERSHIPS: PartnershipItem[] = [
  {
    id: 'partnership-supply',
    index: '01',
    title: 'Resourceful Supply Chain',
    body: 'Connecting organizations directly with dependable sourcing across semiconductors, power electronics, HVAC fans, motors, tools, measurement devices, and high-voltage safety gear.',
    visible: true,
  },
  {
    id: 'partnership-stock',
    index: '02',
    title: 'Contract-Tailored Stock',
    body: 'Supporting recurring operational needs with customer-tailored stock availability backed by structured contractual agreements.',
    visible: true,
  },
  {
    id: 'partnership-terms',
    index: '03',
    title: 'Flexible Commercial Terms',
    body: 'Providing technical selection support alongside flexible payment terms designed for industrial buyers and long-term partners.',
    visible: true,
  },
];

export const DEFAULT_PURPOSE_CARDS: PurposeCardItem[] = [
  {
    id: 'mission',
    index: '01',
    title: 'Our Mission',
    tag: 'Supply Philosophy',
    quote:
      'Our principal objective in this business is exhibiting the values of what a resourceful & reliable supply source can do to achieve organizational objectives.',
    accentHex: '#1A4378',
    iconName: 'Layers',
    visible: true,
  },
  {
    id: 'reliable',
    index: '02',
    title: 'Reliable',
    tag: 'Accountability Standard',
    quote:
      "We don't just deliver goods & services — accountability is what we firmly stand for: trust, fairness, and integrity in our professional relationships.",
    accentHex: '#C89028',
    iconName: 'TrendingUp',
    visible: true,
  },
  {
    id: 'growth',
    index: '03',
    title: 'Caring Fostering Growth',
    tag: 'Partnership Ethos',
    quote:
      'MRC actively engages with clients to carefully understand their needs & concerns on project objectives, enlivening the belief: “We all grow together.”',
    accentHex: '#C93E3C',
    iconName: 'HeartHandshake',
    visible: true,
  },
];

export const DEFAULT_CORE_PILLARS: CorePillarItem[] = [
  {
    id: 'resource',
    number: '01',
    label: 'Resource',
    headline: 'Resourceful Industrial Sourcing',
    description:
      'Direct access to 150+ international manufacturers enables us to source fans, motors, power semiconductors, and safety equipment efficiently for demanding project timelines.',
    points: [
      'Multi-brand global sourcing network',
      'Hard-to-find component procurement',
      'Contract-tailored stock availability',
    ],
    accentHex: '#1A4378',
    iconName: 'Wrench',
    visible: true,
  },
  {
    id: 'quality',
    number: '02',
    label: 'Quality',
    headline: 'Uncompromising Component Quality',
    description:
      'Every product line we supply is selected from reputable global manufacturers to support reliable industrial operation, durability, and long-term technical performance.',
    points: [
      'Verified manufacturer specifications',
      'Consistent inspection standards',
      'Technical compatibility assurance',
    ],
    accentHex: '#C89028',
    iconName: 'Award',
    visible: true,
  },
  {
    id: 'prestigious',
    number: '03',
    label: 'Prestigious',
    headline: 'Trusted by 200+ Organizations',
    description:
      'Backed by over 20 years of industry experience from Ajman Freezone, MRC International has built lasting relationships with respected industrial partners worldwide.',
    points: [
      'Two decades of proven delivery',
      'Cross-regional B2B reputation',
      'Long-term institutional partnerships',
    ],
    accentHex: '#C93E3C',
    iconName: 'Medal',
    visible: true,
  },
  {
    id: 'transparent',
    number: '04',
    label: 'Transparent',
    headline: 'Clear & Transparent Dealings',
    description:
      'Straightforward quotations, honest lead times, and open communication at every stage ensure our clients always have complete clarity across procurement decisions.',
    points: [
      'Clear pricing & quotation breakdowns',
      'Honest delivery timelines',
      'Open technical documentation sharing',
    ],
    accentHex: '#1A4378',
    iconName: 'FileCheck2',
    visible: true,
  },
  {
    id: 'confidential',
    number: '05',
    label: 'Confidential',
    headline: 'Strict Client Confidentiality',
    description:
      'Project blueprints, procurement volumes, pricing arrangements, and commercial requirements are handled with complete discretion and professional trust.',
    points: [
      'Protected commercial inquiries',
      'Discreet project specification review',
      'Trusted long-term account handling',
    ],
    accentHex: '#C89028',
    iconName: 'Lock',
    visible: true,
  },
  {
    id: 'environmentally',
    number: '06',
    label: 'Environmentally',
    headline: 'Environmentally Responsible Focus',
    description:
      'We support high-efficiency motors, modern power electronics, and long-life industrial components that help organizations reduce energy waste and operate responsibly.',
    points: [
      'Energy-efficient blower & motor lines',
      'Upgrade paths for legacy installations',
      'Responsible industrial sourcing focus',
    ],
    accentHex: '#C93E3C',
    iconName: 'Leaf',
    visible: true,
  },
];

export const DEFAULT_PARTNER_BRANDS: PartnerBrandItem[] = [
  {
    id: 'ebmpapst',
    name: 'ebmpapst',
    categoryLabel: 'Fans & Motors',
    accentHex: '#1A4378',
    wordmarkKey: 'ebmpapst',
    visible: true,
  },
  {
    id: 'epcos-tdk',
    name: 'EPCOS / TDK',
    categoryLabel: 'Semiconductors & Capacitors',
    accentHex: '#1A4378',
    wordmarkKey: 'epcos-tdk',
    visible: true,
  },
  {
    id: 'honeywell-salisbury',
    name: 'Honeywell Salisbury',
    categoryLabel: 'Personal Safety Equipment',
    accentHex: '#C93E3C',
    wordmarkKey: 'honeywell-salisbury',
    visible: true,
  },
  {
    id: 'psc-thermal',
    name: 'PSC Thermal Solutions',
    categoryLabel: 'Thermal & Motor Systems',
    accentHex: '#1A4378',
    wordmarkKey: 'psc-thermal',
    visible: true,
  },
  {
    id: 'semikron',
    name: 'SEMIKRON',
    categoryLabel: 'Power Semiconductors',
    accentHex: '#C93E3C',
    wordmarkKey: 'semikron',
    visible: true,
  },
  {
    id: 'infineon',
    name: 'infineon',
    categoryLabel: 'Semiconductors & IGBTs',
    accentHex: '#C93E3C',
    wordmarkKey: 'infineon',
    visible: true,
  },
  {
    id: 'teltonika',
    name: 'TELTONIKA',
    categoryLabel: 'Industrial Electronics',
    accentHex: '#1A4378',
    wordmarkKey: 'teltonika',
    visible: true,
  },
];

export const DEFAULT_SITE_UI_COPY: SiteUiCopy = {
  home: {
    whoWeAreImageAlt: 'MRC International FZE engineering workspace',
    exploreCategoryLabel: 'Explore Category',
    keyAreasLabel: 'Key Areas Covered',
    fullDetailsLabel: 'Full Details',
    corePillarPrefix: 'Core Pillar',
  },
  footer: {
    backToTop: 'Back to top',
    headOffice: 'Head Office',
    getDirections: 'Get Directions',
    emailDesk: 'Email Desk',
    sendEmail: 'Send Email',
    directMobile: 'Direct Mobile',
    callMobile: 'Call Mobile',
    officeLandline: 'Office Landline',
    callOffice: 'Call Office',
  },
  quickConnectUi: {
    messagePlaceholder: 'Write your message...',
    whatsappButton: 'Send on WhatsApp',
    emailButton: 'Email Us',
    callMobileFallback: 'Call Mobile',
  },
  services: {
    breadcrumbLabel: 'Our Services',
    backToAllLabel: 'Back to all services',
    otherServicesHeading: 'Explore Other Services',
    viewFullPageLabel: 'View full page',
    defaultHeroLabel: 'Our Services',
    defaultHeroTitle: 'Engineering Support Across Every Stage.',
    defaultHeroBody:
      'Practical technical support covering consultation, installation, maintenance, equipment upgrades, and operational optimization.',
  },
  catalogue: {
    title: 'Industrial & Technical Catalogue',
    subtitle: 'Select equipment to inspect details or add directly to your B2B quotation request.',
    breadcrumbLabel: 'All Products',
    searchPlaceholder: 'Search products...',
    filterHeading: 'Filter Catalogue',
    filterButtonLabel: 'Filter',
    clearAllLabel: 'Clear all',
    categoryHeading: 'Category',
    allProductsLabel: 'All Products',
    sortFeatured: 'Sort: Featured',
    sortNameAsc: 'Sort: Name A–Z',
    sortNameDesc: 'Sort: Name Z–A',
    addToQuoteLabel: 'Add to Quote',
    addedLabel: 'Added',
    detailsLabel: 'Details',
    emptyHeading: "Can't find the product you need?",
    emptyFallbackBody: 'No products match the current filters.',
    enquireItemLabel: 'Enquire About This Item',
    clearFiltersLabel: 'Clear Filters',
  },
  productDetail: {
    manufacturerLabel: 'Manufacturer',
    modelNumberLabel: 'Model Number',
    skuLabel: 'SKU',
    selectVariantLabel: 'Select Model / Variant',
    quantityLabel: 'Quantity',
    addToQuoteLabel: 'Add to Quote',
    addedToQuoteLabel: 'Added to Quote',
    enquireProductLabel: 'Enquire About This Product',
    downloadDatasheetLabel: 'Download Datasheet',
    openQuoteListLabel: 'Open quote list',
    quotationNotice:
      'Products are supplied on a quotation basis. Exact models, availability, and technical documentation are confirmed by our team.',
    overviewHeading: 'Product Overview',
    specificationsHeading: 'Technical Specifications',
    applicationsHeading: 'Typical Applications',
    documentsHeading: 'Technical Documents',
    relatedHeading: 'Related Products',
    viewCategoryLabel: 'View category',
  },
  forms: {
    defaultCountry: 'United Arab Emirates',
    officeAddressLabel: 'Office Address',
    openDirectionsLabel: 'Open Directions',
    emailLabel: 'Email',
    mobileLabel: 'Mobile',
    landlineLabel: 'Landline',
    enquiryFormHeading: 'Send an Enquiry',
    enquiryTypeLabel: 'Enquiry Type',
    typeGeneralLabel: 'General Enquiry',
    typeProductLabel: 'Product Enquiry',
    typeServiceLabel: 'Service Enquiry',
    typeQuotationLabel: 'Request for Quotation',
    enquiryMessagePlaceholder: 'Share your requirements, operating conditions, or questions...',
    enquiryAttachmentLabel: 'Attach Documents or Specs (optional)',
    enquirySubmitLabel: 'Submit Enquiry',
    rfqBreadcrumbLabel: 'Request a Quote',
    rfqHeading: 'Request for Quotation',
    rfqSubtitle:
      'Complete your contact details below. Submitting a quotation request does not create any payment obligation.',
    rfqContactHeading: 'Contact Information',
    rfqNotesPlaceholder:
      'Share preferred models, delivery destination, target timelines, or application notes...',
    rfqAttachmentLabel: 'Attach BOQ, Specs, or Drawings (optional)',
    rfqPrivacyPrefix: 'I acknowledge the',
    rfqPrivacyLinkLabel: 'Privacy Policy',
    rfqPrivacySuffix: 'and understand this request is for a non-binding commercial quotation.',
    rfqSubmitLabel: 'Submit Quotation Request',
    rfqSelectedHeading: 'Selected Products',
    rfqAddMoreLabel: 'Add more',
    rfqEmptyText: 'Your quote list is currently empty.',
    rfqBrowseProductsLabel: 'Browse Products',
  },
  quoteList: {
    breadcrumbLabel: 'My Quote List',
    heading: 'My Quote List',
    subtitle: 'Review your selected products and adjust quantities before submitting your quotation request.',
    emptyHeading: 'No products selected yet',
    emptyBody:
      'Browse our industrial catalogue to add fans and motors, semiconductors, or personal safety equipment.',
    exploreProductsLabel: 'Explore Products',
    continueBrowsingLabel: 'Continue Browsing',
    requestQuoteLabel: 'Request a Quote',
  },
  quoteDrawer: {
    heading: 'Quote List',
    emptyHeading: 'Your quote list is empty.',
    emptyBody: 'Browse industrial products and add the items you wish to include in a quotation request.',
    exploreProductsLabel: 'Explore Products',
    noObligationNotice: 'No payment obligation is created when submitting a quotation request.',
    proceedLabel: 'Proceed to Request Quote',
    reviewFullListLabel: 'Review full list',
    clearListLabel: 'Clear list',
  },
  confirmation: {
    rfqBadge: 'Quotation Request Recorded',
    enquiryBadge: 'Enquiry Recorded',
    thankYouHeading: 'Thank you for reaching out.',
    duplicateHeading: 'Your request is already on file.',
    rfqBody:
      'Your multi-product quotation request has been recorded with the reference below. Submitting a quotation request does not create a payment obligation.',
    enquiryBody:
      'Your enquiry has been recorded and assigned for review by our team in Ajman, United Arab Emirates.',
    duplicateNotice:
      'We detected a duplicate submission and kept your original request without creating a second copy.',
    referenceLabel: 'Reference Number',
    urgentAssistLabel: 'Need urgent assistance? Contact us directly:',
    browseProductsLabel: 'Browse Products',
    returnHomeLabel: 'Return Home',
  },
  notFound: {
    code: '404',
    heading: 'Page Not Found',
    body: 'The page you are looking for may have been moved or is no longer available.',
    returnHomeLabel: 'Return Home',
    exploreProductsLabel: 'Explore Products',
  },
};

export const AVAILABLE_ICON_NAMES = [
  'Layers',
  'TrendingUp',
  'HeartHandshake',
  'Wrench',
  'Award',
  'Medal',
  'FileCheck2',
  'Lock',
  'Leaf',
  'ShieldCheck',
  'Compass',
  'RefreshCw',
  'GraduationCap',
  'Star',
  'CheckCircle2',
  'Globe',
  'Zap',
  'Users',
  'Clock',
] as const;

export const PARTNER_WORDMARK_KEYS = [
  'ebmpapst',
  'epcos-tdk',
  'honeywell-salisbury',
  'psc-thermal',
  'semikron',
  'infineon',
  'teltonika',
] as const;

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function cleanHex(value: unknown, fallback: string): string {
  if (typeof value === 'string' && HEX_COLOR_RE.test(value.trim())) {
    return value.trim().toUpperCase();
  }
  return fallback;
}

function cleanStr(value: unknown, fallback: string): string {
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim();
  }
  return fallback;
}

function cleanOptionalUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/')) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return undefined;
}

export function resolveQuickConnect(input?: Partial<QuickConnectSettings> | null): QuickConnectSettings {
  if (!input || typeof input !== 'object') {
    return DEFAULT_QUICK_CONNECT;
  }
  const topics = Array.isArray(input.topics)
    ? input.topics.filter(
        (t) =>
          t &&
          typeof t.label === 'string' &&
          t.label.trim().length > 0 &&
          typeof t.text === 'string' &&
          t.text.trim().length > 0
      )
    : DEFAULT_QUICK_CONNECT.topics;

  return {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : DEFAULT_QUICK_CONNECT.enabled,
    title: typeof input.title === 'string' && input.title.trim() ? input.title.trim() : DEFAULT_QUICK_CONNECT.title,
    statusText:
      typeof input.statusText === 'string' && input.statusText.trim()
        ? input.statusText.trim()
        : DEFAULT_QUICK_CONNECT.statusText,
    greeting:
      typeof input.greeting === 'string' && input.greeting.trim()
        ? input.greeting.trim()
        : DEFAULT_QUICK_CONNECT.greeting,
    whatsappNumber:
      typeof input.whatsappNumber === 'string'
        ? input.whatsappNumber.replace(/[^\d]/g, '')
        : DEFAULT_QUICK_CONNECT.whatsappNumber,
    whatsappDisplay:
      typeof input.whatsappDisplay === 'string'
        ? input.whatsappDisplay.trim()
        : DEFAULT_QUICK_CONNECT.whatsappDisplay,
    email: typeof input.email === 'string' ? input.email.trim() : DEFAULT_QUICK_CONNECT.email,
    mobile: typeof input.mobile === 'string' ? input.mobile.trim() : DEFAULT_QUICK_CONNECT.mobile,
    mobileHref:
      typeof input.mobileHref === 'string' && input.mobileHref.trim()
        ? input.mobileHref.trim()
        : DEFAULT_QUICK_CONNECT.mobileHref,
    defaultMessage:
      typeof input.defaultMessage === 'string' && input.defaultMessage.trim()
        ? input.defaultMessage.trim()
        : DEFAULT_QUICK_CONNECT.defaultMessage,
    topics: topics.length > 0 ? topics : [],
  };
}

export function resolveHomeMetrics(input?: HomeMetricItem[] | null): HomeMetricItem[] {
  if (!Array.isArray(input) || input.length === 0) {
    return DEFAULT_HOME_METRICS;
  }
  const allowedSources = new Set<LiveMetricSource>(['none', 'products', 'categories', 'services']);
  const valid = input
    .filter((m) => m && typeof m.label === 'string' && m.label.trim().length > 0)
    .map((m, i) => ({
      id: typeof m.id === 'string' && m.id.trim() ? m.id.trim() : `metric-${i + 1}`,
      value: typeof m.value === 'number' && Number.isFinite(m.value) && m.value >= 0 ? Math.round(m.value) : 0,
      suffix: typeof m.suffix === 'string' ? m.suffix : '',
      label: m.label.trim(),
      detail: typeof m.detail === 'string' ? m.detail.trim() : '',
      accentHex: cleanHex(m.accentHex, '#1A4378'),
      useLiveCount: m.useLiveCount && allowedSources.has(m.useLiveCount) ? m.useLiveCount : 'none',
      visible: typeof m.visible === 'boolean' ? m.visible : true,
    }));
  return valid.length > 0 ? valid : DEFAULT_HOME_METRICS;
}

export function resolvePartnerships(input?: PartnershipItem[] | null): PartnershipItem[] {
  if (!Array.isArray(input) || input.length === 0) {
    return DEFAULT_PARTNERSHIPS;
  }
  const valid = input
    .filter((p) => p && typeof p.title === 'string' && p.title.trim().length > 0)
    .map((p, i) => ({
      id: typeof p.id === 'string' && p.id.trim() ? p.id.trim() : `partnership-${i + 1}`,
      index:
        typeof p.index === 'string' && p.index.trim()
          ? p.index.trim()
          : String(i + 1).padStart(2, '0'),
      title: p.title.trim(),
      body: typeof p.body === 'string' ? p.body.trim() : '',
      visible: typeof p.visible === 'boolean' ? p.visible : true,
    }));
  return valid.length > 0 ? valid : DEFAULT_PARTNERSHIPS;
}

export function resolvePurposeCards(input?: PurposeCardItem[] | null): PurposeCardItem[] {
  if (!Array.isArray(input) || input.length === 0) {
    return DEFAULT_PURPOSE_CARDS;
  }
  const valid = input
    .filter((c) => c && typeof c.title === 'string' && c.title.trim().length > 0)
    .map((c, i) => ({
      id: typeof c.id === 'string' && c.id.trim() ? c.id.trim() : `purpose-${i + 1}`,
      index:
        typeof c.index === 'string' && c.index.trim()
          ? c.index.trim()
          : String(i + 1).padStart(2, '0'),
      title: c.title.trim(),
      tag: typeof c.tag === 'string' ? c.tag.trim() : '',
      quote: typeof c.quote === 'string' ? c.quote.trim() : '',
      accentHex: cleanHex(c.accentHex, '#1A4378'),
      iconName: typeof c.iconName === 'string' && c.iconName.trim() ? c.iconName.trim() : 'Layers',
      visible: typeof c.visible === 'boolean' ? c.visible : true,
    }));
  return valid.length > 0 ? valid : DEFAULT_PURPOSE_CARDS;
}

export function resolveCorePillars(input?: CorePillarItem[] | null): CorePillarItem[] {
  if (!Array.isArray(input) || input.length === 0) {
    return DEFAULT_CORE_PILLARS;
  }
  const valid = input
    .filter((p) => p && typeof p.label === 'string' && p.label.trim().length > 0)
    .map((p, i) => ({
      id: typeof p.id === 'string' && p.id.trim() ? p.id.trim() : `pillar-${i + 1}`,
      number:
        typeof p.number === 'string' && p.number.trim()
          ? p.number.trim()
          : String(i + 1).padStart(2, '0'),
      label: p.label.trim(),
      headline: typeof p.headline === 'string' && p.headline.trim() ? p.headline.trim() : p.label.trim(),
      description: typeof p.description === 'string' ? p.description.trim() : '',
      points: Array.isArray(p.points)
        ? p.points.filter((pt): pt is string => typeof pt === 'string' && pt.trim().length > 0).map((pt) => pt.trim())
        : [],
      accentHex: cleanHex(p.accentHex, '#1A4378'),
      iconName: typeof p.iconName === 'string' && p.iconName.trim() ? p.iconName.trim() : 'Wrench',
      visible: typeof p.visible === 'boolean' ? p.visible : true,
    }));
  return valid.length > 0 ? valid : DEFAULT_CORE_PILLARS;
}

export function resolvePartnerBrands(input?: PartnerBrandItem[] | null): PartnerBrandItem[] {
  if (!Array.isArray(input) || input.length === 0) {
    return DEFAULT_PARTNER_BRANDS;
  }
  const valid = input
    .filter((b) => b && typeof b.name === 'string' && b.name.trim().length > 0)
    .map((b, i) => ({
      id: typeof b.id === 'string' && b.id.trim() ? b.id.trim() : `brand-${i + 1}`,
      name: b.name.trim(),
      categoryLabel: typeof b.categoryLabel === 'string' ? b.categoryLabel.trim() : '',
      accentHex: cleanHex(b.accentHex, '#1A4378'),
      wordmarkKey: typeof b.wordmarkKey === 'string' && b.wordmarkKey.trim() ? b.wordmarkKey.trim() : undefined,
      logoImageUrl: cleanOptionalUrl(b.logoImageUrl),
      websiteUrl: cleanOptionalUrl(b.websiteUrl),
      visible: typeof b.visible === 'boolean' ? b.visible : true,
    }));
  return valid.length > 0 ? valid : DEFAULT_PARTNER_BRANDS;
}

function mergeGroup<T extends Record<string, string>>(defaults: T, input?: Partial<T> | null): T {
  const result = { ...defaults };
  if (!input || typeof input !== 'object') return result;
  for (const key of Object.keys(defaults) as Array<keyof T>) {
    result[key] = cleanStr(input[key], defaults[key]) as T[keyof T];
  }
  return result;
}

export function resolveSiteUiCopy(input?: Partial<Record<keyof SiteUiCopy, Partial<Record<string, string>>>> | null): SiteUiCopy {
  const src = input && typeof input === 'object' ? input : {};
  return {
    home: mergeGroup(DEFAULT_SITE_UI_COPY.home, src.home),
    footer: mergeGroup(DEFAULT_SITE_UI_COPY.footer, src.footer),
    quickConnectUi: mergeGroup(DEFAULT_SITE_UI_COPY.quickConnectUi, src.quickConnectUi),
    services: mergeGroup(DEFAULT_SITE_UI_COPY.services, src.services),
    catalogue: mergeGroup(DEFAULT_SITE_UI_COPY.catalogue, src.catalogue),
    productDetail: mergeGroup(DEFAULT_SITE_UI_COPY.productDetail, src.productDetail),
    forms: mergeGroup(DEFAULT_SITE_UI_COPY.forms, src.forms),
    quoteList: mergeGroup(DEFAULT_SITE_UI_COPY.quoteList, src.quoteList),
    quoteDrawer: mergeGroup(DEFAULT_SITE_UI_COPY.quoteDrawer, src.quoteDrawer),
    confirmation: mergeGroup(DEFAULT_SITE_UI_COPY.confirmation, src.confirmation),
    notFound: mergeGroup(DEFAULT_SITE_UI_COPY.notFound, src.notFound),
  };
}
