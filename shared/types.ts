export type UserRole = 'SUPER_ADMIN' | 'CONTENT_ADMIN' | 'SALES_USER' | 'READ_ONLY';

export type PublicationStatus = 'PUBLISHED' | 'DRAFT' | 'ARCHIVED';

export type EnquiryType = 'GENERAL' | 'PRODUCT' | 'SERVICE' | 'QUOTATION';

export type EnquiryStatus =
  | 'NEW'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'AWAITING_CUSTOMER'
  | 'RESOLVED'
  | 'CLOSED';

export type QuotationStatus =
  | 'NEW'
  | 'UNDER_REVIEW'
  | 'QUOTED'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'CLOSED';

export type EmailDeliveryStatus = 'QUEUED' | 'SENT' | 'FAILED';

export interface AdminUserRecord {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  passwordHash: string;
  passwordSalt: string;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export interface SafeAdminUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export interface SessionRecord {
  tokenHash: string;
  userId: string;
  createdAt: string;
  lastActivityAt?: string;
  expiresAt: string;
}

export interface PasswordResetToken {
  id: string;
  userId: string;
  email: string;
  tokenHash: string;
  createdAt: string;
  expiresAt: string;
  usedAt?: string;
}

export interface ProductSpecification {
  id: string;
  name: string;
  value: string;
  unit?: string;
  displayOrder: number;
}

export interface ProductVariant {
  id: string;
  label: string;
  modelNumber?: string;
  sku?: string;
}

export interface ProductDocument {
  id: string;
  title: string;
  url: string;
  fileType: string;
  fileSizeLabel?: string;
}

export interface ProductCategory {
  id: string;
  slug: string;
  name: string;
  shortDescription: string;
  imageUrl: string;
  displayOrder: number;
  status: PublicationStatus;
  seoTitle?: string;
  seoDescription?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  slug: string;
  categoryId: string;
  name: string;
  shortName?: string;
  acronyms?: string[];
  manufacturer?: string;
  modelNumber?: string;
  sku?: string;
  shortDescription: string;
  description: string;
  applications: string[];
  imageUrl: string;
  gallery: string[];
  imageFocalPosition?: string;
  imageStyleKey?: string;
  variants: ProductVariant[];
  specifications: ProductSpecification[];
  documents: ProductDocument[];
  relatedProductIds: string[];
  featured: boolean;
  displayOrder: number;
  status: PublicationStatus;
  seoTitle?: string;
  seoDescription?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ServiceItem {
  id: string;
  slug: string;
  numberLabel: string;
  title: string;
  shortDescription: string;
  detailedDescription: string;
  highlights: string[];
  imageUrl: string;
  iconName: string;
  ctaLabel: string;
  displayOrder: number;
  status: PublicationStatus;
  seoTitle?: string;
  seoDescription?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BannerSlide {
  id: string;
  label: string;
  headline: string;
  description: string;
  mediaType: 'IMAGE' | 'VIDEO';
  desktopImageUrl: string;
  mobileImageUrl?: string;
  videoUrl?: string;
  videoPosterUrl?: string;
  primaryCtaLabel: string;
  primaryCtaLink: string;
  secondaryCtaLabel: string;
  secondaryCtaLink: string;
  textAlignment: 'left' | 'center';
  overlayOpacity: number;
  transitionDurationMs: number;
  animationStyle: 'crossfade' | 'zoom' | 'slide';
  displayOrder: number;
  status: PublicationStatus;
  createdAt: string;
  updatedAt: string;
}

export interface BannerConfig {
  autoplay: boolean;
  intervalMs: number;
  pauseOnHover: boolean;
}

export interface PageSection {
  id: string;
  key: string;
  title: string;
  subtitle?: string;
  label?: string;
  body?: string;
  secondaryBody?: string;
  imageUrl?: string;
  ctaLabel?: string;
  ctaLink?: string;
  secondaryCtaLabel?: string;
  secondaryCtaLink?: string;
  visible: boolean;
  displayOrder: number;
}

export interface ContentRevision {
  id: string;
  pageId: string;
  savedAt: string;
  savedBy: string;
  note: string;
  snapshot: {
    title: string;
    seoTitle: string;
    seoDescription: string;
    status: PublicationStatus;
    sections: PageSection[];
  };
}

export interface CmsPage {
  id: string;
  slug: string;
  name: string;
  title: string;
  seoTitle: string;
  seoDescription: string;
  status: PublicationStatus;
  sections: PageSection[];
  updatedAt: string;
  revisions: ContentRevision[];
}

export interface NavigationItem {
  id: string;
  label: string;
  url: string;
  location: 'HEADER' | 'FOOTER_COMPANY' | 'FOOTER_LEGAL';
  description?: string;
  parentId?: string;
  displayOrder: number;
  visible: boolean;
  openInNewTab?: boolean;
  isCta?: boolean;
}

export interface ThemeSettings {
  ivoryBg: string;
  ivoryWarmBg: string;
  sandBg: string;
  champagneGold: string;
  primaryRed: string;
  primaryRedHover: string;
  primaryRedPressed: string;
  buttonRadiusPx: number;
  headingFont: string;
  bodyFont: string;
  headerStyle: 'transparent_hero' | 'solid_ivory';
  footerBg: string;
  animationsEnabled: boolean;
  logoText: string;
  logoImageUrl?: string;
  colorMode?: 'light' | 'dark';
  updatedAt: string;
}

export interface QuickConnectTopic {
  id: string;
  label: string;
  text: string;
}

export interface QuickConnectSettings {
  enabled: boolean;
  title: string;
  statusText: string;
  greeting: string;
  whatsappNumber: string;
  whatsappDisplay: string;
  email: string;
  mobile: string;
  mobileHref: string;
  defaultMessage: string;
  topics: QuickConnectTopic[];
}

export type LiveMetricSource = 'none' | 'products' | 'categories' | 'services';

export interface HomeMetricItem {
  id: string;
  value: number;
  suffix: string;
  label: string;
  detail: string;
  accentHex: string;
  useLiveCount?: LiveMetricSource;
  visible: boolean;
}

export interface PartnershipItem {
  id: string;
  index: string;
  title: string;
  body: string;
  visible: boolean;
}

export interface PurposeCardItem {
  id: string;
  index: string;
  title: string;
  tag: string;
  quote: string;
  accentHex: string;
  iconName: string;
  visible: boolean;
}

export interface CorePillarItem {
  id: string;
  number: string;
  label: string;
  headline: string;
  description: string;
  points: string[];
  accentHex: string;
  iconName: string;
  visible: boolean;
}

export interface PartnerBrandItem {
  id: string;
  name: string;
  categoryLabel: string;
  accentHex: string;
  wordmarkKey?: string;
  logoImageUrl?: string;
  websiteUrl?: string;
  visible: boolean;
}

export interface SiteUiCopy {
  home: {
    whoWeAreImageAlt: string;
    exploreCategoryLabel: string;
    keyAreasLabel: string;
    fullDetailsLabel: string;
    corePillarPrefix: string;
  };
  footer: {
    backToTop: string;
    headOffice: string;
    getDirections: string;
    emailDesk: string;
    sendEmail: string;
    directMobile: string;
    callMobile: string;
    officeLandline: string;
    callOffice: string;
  };
  quickConnectUi: {
    messagePlaceholder: string;
    whatsappButton: string;
    emailButton: string;
    callMobileFallback: string;
  };
  services: {
    breadcrumbLabel: string;
    backToAllLabel: string;
    otherServicesHeading: string;
    viewFullPageLabel: string;
    defaultHeroLabel: string;
    defaultHeroTitle: string;
    defaultHeroBody: string;
  };
  catalogue: {
    title: string;
    subtitle: string;
    breadcrumbLabel: string;
    searchPlaceholder: string;
    filterHeading: string;
    filterButtonLabel: string;
    clearAllLabel: string;
    categoryHeading: string;
    allProductsLabel: string;
    sortFeatured: string;
    sortNameAsc: string;
    sortNameDesc: string;
    addToQuoteLabel: string;
    addedLabel: string;
    detailsLabel: string;
    emptyHeading: string;
    emptyFallbackBody: string;
    enquireItemLabel: string;
    clearFiltersLabel: string;
  };
  productDetail: {
    manufacturerLabel: string;
    modelNumberLabel: string;
    skuLabel: string;
    selectVariantLabel: string;
    quantityLabel: string;
    addToQuoteLabel: string;
    addedToQuoteLabel: string;
    enquireProductLabel: string;
    downloadDatasheetLabel: string;
    openQuoteListLabel: string;
    quotationNotice: string;
    overviewHeading: string;
    specificationsHeading: string;
    applicationsHeading: string;
    documentsHeading: string;
    relatedHeading: string;
    viewCategoryLabel: string;
  };
  forms: {
    defaultCountry: string;
    officeAddressLabel: string;
    openDirectionsLabel: string;
    emailLabel: string;
    mobileLabel: string;
    landlineLabel: string;
    enquiryFormHeading: string;
    enquiryTypeLabel: string;
    typeGeneralLabel: string;
    typeProductLabel: string;
    typeServiceLabel: string;
    typeQuotationLabel: string;
    enquiryMessagePlaceholder: string;
    enquiryAttachmentLabel: string;
    enquirySubmitLabel: string;
    rfqBreadcrumbLabel: string;
    rfqHeading: string;
    rfqSubtitle: string;
    rfqContactHeading: string;
    rfqNotesPlaceholder: string;
    rfqAttachmentLabel: string;
    rfqPrivacyPrefix: string;
    rfqPrivacyLinkLabel: string;
    rfqPrivacySuffix: string;
    rfqSubmitLabel: string;
    rfqSelectedHeading: string;
    rfqAddMoreLabel: string;
    rfqEmptyText: string;
    rfqBrowseProductsLabel: string;
  };
  quoteList: {
    breadcrumbLabel: string;
    heading: string;
    subtitle: string;
    emptyHeading: string;
    emptyBody: string;
    exploreProductsLabel: string;
    continueBrowsingLabel: string;
    requestQuoteLabel: string;
  };
  quoteDrawer: {
    heading: string;
    emptyHeading: string;
    emptyBody: string;
    exploreProductsLabel: string;
    noObligationNotice: string;
    proceedLabel: string;
    reviewFullListLabel: string;
    clearListLabel: string;
  };
  confirmation: {
    rfqBadge: string;
    enquiryBadge: string;
    thankYouHeading: string;
    duplicateHeading: string;
    rfqBody: string;
    enquiryBody: string;
    duplicateNotice: string;
    referenceLabel: string;
    urgentAssistLabel: string;
    browseProductsLabel: string;
    returnHomeLabel: string;
  };
  notFound: {
    code: string;
    heading: string;
    body: string;
    returnHomeLabel: string;
    exploreProductsLabel: string;
  };
}

export interface WebsiteSettings {
  companyName: string;
  companyIntro: string;
  address: string;
  directionsUrl: string;
  email: string;
  mobile: string;
  mobileHref: string;
  landline: string;
  landlineHref: string;
  copyrightText: string;
  footerCreditText?: string;
  partnersEyebrow?: string;
  partnersHeadline?: string;
  partnersDescription?: string;
  partnersEnabled?: boolean;
  partnerBrands?: PartnerBrandItem[];
  whyChooseUsEyebrow?: string;
  whyChooseUsHeadline?: string;
  whyChooseUsDescription?: string;
  whyChooseUsEnabled?: boolean;
  purposeCards?: PurposeCardItem[];
  corePillars?: CorePillarItem[];
  homeMetrics?: HomeMetricItem[];
  partnerships?: PartnershipItem[];
  uiCopy?: SiteUiCopy;
  quickConnect?: QuickConnectSettings;
  maintenanceMode: boolean;
  defaultSeoTitle: string;
  defaultSeoDescription: string;
  canonicalBaseUrl: string;
  updatedAt: string;
}

export interface EmailRoutingRule {
  to: string[];
  cc: string[];
  subjectTemplate: string;
  sendAcknowledgement: boolean;
  acknowledgementSubject: string;
}

export interface EmailSettings {
  provider: 'none' | 'smtp' | 'resend';
  fromName: string;
  fromEmail: string;
  routing: {
    GENERAL: EmailRoutingRule;
    PRODUCT: EmailRoutingRule;
    SERVICE: EmailRoutingRule;
    QUOTATION: EmailRoutingRule;
  };
  updatedAt: string;
}

export interface InternalNote {
  id: string;
  authorName: string;
  text: string;
  createdAt: string;
}

export interface StatusHistoryEntry {
  id: string;
  fromStatus: string;
  toStatus: string;
  changedBy: string;
  note?: string;
  changedAt: string;
}

export interface FormAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storedName: string;
  url: string;
}

export interface CustomerRecord {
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

export interface EnquiryRecord {
  id: string;
  referenceNumber: string;
  customerId?: string;
  enquiryType: EnquiryType;
  fullName: string;
  companyName?: string;
  email: string;
  phone?: string;
  country?: string;
  categoryId?: string;
  categoryName?: string;
  productId?: string;
  productName?: string;
  serviceId?: string;
  serviceName?: string;
  searchTerm?: string;
  message: string;
  attachments?: FormAttachment[];
  status: EnquiryStatus;
  assignedUserId?: string;
  followUpDate?: string;
  internalNotes: InternalNote[];
  statusHistory: StatusHistoryEntry[];
  emailStatus: EmailDeliveryStatus;
  ackEmailStatus?: EmailDeliveryStatus;
  idempotencyKey?: string;
  createdAt: string;
  updatedAt: string;
}

export interface QuotationItemSnapshot {
  id: string;
  productId: string;
  productSlug: string;
  productName: string;
  categoryName: string;
  variantId?: string;
  modelLabel?: string;
  modelNumber?: string;
  sku?: string;
  quantity: number;
}

export interface QuotationRequest {
  id: string;
  referenceNumber: string;
  customerId?: string;
  fullName: string;
  companyName?: string;
  email: string;
  phone?: string;
  country?: string;
  additionalRequirements?: string;
  attachments?: FormAttachment[];
  items: QuotationItemSnapshot[];
  status: QuotationStatus;
  assignedUserId?: string;
  followUpDate?: string;
  internalNotes: InternalNote[];
  statusHistory: StatusHistoryEntry[];
  emailStatus: EmailDeliveryStatus;
  ackEmailStatus?: EmailDeliveryStatus;
  idempotencyKey?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MediaAsset {
  id: string;
  title: string;
  url: string;
  mimeType: string;
  kind: 'IMAGE' | 'VIDEO' | 'DOCUMENT';
  sizeBytes?: number;
  altText?: string;
  source: 'GENERATED' | 'UPLOADED' | 'EXTERNAL';
  storageProvider?: 'cloudinary' | 's3' | 'local';
  storageKey?: string;
  createdAt: string;
}

export interface EmailDeliveryLog {
  id: string;
  relatedType: 'ENQUIRY' | 'QUOTATION' | 'TEST' | 'PASSWORD_RESET';
  relatedId: string;
  referenceNumber: string;
  recipientRole?: 'INTERNAL' | 'CUSTOMER' | 'TEST' | 'USER';
  dedupeKey?: string;
  to: string[];
  cc: string[];
  replyTo?: string;
  subject: string;
  htmlBody: string;
  status: EmailDeliveryStatus;
  providerUsed: string;
  providerMessageId?: string;
  errorMessage?: string;
  attempts: number;
  createdAt: string;
  lastAttemptAt: string;
  sentAt?: string;
}

export interface AuditLog {
  id: string;
  actorName: string;
  actorEmail: string;
  actorRole: UserRole;
  action: string;
  entityType: string;
  entityId?: string;
  summary: string;
  createdAt: string;
}

export interface DatabaseState {
  meta: {
    version: number;
    rfqCounter: number;
    enquiryCounter: number;
    counterYear: number;
  };
  users: AdminUserRecord[];
  sessions: SessionRecord[];
  passwordResetTokens: PasswordResetToken[];
  categories: ProductCategory[];
  products: Product[];
  services: ServiceItem[];
  banners: BannerSlide[];
  bannerConfig: BannerConfig;
  pages: CmsPage[];
  navigation: NavigationItem[];
  theme: ThemeSettings;
  settings: WebsiteSettings;
  emailSettings: EmailSettings;
  enquiries: EnquiryRecord[];
  quotations: QuotationRequest[];
  media: MediaAsset[];
  emailLogs: EmailDeliveryLog[];
  auditLogs: AuditLog[];
}

export interface PublicBootstrapPayload {
  settings: WebsiteSettings;
  theme: ThemeSettings;
  navigation: NavigationItem[];
  banners: BannerSlide[];
  bannerConfig: BannerConfig;
  categories: Array<ProductCategory & { productCount: number }>;
  services: ServiceItem[];
  pages: Record<string, Omit<CmsPage, 'revisions'>>;
}

export interface QuoteCartItem {
  key: string;
  productId: string;
  productSlug: string;
  productName: string;
  categoryName: string;
  imageUrl: string;
  variantId?: string;
  modelLabel?: string;
  modelNumber?: string;
  sku?: string;
  quantity: number;
}
