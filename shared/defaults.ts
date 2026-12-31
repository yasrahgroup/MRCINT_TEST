import type {
  BannerConfig,
  CorePillarItem,
  HomeMetricItem,
  HomeModuleItem,
  LiveMetricSource,
  PartnerBrandItem,
  PartnershipItem,
  ProductCategory,
  PurposeCardItem,
  QuickConnectSettings,
  ReferencePrefixes,
  SeoSettings,
  SiteUiCopy,
  ThemeSettings,
  WebsiteSettings,
} from './types.ts';

export const DEFAULT_LOGO_URL = '/assets/brand/mrc-logo.png';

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
    metricsAriaLabel: 'Company Overview Metrics',
    selectServiceAriaLabel: 'Select a Service',
    heroCarouselAriaLabel: 'Featured Industrial Categories',
    carouselNavAriaLabel: 'Banner slide navigation',
    carouselTabsAriaLabel: 'Slides',
    goToSlideLabel: 'Go to slide {index}: {title}',
    whyChooseUsAriaLabel: 'Why Choose {company}',
    coreStrengthsAriaLabel: 'Core Strengths',
    viewPillarLabel: 'View {label}',
    partnerBrandsAriaLabel: 'Global Industrial Partner Brands',
    viewAllProductsLabel: 'View All Products',
    viewAllServicesLabel: 'View All Services',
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
    messageLabel: 'Your message',
    openLabel: 'Open {title}',
    closeLabel: 'Close {title}',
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
    tablistAriaLabel: 'Services',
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
    clearSearchAriaLabel: 'Clear search',
    closeFiltersAriaLabel: 'Close filters',
    loadErrorLabel: 'Unable to load products.',
    noProductsSearchTemplate: 'No catalogue items matched "{query}". Send your requirement directly to our team.',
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
    itemAddedNotice: 'Item added.',
    galleryImageAlt: '{name} view {index}',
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
    enquirySubmittingLabel: 'Submitting...',
    rfqBreadcrumbLabel: 'Request a Quote',
    rfqHeading: 'Request for Quotation',
    rfqPageTitle: 'Request a Quotation | MRC International',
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
    rfqSubmittingLabel: 'Submitting Request...',
    rfqSelectedHeading: 'Selected Products',
    rfqAddMoreLabel: 'Add more',
    rfqEmptyText: 'Your quote list is currently empty.',
    rfqBrowseProductsLabel: 'Browse Products',
    labelFullName: 'Full Name',
    labelCompany: 'Company Name',
    labelEmail: 'Email Address',
    labelPhone: 'Phone Number',
    labelCountry: 'Country',
    labelAdditionalRequirements: 'Additional Requirements',
    labelCountryPlaceholder: 'United Arab Emirates',
    labelEmailPlaceholder: 'name@company.com',
    labelPhonePlaceholder: '+971 ...',
    labelProductCategory: 'Product Category',
    labelAllCategories: 'All Categories',
    labelProduct: 'Product',
    labelSelectProduct: 'Select a product (optional)',
    labelSelectedService: 'Selected Service',
    labelSelectService: 'Select a service',
    labelMessage: 'Message',
    labelQuantity: 'Quantity',
    labelModelSku: 'Model / SKU',
    labelRemove: 'Remove',
    labelTotalUnits: 'Total units:',
    labelRequestQuote: 'Request a Quote',
    labelContinueBrowsing: 'Continue Browsing',
    labelClearQuoteList: 'Clear quote list',
    labelConfirmClear: 'Confirm clear list',
    labelCancel: 'Cancel',
    labelValue: 'Value',
    labelUnit: 'Unit',
    labelParameter: 'Parameter',
    labelExploreCategory: 'Explore Category',
    labelFullDetails: 'Full Details',
    labelStandardFamily: 'Standard family',
    labelFullNamePlaceholder: 'Your full name',
    labelCompanyPlaceholder: 'Company or organization',
    rfqCompanyPlaceholder: 'Organization or business name',
    errorFullName: 'Please enter your full name (at least 2 characters).',
    errorEmail: 'Please enter a valid email address.',
    errorPhone: 'Please enter a valid phone number.',
    errorService: 'Please select a service.',
    errorMessageGeneral: 'Please enter a brief message describing your requirements (at least 5 characters).',
    errorMessageProduct: 'Please select a product or briefly describe the item you need.',
    errorPrivacy: 'Please acknowledge the privacy notice to submit your request.',
    errorItems: 'Please add at least one product before submitting your quotation request.',
    errorReviewFields: 'Please review the highlighted fields.',
    errorSubmitEnquiry: 'Unable to submit enquiry. Your details have been preserved.',
    errorSubmitRfq: 'Your quotation could not be submitted. Your selected products have been preserved.',
    errorProductNotFound: 'Product not found.',
    enquirySearchPrefix: 'I am enquiring about: ',
    letsTalkHeroTitle: "Let's Talk.",
    letsTalkHeroBody: 'Tell us what you need, and our team will help you explore the available options.',
    ariaDecreaseQuantity: 'Decrease quantity',
    ariaIncreaseQuantity: 'Increase quantity',
    ariaRemoveItem: 'Remove',
    ariaRemoveItemFor: 'Remove {name}',
    ariaQuantityFor: 'Quantity for {name}',
    ariaDecreaseQuantityFor: 'Decrease quantity for {name}',
    ariaIncreaseQuantityFor: 'Increase quantity for {name}',
    ariaOpenImageViewer: 'Open full-screen image viewer',
    ariaViewImage: 'View image {index}',
    ariaCloseImageViewer: 'Close image viewer',
    breadcrumbHome: 'Home',
    breadcrumbQuoteList: 'Quote List',
    breadcrumbProducts: 'Products',
    breadcrumbLetsTalk: "Let's Talk",
    breadcrumbServices: 'Our Services',
    labelNoProducts: 'No products match the current filters.',
    labelNoProductsSearch: 'No catalogue items matched "{query}". Send your requirement directly to our team.',
    labelProductNotFound: 'Product Not Found',
    labelProductNotFoundBody: 'The requested product could not be located in our catalogue.',
    labelBrowseAllProducts: 'Browse All Products',
    labelLoadProductsError: 'Unable to load products.',
    labelSortProducts: 'Sort products',
    rfqFlowMessage: 'You currently have {count} product{plural} in your quote list. Multi-product quotation requests are submitted via our dedicated RFQ workflow.',
    rfqFlowContinue: 'Continue to Request Quote',
    rfqFlowBrowse: 'Browse Products First',
    acknowledgementEmailSent: 'A copy of your {type} has been emailed to you.',
    acknowledgementEmailFailed: 'We could not send your confirmation copy right now. Please save the reference number above for your records.',
    ackTypeQuotation: 'quotation request',
    ackTypeEnquiry: 'enquiry',
    statusInternalNotified: 'Our commercial team at {email} has been notified.',
    statusInternalFailed: 'Your request is saved with the reference number above, but our automated email notification could not be delivered right now.',
    statusInternalQueued: 'Your request is saved and queued for our commercial team at {email}. Email confirmation is temporarily pending.',
    statusUrgentAssist: 'Need urgent assistance? Contact us directly:',
    confirmationRfqTitle: 'Quotation Request Received',
    confirmationEnquiryTitle: 'Enquiry Received',
    serviceFallbackCta: 'Enquire Now',
    attachmentLabel: 'Attachments (optional)',
    attachmentHelper: 'PDF, Word, Excel, CSV, TXT, or images (JPG, PNG, WebP) · Up to 5 files, 3 MB total.',
    attachmentErrorMaxFiles: 'Maximum {max} files allowed.',
    attachmentErrorType: '"{name}" is not a supported file type.',
    attachmentErrorEmpty: '"{name}" is empty.',
    attachmentErrorSize: '"{name}" exceeds the {max} MB limit.',
    attachmentErrorTotal: 'Combined attachments cannot exceed {max} MB.',
    attachmentErrorRead: 'Could not read "{name}".',
    attachmentDragDrop: 'Drag & drop files here, or',
    attachmentBrowse: 'browse',
    attachmentAddFiles: 'Add Files',
    attachmentAttached: 'attached',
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
    labelProduct: 'Product',
    labelModelSku: 'Model / SKU',
    labelQuantity: 'Quantity',
    labelRemove: 'Remove',
    labelConfirmClear: 'Confirm clear list',
    labelCancel: 'Cancel',
    labelClearQuoteList: 'Clear quote list',
    labelTotalUnits: 'Total units:',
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
    labelConfirmClear: 'Confirm clear',
    labelCancel: 'Cancel',
    ariaLabel: 'Quotation list drawer',
    closeLabel: 'Close quote list',
    summaryTemplate: '{items} {itemNoun} · {units} {unitNoun}',
    itemNoun: 'product',
    itemNounPlural: 'products',
    unitNoun: 'total unit',
    unitNounPlural: 'total units',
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
    followUpSubjectTemplate: 'Follow-up: {ref}',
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
  common: {
    loadErrorMessage: 'Unable to load website content.',
    addedToQuoteMessage: 'Added {productName} to your quote list.',
    legalPrivacyTitle: 'Privacy Policy',
    legalTermsTitle: 'Terms and Conditions',
    legalGenericTitle: 'Page',
    lastUpdatedPrefix: 'Last updated:',
    brandHomeLabel: '{brand} Home',
    breadcrumbAriaLabel: 'Breadcrumb',
    navOpenMenuLabel: 'Open menu',
    navCloseMenuLabel: 'Close menu',
    navPrimaryAriaLabel: 'Primary Navigation',
    navMobileAriaLabel: 'Mobile Navigation',
    navMobileLinksAriaLabel: 'Mobile Links',
    footerCompanyNavAriaLabel: 'Footer company navigation',
    footerLegalNavAriaLabel: 'Footer legal navigation',
    ariaDecreaseQuantity: 'Decrease quantity',
    ariaIncreaseQuantity: 'Increase quantity',
    ariaRemoveItemTemplate: 'Remove {name}',
    ariaQuantityForTemplate: 'Quantity for {name}',
    maintenanceTitle: 'Under Maintenance',
    maintenanceBody:
      'Our website is temporarily unavailable while we perform scheduled maintenance. Please check back soon or contact us directly for assistance.',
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

function mergeGroup<T extends Record<string, string>>(defaults: T, input?: Partial<T> | Record<string, unknown> | null): T {
  const result = { ...defaults };
  if (!input || typeof input !== 'object') return result;
  for (const key of Object.keys(defaults) as Array<keyof T>) {
    const candidate = (input as Record<string, unknown>)[key as string];
    result[key] = cleanStr(candidate, defaults[key]) as T[keyof T];
  }
  return result;
}

export function resolveSiteUiCopy(input?: Partial<Record<keyof SiteUiCopy, Partial<Record<string, string>>>> | null): SiteUiCopy {
  const src = input && typeof input === 'object' ? input : {};
  return {
    home: mergeGroup<SiteUiCopy['home']>(DEFAULT_SITE_UI_COPY.home, src.home),
    footer: mergeGroup<SiteUiCopy['footer']>(DEFAULT_SITE_UI_COPY.footer, src.footer),
    quickConnectUi: mergeGroup<SiteUiCopy['quickConnectUi']>(DEFAULT_SITE_UI_COPY.quickConnectUi, src.quickConnectUi),
    services: mergeGroup<SiteUiCopy['services']>(DEFAULT_SITE_UI_COPY.services, src.services),
    catalogue: mergeGroup<SiteUiCopy['catalogue']>(DEFAULT_SITE_UI_COPY.catalogue, src.catalogue),
    productDetail: mergeGroup<SiteUiCopy['productDetail']>(DEFAULT_SITE_UI_COPY.productDetail, src.productDetail),
    forms: mergeGroup<SiteUiCopy['forms']>(DEFAULT_SITE_UI_COPY.forms, src.forms),
    quoteList: mergeGroup<SiteUiCopy['quoteList']>(DEFAULT_SITE_UI_COPY.quoteList, src.quoteList),
    quoteDrawer: mergeGroup<SiteUiCopy['quoteDrawer']>(DEFAULT_SITE_UI_COPY.quoteDrawer, src.quoteDrawer),
    confirmation: mergeGroup<SiteUiCopy['confirmation']>(DEFAULT_SITE_UI_COPY.confirmation, src.confirmation),
    notFound: mergeGroup<SiteUiCopy['notFound']>(DEFAULT_SITE_UI_COPY.notFound, src.notFound),
    common: mergeGroup<SiteUiCopy['common']>(DEFAULT_SITE_UI_COPY.common, src.common),
  };
}

export function fillCopy(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : match
  );
}

export const DEFAULT_THEME_SETTINGS: ThemeSettings = {
  ivoryBg: '#FAFBFC',
  ivoryWarmBg: '#FFFFFF',
  sandBg: '#F2F5F8',
  champagneGold: '#C89028',
  primaryRed: '#1A4378',
  primaryRedHover: '#143560',
  primaryRedPressed: '#102B4F',
  accentRed: '#C93E3C',
  accentRedHover: '#B2312F',
  accentRedPressed: '#992624',
  accentRedTint: '#FBF1F0',
  inkColor: '#182230',
  textSecondaryColor: '#4B5868',
  textMutedColor: '#657283',
  borderColor: '#DCE3EC',
  buttonRadiusPx: 4,
  headingFont: 'Playfair Display',
  bodyFont: 'Manrope',
  headerStyle: 'solid_ivory',
  footerBg: '#F2F5F8',
  animationsEnabled: true,
  logoText: 'MRC International FZE',
  logoImageUrl: DEFAULT_LOGO_URL,
  colorMode: 'light',
  updatedAt: '',
};

export const DEFAULT_SEO_SETTINGS: SeoSettings = {
  siteName: 'MRC International',
  defaultOgTitle: 'MRC International — Industrial Engineering & Safety Equipment',
  defaultOgDescription:
    'MRC International, based in Ajman, United Arab Emirates, supplies industrial fans and motors, semiconductor components, and personal safety equipment.',
  defaultOgImage: DEFAULT_LOGO_URL,
  faviconUrl: DEFAULT_LOGO_URL,
  twitterCard: 'summary_large_image',
  twitterHandle: '',
  searchIndexingEnabled: false,
  allowSitemap: false,
  updatedAt: '',
};

export const DEFAULT_HOME_MODULES: HomeModuleItem[] = [
  { id: 'module-hero', type: 'hero', visible: true, displayOrder: 1 },
  { id: 'module-metrics', type: 'metrics', visible: true, displayOrder: 2 },
  { id: 'module-who-we-are', type: 'who_we_are', visible: true, displayOrder: 3 },
  { id: 'module-categories', type: 'categories', visible: true, displayOrder: 4 },
  { id: 'module-services', type: 'services', visible: true, displayOrder: 5 },
  { id: 'module-why-choose-us', type: 'why_choose_us', visible: true, displayOrder: 6 },
  { id: 'module-partners', type: 'partners', visible: true, displayOrder: 7 },
  { id: 'module-contact-cta', type: 'contact_cta', visible: true, displayOrder: 8 },
  { id: 'module-custom-sections', type: 'custom_sections', visible: true, displayOrder: 9 },
];

export const DEFAULT_REFERENCE_PREFIXES: ReferencePrefixes = {
  rfq: 'MRC-RFQ',
  enquiry: 'MRC-ENQ',
};

export const DEFAULT_BANNER_CONFIG: BannerConfig = {
  autoplay: true,
  intervalMs: 7000,
  pauseOnHover: true,
};

export const DEFAULT_WEBSITE_SETTINGS: WebsiteSettings = {
  companyName: 'MRC International',
  companyIntro:
    'Supplying industrial fans and motors, semiconductor components, and personal safety equipment from Ajman, United Arab Emirates.',
  address: 'Suite 208, Ajman Freezone, Ajman – UAE',
  directionsUrl: 'https://www.google.com/maps/search/?api=1&query=Suite+208+Ajman+Freezone+Ajman+UAE',
  email: 'info@mrcint.com',
  mobile: '+971 50 550 8798',
  mobileHref: 'tel:+971505508798',
  landline: '+971 (04) 254 6217',
  landlineHref: 'tel:+97142546217',
  copyrightText: 'All rights reserved © {year} MRC International FZE',
  footerCreditText: DEFAULT_FOOTER_CREDIT,
  partnersEyebrow: DEFAULT_PARTNERS_COPY.eyebrow,
  partnersHeadline: DEFAULT_PARTNERS_COPY.headline,
  partnersDescription: DEFAULT_PARTNERS_COPY.description,
  partnersEnabled: true,
  partnerBrands: DEFAULT_PARTNER_BRANDS,
  whyChooseUsEyebrow: DEFAULT_WHY_CHOOSE_COPY.eyebrow,
  whyChooseUsHeadline: DEFAULT_WHY_CHOOSE_COPY.headline,
  whyChooseUsDescription: DEFAULT_WHY_CHOOSE_COPY.description,
  whyChooseUsEnabled: true,
  purposeCards: DEFAULT_PURPOSE_CARDS,
  corePillars: DEFAULT_CORE_PILLARS,
  homeMetrics: DEFAULT_HOME_METRICS,
  partnerships: DEFAULT_PARTNERSHIPS,
  uiCopy: DEFAULT_SITE_UI_COPY,
  quickConnect: DEFAULT_QUICK_CONNECT,
  maintenanceMode: false,
  defaultSeoTitle: 'MRC International — Industrial Engineering & Safety Equipment',
  defaultSeoDescription:
    'MRC International, based in Ajman, United Arab Emirates, supplies industrial fans and motors, semiconductor components, and personal safety equipment.',
  canonicalBaseUrl: '',
  seo: DEFAULT_SEO_SETTINGS,
  homeModules: DEFAULT_HOME_MODULES,
  referencePrefixes: DEFAULT_REFERENCE_PREFIXES,
  updatedAt: '',
};

function cleanHexOpt(value: unknown): string | undefined {
  if (typeof value === 'string' && HEX_COLOR_RE.test(value.trim())) {
    return value.trim().toUpperCase();
  }
  return undefined;
}

function cleanBool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function cleanNumber(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

const HOME_MODULE_TYPES = new Set([
  'hero',
  'metrics',
  'who_we_are',
  'categories',
  'services',
  'why_choose_us',
  'partners',
  'contact_cta',
  'custom_sections',
]);

export function resolveSeoSettings(input?: Partial<SeoSettings> | null): SeoSettings {
  const d = DEFAULT_SEO_SETTINGS;
  if (!input || typeof input !== 'object') return { ...d };
  return {
    siteName: cleanStr(input.siteName, d.siteName),
    defaultOgTitle: cleanStr(input.defaultOgTitle, d.defaultOgTitle),
    defaultOgDescription: cleanStr(input.defaultOgDescription, d.defaultOgDescription),
    defaultOgImage: cleanOptionalUrl(input.defaultOgImage) || d.defaultOgImage,
    faviconUrl: cleanOptionalUrl(input.faviconUrl) || d.faviconUrl,
    twitterCard: input.twitterCard === 'summary' ? 'summary' : 'summary_large_image',
    twitterHandle: cleanStr(input.twitterHandle, d.twitterHandle).replace(/^@+/, ''),
    searchIndexingEnabled: cleanBool(input.searchIndexingEnabled, d.searchIndexingEnabled),
    allowSitemap: cleanBool(input.allowSitemap, d.allowSitemap),
    updatedAt: typeof input.updatedAt === 'string' ? input.updatedAt : '',
  };
}

export function resolveHomeModules(input?: Partial<HomeModuleItem>[] | null): HomeModuleItem[] {
  if (!Array.isArray(input) || input.length === 0) return DEFAULT_HOME_MODULES.map((m) => ({ ...m }));
  const seen = new Set<string>();
  const valid = input
    .map((raw, index) => {
      if (!raw || typeof raw !== 'object') return null;
      const type = String((raw as HomeModuleItem).type || '');
      if (!HOME_MODULE_TYPES.has(type)) return null;
      const id = cleanStr((raw as HomeModuleItem).id, `module-${type}-${index + 1}`);
      if (seen.has(id)) return null;
      seen.add(id);
      return {
        id,
        type: type as HomeModuleItem['type'],
        visible: cleanBool((raw as HomeModuleItem).visible, true),
        displayOrder: cleanNumber((raw as HomeModuleItem).displayOrder, index + 1, 0, 999),
      };
    })
    .filter((m): m is HomeModuleItem => Boolean(m))
    .sort((a, b) => a.displayOrder - b.displayOrder);
  return valid.length > 0 ? valid : DEFAULT_HOME_MODULES.map((m) => ({ ...m }));
}

export function resolveReferencePrefixes(input?: Partial<ReferencePrefixes> | null): ReferencePrefixes {
  const d = DEFAULT_REFERENCE_PREFIXES;
  if (!input || typeof input !== 'object') return { ...d };
  const clean = (v: unknown, fallback: string) => {
    const s = cleanStr(v, fallback).toUpperCase().replace(/[^A-Z0-9-]/g, '');
    return s || fallback;
  };
  return {
    rfq: clean(input.rfq, d.rfq),
    enquiry: clean(input.enquiry, d.enquiry),
  };
}

export function resolveThemeSettings(input?: Partial<ThemeSettings> | null): ThemeSettings {
  if (!input || typeof input !== 'object') {
    return DEFAULT_THEME_SETTINGS;
  }
  return {
    ivoryBg: cleanHex(input.ivoryBg, DEFAULT_THEME_SETTINGS.ivoryBg),
    ivoryWarmBg: cleanHex(input.ivoryWarmBg, DEFAULT_THEME_SETTINGS.ivoryWarmBg),
    sandBg: cleanHex(input.sandBg, DEFAULT_THEME_SETTINGS.sandBg),
    champagneGold: cleanHex(input.champagneGold, DEFAULT_THEME_SETTINGS.champagneGold),
    primaryRed: cleanHex(input.primaryRed, DEFAULT_THEME_SETTINGS.primaryRed),
    primaryRedHover: cleanHex(input.primaryRedHover, DEFAULT_THEME_SETTINGS.primaryRedHover),
    primaryRedPressed: cleanHex(input.primaryRedPressed, DEFAULT_THEME_SETTINGS.primaryRedPressed),
    accentRed: cleanHex(input.accentRed, DEFAULT_THEME_SETTINGS.accentRed),
    accentRedHover: cleanHex(input.accentRedHover, DEFAULT_THEME_SETTINGS.accentRedHover),
    accentRedPressed: cleanHex(input.accentRedPressed, DEFAULT_THEME_SETTINGS.accentRedPressed),
    accentRedTint: cleanHex(input.accentRedTint, DEFAULT_THEME_SETTINGS.accentRedTint),
    inkColor: cleanHex(input.inkColor, DEFAULT_THEME_SETTINGS.inkColor),
    textSecondaryColor: cleanHex(input.textSecondaryColor, DEFAULT_THEME_SETTINGS.textSecondaryColor),
    textMutedColor: cleanHex(input.textMutedColor, DEFAULT_THEME_SETTINGS.textMutedColor),
    borderColor: cleanHex(input.borderColor, DEFAULT_THEME_SETTINGS.borderColor),
    buttonRadiusPx: cleanNumber(input.buttonRadiusPx, DEFAULT_THEME_SETTINGS.buttonRadiusPx, 0, 64),
    headingFont: cleanStr(input.headingFont, DEFAULT_THEME_SETTINGS.headingFont),
    bodyFont: cleanStr(input.bodyFont, DEFAULT_THEME_SETTINGS.bodyFont),
    headerStyle:
      input.headerStyle === 'transparent_hero' || input.headerStyle === 'solid_ivory'
        ? input.headerStyle
        : DEFAULT_THEME_SETTINGS.headerStyle,
    footerBg: cleanHex(input.footerBg, DEFAULT_THEME_SETTINGS.footerBg),
    animationsEnabled: cleanBool(input.animationsEnabled, DEFAULT_THEME_SETTINGS.animationsEnabled),
    logoText: cleanStr(input.logoText, DEFAULT_THEME_SETTINGS.logoText),
    logoImageUrl: cleanOptionalUrl(input.logoImageUrl) || DEFAULT_THEME_SETTINGS.logoImageUrl,
    colorMode: input.colorMode === 'dark' || input.colorMode === 'light' ? input.colorMode : 'light',
    updatedAt: typeof input.updatedAt === 'string' ? input.updatedAt : '',
  };
}

export function resolveBannerConfig(input?: Partial<BannerConfig> | null): BannerConfig {
  if (!input || typeof input !== 'object') {
    return DEFAULT_BANNER_CONFIG;
  }
  return {
    autoplay: cleanBool(input.autoplay, DEFAULT_BANNER_CONFIG.autoplay),
    intervalMs: cleanNumber(input.intervalMs, DEFAULT_BANNER_CONFIG.intervalMs, 2000, 60000),
    pauseOnHover: cleanBool(input.pauseOnHover, DEFAULT_BANNER_CONFIG.pauseOnHover),
  };
}

export function resolveWebsiteSettings(input?: Partial<WebsiteSettings> | null): WebsiteSettings {
  if (!input || typeof input !== 'object') {
    return DEFAULT_WEBSITE_SETTINGS;
  }
  const d = DEFAULT_WEBSITE_SETTINGS;
  return {
    companyName: cleanStr(input.companyName, d.companyName),
    companyIntro: cleanStr(input.companyIntro, d.companyIntro),
    address: cleanStr(input.address, d.address),
    directionsUrl: typeof input.directionsUrl === 'string' ? input.directionsUrl.trim() : d.directionsUrl,
    email: cleanStr(input.email, d.email),
    mobile: cleanStr(input.mobile, d.mobile),
    mobileHref: cleanStr(input.mobileHref, d.mobileHref),
    landline: cleanStr(input.landline, d.landline),
    landlineHref: cleanStr(input.landlineHref, d.landlineHref),
    copyrightText: cleanStr(input.copyrightText, d.copyrightText),
    footerCreditText:
      typeof input.footerCreditText === 'string' && input.footerCreditText.trim()
        ? input.footerCreditText.trim()
        : d.footerCreditText,
    partnersEyebrow: cleanStr(input.partnersEyebrow, d.partnersEyebrow || DEFAULT_PARTNERS_COPY.eyebrow),
    partnersHeadline: cleanStr(input.partnersHeadline, d.partnersHeadline || DEFAULT_PARTNERS_COPY.headline),
    partnersDescription: cleanStr(
      input.partnersDescription,
      d.partnersDescription || DEFAULT_PARTNERS_COPY.description
    ),
    partnersEnabled: cleanBool(input.partnersEnabled, d.partnersEnabled !== false),
    partnerBrands: resolvePartnerBrands(input.partnerBrands),
    whyChooseUsEyebrow: cleanStr(input.whyChooseUsEyebrow, d.whyChooseUsEyebrow || DEFAULT_WHY_CHOOSE_COPY.eyebrow),
    whyChooseUsHeadline: cleanStr(
      input.whyChooseUsHeadline,
      d.whyChooseUsHeadline || DEFAULT_WHY_CHOOSE_COPY.headline
    ),
    whyChooseUsDescription: cleanStr(
      input.whyChooseUsDescription,
      d.whyChooseUsDescription || DEFAULT_WHY_CHOOSE_COPY.description
    ),
    whyChooseUsEnabled: cleanBool(input.whyChooseUsEnabled, d.whyChooseUsEnabled !== false),
    purposeCards: resolvePurposeCards(input.purposeCards),
    corePillars: resolveCorePillars(input.corePillars),
    homeMetrics: resolveHomeMetrics(input.homeMetrics),
    partnerships: resolvePartnerships(input.partnerships),
    uiCopy: resolveSiteUiCopy(input.uiCopy),
    quickConnect: resolveQuickConnect(input.quickConnect),
    maintenanceMode: cleanBool(input.maintenanceMode, d.maintenanceMode),
    defaultSeoTitle: cleanStr(input.defaultSeoTitle, d.defaultSeoTitle),
    defaultSeoDescription: cleanStr(input.defaultSeoDescription, d.defaultSeoDescription),
    canonicalBaseUrl: typeof input.canonicalBaseUrl === 'string' ? input.canonicalBaseUrl.trim() : '',
    seo: resolveSeoSettings(input.seo),
    homeModules: resolveHomeModules(input.homeModules),
    referencePrefixes: resolveReferencePrefixes(input.referencePrefixes),
    updatedAt: typeof input.updatedAt === 'string' ? input.updatedAt : '',
  };
}

export interface CategoryAccent {
  bar: string;
  text: string;
}

export const DEFAULT_CATEGORY_ACCENTS: Record<string, CategoryAccent> = {
  'fans-and-motors': { bar: '#1A4378', text: '#1A4378' },
  semiconductors: { bar: '#C89028', text: '#9A6D1B' },
  'personal-safety-equipment': { bar: '#C93E3C', text: '#B2312F' },
};

const CATEGORY_ACCENT_CYCLE: CategoryAccent[] = [
  { bar: '#1A4378', text: '#1A4378' },
  { bar: '#C89028', text: '#9A6D1B' },
  { bar: '#C93E3C', text: '#B2312F' },
];

export function resolveCategoryAccent(
  category?: Pick<ProductCategory, 'slug'> & Partial<Pick<ProductCategory, 'accentHex' | 'accentTextHex'>> | null,
  index = 0
): CategoryAccent {
  const bar = cleanHexOpt(category?.accentHex);
  if (bar) {
    return { bar, text: cleanHexOpt(category?.accentTextHex) || bar };
  }
  const slug = typeof category?.slug === 'string' ? category.slug : '';
  if (slug && DEFAULT_CATEGORY_ACCENTS[slug]) {
    return DEFAULT_CATEGORY_ACCENTS[slug];
  }
  return CATEGORY_ACCENT_CYCLE[Math.abs(index) % CATEGORY_ACCENT_CYCLE.length];
}
