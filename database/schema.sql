-- MRC International — Neon PostgreSQL Schema (Deployment Blueprint)
-- Compatible with PostgreSQL 15+ / Neon Serverless PostgreSQL

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Roles & Access Control
CREATE TABLE IF NOT EXISTS roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(40) UNIQUE NOT NULL, -- SUPER_ADMIN, CONTENT_ADMIN, SALES_USER, READ_ONLY
  description TEXT
);

CREATE TABLE IF NOT EXISTS permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(80) UNIQUE NOT NULL,
  description TEXT
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(120) NOT NULL,
  email VARCHAR(180) UNIQUE NOT NULL,
  role_id UUID NOT NULL REFERENCES roles(id),
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash VARCHAR(128) PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Settings, Theme & SEO
CREATE TABLE IF NOT EXISTS website_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  company_name VARCHAR(120) NOT NULL,
  company_intro TEXT,
  address TEXT,
  directions_url TEXT,
  email VARCHAR(180) NOT NULL,
  mobile VARCHAR(40),
  landline VARCHAR(40),
  copyright_text VARCHAR(200),
  maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE,
  default_seo_title VARCHAR(200),
  default_seo_description VARCHAR(400),
  canonical_base_url TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS theme_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  ivory_bg VARCHAR(7) NOT NULL DEFAULT '#FAF7F0',
  ivory_warm_bg VARCHAR(7) NOT NULL DEFAULT '#FFFDF8',
  sand_bg VARCHAR(7) NOT NULL DEFAULT '#F3EBDE',
  champagne_gold VARCHAR(7) NOT NULL DEFAULT '#C5A36A',
  primary_red VARCHAR(7) NOT NULL DEFAULT '#F28B88',
  primary_red_hover VARCHAR(7) NOT NULL DEFAULT '#EE7975',
  primary_red_pressed VARCHAR(7) NOT NULL DEFAULT '#E66B68',
  button_radius_px INT NOT NULL DEFAULT 8,
  heading_font VARCHAR(80) NOT NULL DEFAULT 'Playfair Display',
  body_font VARCHAR(80) NOT NULL DEFAULT 'Manrope',
  header_style VARCHAR(32) NOT NULL DEFAULT 'transparent_hero',
  footer_bg VARCHAR(7) NOT NULL DEFAULT '#EDE2D0',
  animations_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  logo_text VARCHAR(80) NOT NULL DEFAULT 'MRC International',
  logo_image_url TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- CMS Pages, Sections & Revisions
CREATE TABLE IF NOT EXISTS pages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(120) UNIQUE NOT NULL,
  name VARCHAR(120) NOT NULL,
  title VARCHAR(200) NOT NULL,
  seo_title VARCHAR(200),
  seo_description VARCHAR(400),
  status VARCHAR(20) NOT NULL DEFAULT 'PUBLISHED',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS page_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id UUID NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  section_key VARCHAR(80) NOT NULL,
  label VARCHAR(100),
  title VARCHAR(200),
  body TEXT,
  secondary_body TEXT,
  image_url TEXT,
  cta_label VARCHAR(80),
  cta_link TEXT,
  secondary_cta_label VARCHAR(80),
  secondary_cta_link TEXT,
  visible BOOLEAN NOT NULL DEFAULT TRUE,
  display_order INT NOT NULL DEFAULT 1,
  UNIQUE (page_id, section_key)
);

CREATE TABLE IF NOT EXISTS content_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id UUID NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  saved_by VARCHAR(120) NOT NULL,
  note TEXT,
  snapshot JSONB NOT NULL,
  saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS navigation_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  label VARCHAR(80) NOT NULL,
  url TEXT NOT NULL,
  location VARCHAR(32) NOT NULL,
  parent_key VARCHAR(64),
  description TEXT,
  display_order INT NOT NULL DEFAULT 1,
  visible BOOLEAN NOT NULL DEFAULT TRUE
);

-- Hero Banners
CREATE TABLE IF NOT EXISTS banners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  label VARCHAR(80),
  headline VARCHAR(160) NOT NULL,
  description TEXT,
  media_type VARCHAR(16) NOT NULL DEFAULT 'IMAGE',
  desktop_image_url TEXT,
  mobile_image_url TEXT,
  video_url TEXT,
  video_poster_url TEXT,
  primary_cta_label VARCHAR(60),
  primary_cta_link TEXT,
  secondary_cta_label VARCHAR(60),
  secondary_cta_link TEXT,
  text_alignment VARCHAR(16) NOT NULL DEFAULT 'left',
  overlay_opacity NUMERIC(3,2) NOT NULL DEFAULT 0.75,
  transition_duration_ms INT NOT NULL DEFAULT 900,
  animation_style VARCHAR(24) NOT NULL DEFAULT 'crossfade',
  display_order INT NOT NULL DEFAULT 1,
  status VARCHAR(20) NOT NULL DEFAULT 'PUBLISHED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Catalogue
CREATE TABLE IF NOT EXISTS product_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(120) UNIQUE NOT NULL,
  name VARCHAR(120) NOT NULL,
  short_description TEXT,
  image_url TEXT,
  display_order INT NOT NULL DEFAULT 1,
  status VARCHAR(20) NOT NULL DEFAULT 'PUBLISHED',
  seo_title VARCHAR(180),
  seo_description VARCHAR(360),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(160) UNIQUE NOT NULL,
  category_id UUID NOT NULL REFERENCES product_categories(id),
  name VARCHAR(180) NOT NULL,
  short_name VARCHAR(40),
  acronyms TEXT[] NOT NULL DEFAULT '{}',
  manufacturer VARCHAR(120),
  model_number VARCHAR(120),
  sku VARCHAR(120),
  short_description TEXT,
  description TEXT,
  applications TEXT[] NOT NULL DEFAULT '{}',
  featured BOOLEAN NOT NULL DEFAULT FALSE,
  display_order INT NOT NULL DEFAULT 1,
  status VARCHAR(20) NOT NULL DEFAULT 'PUBLISHED',
  seo_title VARCHAR(180),
  seo_description VARCHAR(360),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_category_status ON products(category_id, status);
CREATE INDEX IF NOT EXISTS idx_products_slug ON products(slug);

CREATE TABLE IF NOT EXISTS product_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  alt_text VARCHAR(240),
  display_order INT NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS product_variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  label VARCHAR(120) NOT NULL,
  model_number VARCHAR(120),
  sku VARCHAR(120)
);

CREATE TABLE IF NOT EXISTS product_specifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  param_name VARCHAR(120) NOT NULL,
  param_value VARCHAR(240) NOT NULL,
  unit VARCHAR(40),
  display_order INT NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS product_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  title VARCHAR(160) NOT NULL,
  url TEXT NOT NULL,
  file_type VARCHAR(20) NOT NULL DEFAULT 'PDF',
  file_size_label VARCHAR(32)
);

CREATE TABLE IF NOT EXISTS related_products (
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  related_product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  PRIMARY KEY (product_id, related_product_id)
);

-- Services
CREATE TABLE IF NOT EXISTS services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(160) UNIQUE NOT NULL,
  number_label VARCHAR(10) NOT NULL,
  title VARCHAR(180) NOT NULL,
  short_description TEXT,
  detailed_description TEXT,
  highlights TEXT[] NOT NULL DEFAULT '{}',
  image_url TEXT,
  icon_name VARCHAR(40),
  cta_label VARCHAR(60) NOT NULL DEFAULT 'Enquire Now',
  display_order INT NOT NULL DEFAULT 1,
  status VARCHAR(20) NOT NULL DEFAULT 'PUBLISHED',
  seo_title VARCHAR(180),
  seo_description VARCHAR(360),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Commercial: Customers, Counters, Enquiries & Quotations
CREATE TABLE IF NOT EXISTS customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(180) UNIQUE NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  company_name VARCHAR(160),
  phone VARCHAR(50),
  country VARCHAR(100),
  enquiry_count INT NOT NULL DEFAULT 0,
  quotation_count INT NOT NULL DEFAULT 0,
  last_submission_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customers_email ON customers(email);
CREATE INDEX IF NOT EXISTS idx_customers_last_submission ON customers(last_submission_at DESC);

CREATE TABLE IF NOT EXISTS submission_counters (
  year INT PRIMARY KEY,
  rfq_counter INT NOT NULL DEFAULT 0,
  enquiry_counter INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS enquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_number VARCHAR(32) UNIQUE NOT NULL,
  customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
  enquiry_type VARCHAR(24) NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  company_name VARCHAR(160),
  email VARCHAR(180) NOT NULL,
  phone VARCHAR(50),
  country VARCHAR(100),
  category_id UUID REFERENCES product_categories(id) ON DELETE SET NULL,
  category_name_snapshot VARCHAR(120),
  product_id UUID REFERENCES products(id) ON DELETE SET NULL,
  product_name_snapshot VARCHAR(180),
  service_id UUID REFERENCES services(id) ON DELETE SET NULL,
  service_name_snapshot VARCHAR(180),
  search_term VARCHAR(120),
  message TEXT,
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  status VARCHAR(24) NOT NULL DEFAULT 'NEW',
  assigned_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  follow_up_date DATE,
  email_status VARCHAR(16) NOT NULL DEFAULT 'QUEUED',
  ack_email_status VARCHAR(16) NOT NULL DEFAULT 'QUEUED',
  idempotency_key VARCHAR(120) UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_enquiries_created_at ON enquiries(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_enquiries_status ON enquiries(status);
CREATE INDEX IF NOT EXISTS idx_enquiries_email ON enquiries(email);

CREATE TABLE IF NOT EXISTS quotation_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_number VARCHAR(32) UNIQUE NOT NULL,
  customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
  full_name VARCHAR(120) NOT NULL,
  company_name VARCHAR(160),
  email VARCHAR(180) NOT NULL,
  phone VARCHAR(50),
  country VARCHAR(100),
  additional_requirements TEXT,
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  status VARCHAR(24) NOT NULL DEFAULT 'NEW',
  assigned_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  follow_up_date DATE,
  email_status VARCHAR(16) NOT NULL DEFAULT 'QUEUED',
  ack_email_status VARCHAR(16) NOT NULL DEFAULT 'QUEUED',
  idempotency_key VARCHAR(120) UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_quotations_created_at ON quotation_requests(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_quotations_status ON quotation_requests(status);
CREATE INDEX IF NOT EXISTS idx_quotations_email ON quotation_requests(email);

CREATE TABLE IF NOT EXISTS quotation_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quotation_id UUID NOT NULL REFERENCES quotation_requests(id) ON DELETE CASCADE,
  product_id UUID REFERENCES products(id) ON DELETE SET NULL,
  product_slug_snapshot VARCHAR(160),
  variant_id VARCHAR(80),
  -- Snapshot protects historical quotations when catalogue entries change
  product_name_snapshot VARCHAR(180) NOT NULL,
  category_name_snapshot VARCHAR(120) NOT NULL,
  model_label_snapshot VARCHAR(120),
  model_number_snapshot VARCHAR(120),
  sku_snapshot VARCHAR(120),
  quantity INT NOT NULL CHECK (quantity >= 1)
);

CREATE INDEX IF NOT EXISTS idx_quotation_items_quotation ON quotation_items(quotation_id);

CREATE TABLE IF NOT EXISTS internal_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type VARCHAR(20) NOT NULL, -- ENQUIRY, QUOTATION
  entity_id UUID NOT NULL,
  author_name VARCHAR(120) NOT NULL,
  note_text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_internal_notes_entity ON internal_notes(entity_type, entity_id);

CREATE TABLE IF NOT EXISTS status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type VARCHAR(20) NOT NULL,
  entity_id UUID NOT NULL,
  from_status VARCHAR(24) NOT NULL,
  to_status VARCHAR(24) NOT NULL,
  changed_by VARCHAR(120) NOT NULL,
  note TEXT,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_status_history_entity ON status_history(entity_type, entity_id);

-- Media, Email & Audit
CREATE TABLE IF NOT EXISTS media_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(180) NOT NULL,
  url TEXT NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  kind VARCHAR(16) NOT NULL,
  size_bytes BIGINT,
  alt_text VARCHAR(240),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS email_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  provider VARCHAR(20) NOT NULL DEFAULT 'none',
  from_name VARCHAR(100) NOT NULL DEFAULT 'MRC International',
  from_email VARCHAR(180) NOT NULL DEFAULT 'no-reply@mrcint.com',
  routing JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS email_delivery_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  related_type VARCHAR(20) NOT NULL,
  related_id VARCHAR(64) NOT NULL,
  reference_number VARCHAR(32) NOT NULL,
  recipient_role VARCHAR(16) NOT NULL DEFAULT 'INTERNAL',
  dedupe_key VARCHAR(180) UNIQUE,
  recipients TEXT[] NOT NULL,
  cc TEXT[] NOT NULL DEFAULT '{}',
  reply_to VARCHAR(180),
  subject TEXT NOT NULL,
  html_body TEXT NOT NULL,
  status VARCHAR(16) NOT NULL,
  provider_used VARCHAR(32),
  provider_message_id VARCHAR(200),
  error_message TEXT,
  attempts INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_email_logs_created_at ON email_delivery_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_logs_status ON email_delivery_logs(status);
CREATE INDEX IF NOT EXISTS idx_email_logs_reference ON email_delivery_logs(reference_number);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_name VARCHAR(120) NOT NULL,
  actor_email VARCHAR(180) NOT NULL,
  actor_role VARCHAR(40) NOT NULL,
  action VARCHAR(40) NOT NULL,
  entity_type VARCHAR(40) NOT NULL,
  entity_id VARCHAR(80),
  summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Authoritative Serverless CMS Tables (preserves string IDs, variants, specs, revisions & cross-instance consistency)
CREATE TABLE IF NOT EXISTS cms_singletons (
  key VARCHAR(80) PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cms_records (
  collection VARCHAR(40) NOT NULL,
  record_id VARCHAR(120) NOT NULL,
  slug VARCHAR(200),
  status VARCHAR(24),
  display_order INT NOT NULL DEFAULT 0,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (collection, record_id)
);

CREATE INDEX IF NOT EXISTS idx_cms_records_collection_order ON cms_records(collection, status, display_order);
CREATE INDEX IF NOT EXISTS idx_cms_records_collection_slug ON cms_records(collection, slug);

CREATE TABLE IF NOT EXISTS cms_sessions (
  token_hash VARCHAR(128) PRIMARY KEY,
  user_id VARCHAR(120) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_activity_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cms_sessions_expires_at ON cms_sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_cms_sessions_user_id ON cms_sessions(user_id);

CREATE TABLE IF NOT EXISTS cms_audit_logs (
  id VARCHAR(120) PRIMARY KEY,
  actor_name VARCHAR(120) NOT NULL,
  actor_email VARCHAR(180) NOT NULL,
  actor_role VARCHAR(40) NOT NULL,
  action VARCHAR(40) NOT NULL,
  entity_type VARCHAR(40) NOT NULL,
  entity_id VARCHAR(120),
  summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cms_audit_logs_created_at ON cms_audit_logs(created_at DESC);

