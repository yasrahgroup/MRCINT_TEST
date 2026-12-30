# MRC International — Corporate Website & B2B E-Commerce Platform

A full-stack **React 19 + TypeScript + Express + Tailwind CSS** corporate website, B2B product catalogue (RFQ workflow), and custom dynamic Content Management System (`/admin`) built for **MRC International** (Ajman Freezone, United Arab Emirates).

## Visual Identity
- **Royal Ivory**: `#FAF7F0` / Warm Ivory `#FFFDF8` / Pearl White `#FFFEFA`
- **Desert Sand**: `#EDE2D0` / Soft Beige `#F3EBDE` / Champagne Sand `#E8D8BF`
- **Champagne Gold Accents**: `#C5A36A` / `#B08D57` / `#96744A`
- **Primary Action Buttons (Soft Light Red)**: `#F28B88` (`#282421` charcoal text, WCAG AA+ compliant), hover `#EE7975`, pressed `#E66B68`
- **Typography**: `Playfair Display` (headings) & `Manrope` (body, navigation, specifications)

## Features Implemented
1. **Cinematic Homepage** — Integrated transparent-to-solid header, 3-slide animated hero carousel (image/video ready, swipe gestures, keyboard navigation, pause/play), Who We Are editorial section, 3 Product Category cards with dynamic counts, interactive 6-service split-screen accordion, Contact CTA, and CMS-managed Footer.
2. **B2B Product Catalogue (`/products`)** — All 21 seeded products across 3 categories (5 Fans & Motors, 7 Semiconductors, 9 Personal Safety Equipment), debounced URL-synced search with acronym matching (`IGBT`), sorting, grid/list view, mobile filter drawer, empty-state enquiry handoff.
3. **Product Detail Pages (`/products/:slug`)** — Gallery & fullscreen lightbox, dynamic key-value specifications, model variants, technical PDF datasheets (sections hidden when unavailable), quantity selector, Add to Quote, related products.
4. **Multi-Product RFQ Workflow** — Slide-over quick-view drawer, `/quote-list` review page, persistent `localStorage` quote cart, `/request-quote` submission with server-side validation, idempotency protection, historical product snapshots, and unique sequential references (`MRC-RFQ-YYYY-000001`).
5. **Our Services (`/services` & `/services/:slug`)** — All 6 lifecycle services with direct pre-filled enquiry routing into Let's Talk.
6. **Let's Talk (`/lets-talk`)** — Official Ajman Freezone contact details (`tel:`, `mailto:`, Directions link) and dynamic conditional enquiry form (`MRC-ENQ-YYYY-000001`).
7. **Dynamic CMS Admin Portal (`/admin`)** — First-run Super Admin setup claim flow, `scrypt` hashed credentials, in-memory `Bearer` session tokens, RBAC (`SUPER_ADMIN`, `CONTENT_ADMIN`, `SALES_USER`, `READ_ONLY`), Dashboard with real metrics & Recharts trend chart, Page/Section Editor with Revision History & Restore, Banner Manager, Categories & Products CRUD (duplicate/variants/specs/docs), Services, Enquiries & Quotations (status history, internal notes, CSV export, print summary), Media Library & uploads, Theme & Appearance with live preview & contrast check, Email Routing & Outbox retry, Global/SEO settings, Users, and Audit Logs.

## Project Structure
- `server.ts` — Express API server, security headers, rate limiting, Vite dev integration, sitemap/robots
- `server/store.ts` — Atomic file-backed persistence (`data/mrc-db.json`), transactional mutation queue, scrypt auth, audit logging
- `server/seed.ts` — Idempotent seed data (3 categories, 21 products, 6 services, 3 banners, CMS pages, settings)
- `server/email.ts` — Branded HTML email templates + SMTP (Nodemailer) / Resend dispatcher with honest outbox logging
- `shared/types.ts` — Shared TypeScript domain interfaces
- `database/schema.sql` & `database/seed.sql` — Ready-to-run **Neon PostgreSQL** DDL and seed scripts for external deployment
- `src/pages/` — Public pages (`HomePage`, `ProductsPage`, `ProductDetailPage`, `ServicesPage`, `QuoteListPage`, `RequestQuotePage`, `LetsTalkPage`, `ConfirmationPage`, `LegalPage`, `NotFoundPage`)
- `src/pages/admin/` — Full modular CMS (`AdminPage`, `DashboardView`, `CatalogueManager`, `ContentManager`, `SalesManager`, `SystemManager`)

## Local Development & Commands
```bash
npm install
npm run dev      # Starts Express + Vite on http://localhost:3000
npm run lint     # TypeScript type check
npm run build    # Production Vite build
npm run start    # Runs production server
```

## First Administrator Setup
1. Open `/admin` in your browser.
2. When no administrator exists yet (and `ADMIN_BOOTSTRAP_PASSCODE` is unset), the inline **Claim Admin Account** form lets you create the initial Super Admin account (password hashed with `scrypt` and per-user random salt).
3. Once claimed, the setup route permanently locks. Optionally set `ADMIN_BOOTSTRAP_PASSCODE` in your server environment variables as an override secret.

## Environment Variables
Copy `.env.example` to `.env` and configure as needed (never commit real secrets):
- `APP_URL` — Public site base URL (used for sitemap & canonical links)
- `DATABASE_URL` — Neon PostgreSQL connection string (for external PostgreSQL migration)
- `ADMIN_BOOTSTRAP_PASSCODE` — Optional server-side admin override passcode
- `EMAIL_PROVIDER` (`none` | `smtp` | `resend`), `EMAIL_FROM`, `EMAIL_DEFAULT_TO`
- `RESEND_API_KEY` or `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`
- `CLOUDINARY_*` or `S3_*` — Optional external media storage credentials

## Neon PostgreSQL Migration (External Production Deployment)
This preview runs with an atomic server-side store (`data/mrc-db.json`) so every feature works immediately without external database credentials (Cloud SQL was declined for this workspace). When deploying against Neon PostgreSQL:
```bash
psql "$DATABASE_URL" -f database/schema.sql
psql "$DATABASE_URL" -f database/seed.sql
```

## Outstanding External Dependencies (Not Yet Configured)
- **Neon PostgreSQL**: Provide `DATABASE_URL` and connect the repository adapter when ready for hosted relational storage.
- **Email Provider (SMTP / Resend)**: Until `SMTP_HOST` or `RESEND_API_KEY` is supplied, outgoing notifications are honestly stored as `QUEUED` in the CMS Email Outbox and can be retried after configuring credentials.
- **External Media Storage (Cloudinary / S3)**: Uploads currently persist safely under `data/uploads/` on the server; connect Cloudinary/S3 for multi-instance cloud hosting.
- **Official Brand Assets & Verified Specs**: Replace illustrative generated photography, add official logo artwork, product model numbers, technical specifications, and PDF datasheets directly in `/admin`.
