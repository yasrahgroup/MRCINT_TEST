-- MRC International — Idempotent Initial Seed Data (PostgreSQL / Neon)

INSERT INTO roles (name, description) VALUES
  ('SUPER_ADMIN', 'Full system access including users, roles, email routing, and audit logs'),
  ('CONTENT_ADMIN', 'Manage website pages, banners, products, categories, services, media, and SEO'),
  ('SALES_USER', 'Manage enquiries, quotation requests, internal notes, and follow-ups'),
  ('READ_ONLY', 'Read-only access to authorised records and dashboard metrics')
ON CONFLICT (name) DO NOTHING;

INSERT INTO website_settings (
  id, company_name, company_intro, address, directions_url, email, mobile, landline, copyright_text, default_seo_title, default_seo_description
) VALUES (
  1,
  'MRC International',
  'Supplying industrial fans and motors, semiconductor components, and personal safety equipment from Ajman, United Arab Emirates.',
  'Suite 208, Ajman Freezone, Ajman – UAE',
  'https://www.google.com/maps/search/?api=1&query=Suite+208+Ajman+Freezone+Ajman+UAE',
  'info@mrcint.com',
  '+971 50 550 8798',
  '+971 (04) 254 6217',
  'MRC International. All rights reserved.',
  'MRC International — Industrial Engineering & Safety Equipment',
  'MRC International, based in Ajman, United Arab Emirates, supplies industrial fans and motors, semiconductor components, and personal safety equipment.'
) ON CONFLICT (id) DO NOTHING;

INSERT INTO theme_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

INSERT INTO product_categories (slug, name, short_description, display_order, status) VALUES
  ('fans-and-motors', 'Fans & Motors', 'Industrial centrifugal fans, single inlet blowers, fuel cell blowers, exhaust blowers, and combustion burner solutions.', 1, 'PUBLISHED'),
  ('semiconductors', 'Semiconductors', 'Power semiconductor devices, diodes, thyristors, IGBTs, bridge rectifiers, varistors, and industrial film capacitors.', 2, 'PUBLISHED'),
  ('personal-safety-equipment', 'Personal Safety Equipment', 'Electrical and industrial personal protective equipment including arc flash kits, insulating gloves, boots, eyewear, and rescue hooks.', 3, 'PUBLISHED')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO services (slug, number_label, title, short_description, display_order, status) VALUES
  ('sales-and-consultation', '01', 'Sales & Consultation', 'Product selection assistance, requirement analysis, and quotation support.', 1, 'PUBLISHED'),
  ('installation-and-training', '02', 'Installation & Training', 'Equipment installation assistance, setup guidance, operational guidance, and user training.', 2, 'PUBLISHED'),
  ('maintenance-and-support', '03', 'Maintenance & Support', 'Maintenance assistance, troubleshooting, and equipment issue assessment.', 3, 'PUBLISHED'),
  ('equipment-upgrades', '04', 'Equipment Upgrades', 'Existing equipment assessment, replacement options, and compatibility review.', 4, 'PUBLISHED'),
  ('clinical-and-educational-support', '05', 'Clinical and Educational Support', 'Equipment familiarisation, educational support, user guidance, and training coordination.', 5, 'PUBLISHED'),
  ('workflow-and-management-optimization', '06', 'Workflow and Management Optimization', 'Workflow assessment, operational coordination, and process improvement support.', 6, 'PUBLISHED')
ON CONFLICT (slug) DO NOTHING;
