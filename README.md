# Stride — Full-Stack Footwear E-Commerce & AI Retail Studio

> A production-grade, full-stack footwear e-commerce platform built with **React 19**, **Express 5**, **Supabase PostgreSQL (`pgvector`)**, **Firebase Auth**, **Stripe**, **Cloudinary**, **Cloudflare FLUX AI**, and an embedded **Aptus AI** support assistant.

[![Live Demo](https://img.shields.io/badge/Live%20App-stride--full--stack.vercel.app-ff6b00?style=flat-square&logo=vercel&logoColor=white)](https://stride-full-stack.vercel.app/)
[![CI Pipeline](https://github.com/hashirsajid58200p/stride-full-stack/actions/workflows/ci.yml/badge.svg)](https://github.com/hashirsajid58200p/stride-full-stack/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](./LICENSE)
[![GitHub Release](https://img.shields.io/github/v/release/hashirsajid58200p/stride-full-stack?style=flat-square)](https://github.com/hashirsajid58200p/stride-full-stack/releases)
[![React 19](https://img.shields.io/badge/React-19.2-61dafb?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Express 5](https://img.shields.io/badge/Express-5.2-111827?style=flat-square&logo=express&logoColor=white)](https://expressjs.com/)
[![Supabase pgvector](https://img.shields.io/badge/Supabase-PostgreSQL%20%2B%20pgvector-3ecf8e?style=flat-square&logo=supabase&logoColor=white)](https://supabase.com/)

**Live App:** [https://stride-full-stack.vercel.app/](https://stride-full-stack.vercel.app/)

---

## Visual Previews

| Storefront Home | Product Catalog & Semantic Search |
| :---: | :---: |
| <img src="previews/home.png" alt="Stride Home Page" width="420" /> | <img src="previews/products.png" alt="Stride Product Collection" width="420" /> |

| Super Admin Analytics & Inventory | Customer Dashboard & Orders |
| :---: | :---: |
| <img src="previews/admin.png" alt="Stride Admin Dashboard" width="420" /> | <img src="previews/user.png" alt="Stride User Dashboard" width="420" /> |

---

## Architecture Overview

```mermaid
flowchart LR
    Client["React 19 + Vite 8 SPA<br/>(Storefront, Admin, User Dashboard,<br/>Aptus AI Widget, Firebase Auth)"]
    Edge["Vercel Edge CDN / Nginx<br/>(CSP, Cache Headers, SPA Routing)"]
    API["Express 5 REST API<br/>(server/server.js + Rate Limiters +<br/>Firebase Admin JWT/Claims Guard)"]
    DB[("Supabase PostgreSQL<br/>+ pgvector (RLS)")]
    Cache[("Redis Cache<br/>(Search, Currency, Weather)")]
    Stripe["Stripe Checkout<br/>& Raw Webhooks"]
    Media["Cloudinary CDN &<br/>Cloudflare FLUX.1-schnell"]
    AWS["Enterprise AWS IaC<br/>(Terraform VPC, ALB, ASG, ECR)"]

    Client <-->|"HTTPS Static Assets"| Edge
    Client <-->|"REST JSON (/api/*)"| API
    Client -->|"RLS Read Queries"| DB
    API --> DB
    API --> Cache
    API <--> Stripe
    API <--> Media
    API -.->|"Docker + OIDC Deploy"| AWS
```

---

## Core Features

### Shopping & Localization
- **Minimalist Storefront & Variant Gallery:** Responsive storefront with light/dark theme toggle, WebP/compressed media assets, color-swatch variant switchers, size matrices (sizes `7–12`), and image zoom.
- **IP-Aware Multi-Currency Conversion:** Detects visitor region via `/api/currency/detect-ip` and converts prices live (`USD`, `EUR`, `GBP`, `PKR`, etc.) with Redis-backed exchange rate caching.
- **Hardened Checkout & Coupons:** Persistent local cart, `/api/offers/validate` coupon & flash-sale validation, and Stripe Checkout sessions (`/api/payments/create-checkout-session`) backed by raw-body webhook signature verification (`/api/payments/webhook`).

### Cognitive & AI Capabilities
- **Semantic Product Search (`pgvector`):** Resolves natural-language footwear queries via `/api/products/search-semantic` using Google `text-embedding-004` with local `@xenova/transformers` embedding fallbacks and cosine similarity.
- **Aptus AI Customer Support:** Embedded `aptus-ai-chatbot-widget` backed by authenticated session provisioning (`/api/support/session`) with sizing/shipping knowledge and live agent handover.
- **Studio Product Photography Generator:** Admin-only `/api/ai/generate-product-image` endpoint renders colorway studio shots via Cloudflare Workers AI (`@cf/black-forest-labs/flux-1-schnell`) with signed Cloudinary persistence.
- **Smart Logistics Tracking:** `/api/ai/track-order` combines live weather conditions and order status into concise delivery commentary via Groq LLM.

### Authentication, User & Super Admin Dashboards
- **Firebase Auth + Custom Claims:** Email/password & OAuth login, password reset, account deletion, and backend token/claim validation (`requireAuth`, `requireAdmin`, `set-admin-claim.js`).
- **Customer Dashboard:** Order tracking, cloud-synced wishlist, product reviews, and downloadable order summaries (`orderExportUtils.js`).
- **Super Admin Control Panel:** Real-time Chart.js revenue & category stock analytics, variant product builder, bulk inventory restocker, promotional coupon/flash-sale planner, delivery option manager, and Sandbox Testing Lab.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend (`client/`)** | React 19, Vite 8, React Router v7, Styled Components, CSS Modules, Firebase Client SDK, Supabase JS, `aptus-ai-chatbot-widget`, `react-helmet-async` |
| **Backend (`server/`)** | Node.js 22, Express 5, `firebase-admin`, `@supabase/supabase-js`, Stripe SDK, Cloudinary SDK, Cloudflare Workers AI, Google Generative AI, `@xenova/transformers`, `ioredis`, Resend, `express-rate-limit` |
| **Database & Infra** | Supabase PostgreSQL + `pgvector` (RLS), Firebase Realtime DB (`database.rules.json`), Redis, Vercel, Docker (`docker-compose.yml`), Terraform (`terraform/` AWS VPC/ALB/ASG/ECR), GitHub Actions CI/CD |

---

## Project Structure

```
stride-full-stack/
├── client/                         # React 19 + Vite 8 frontend SPA
│   ├── public/                     # Static media assets, WebP avatars & SEO files
│   ├── src/
│   │   ├── components/             # Shared Layout, Admin, ECommerce & SEO components
│   │   ├── context/                # AuthRoleContext, CartContext, CurrencyContext, OfferContext
│   │   ├── hooks/                  # useUserRole
│   │   ├── pages/                  # Home, Products, ProductDetail, Checkout, AdminDashboard, UserDashboard, etc.
│   │   ├── utils/                  # apiConfig, currencyHelper, imageOptimizer, safeRedirect, theme, wishlistEngine
│   │   ├── App.jsx
│   │   ├── firebaseConfig.js
│   │   └── supabaseClient.js
│   └── package.json
├── server/                         # Node.js 22 + Express 5 REST API
│   ├── config/                     # firebaseAdmin.js, supabaseAdmin.js
│   ├── controllers/                # admin, ai, auth, currency, offer, payment, product, sitemap, upload
│   ├── middleware/                 # auth.js (requireAuth, requireAdmin, optionalAuth), rateLimiters.js
│   ├── migrations/                 # 004_enable_rls.sql, 005_security_and_schema_sync.sql
│   ├── routes/                     # Modular Express routers (/api/auth, /products, /payments, /admin, /ai, ...)
│   ├── scripts/                    # Embedding sync & set-admin-claim.js
│   ├── services/                   # embeddingService.js, redisService.js
│   ├── utils/                      # imageSafety.js, safeError.js
│   ├── Dockerfile
│   ├── server.js
│   └── package.json
├── terraform/                      # AWS Multi-AZ Infrastructure as Code (VPC, ALB, ASG, ECR, IAM, Route53)
├── .github/workflows/              # ci.yml, deploy-staging.yml, deploy-production.yml, keep-alive.yml
├── previews/                       # Storefront, catalog, admin & user dashboard screenshots
├── database.rules.json             # Firebase RTDB security rules
├── docker-compose.yml              # Multi-container local/staging stack (client, server, redis)
├── vercel.json                     # Unified Vercel routing, CSP & cache-control headers
├── LICENSE                         # MIT License
└── SECURITY.md                     # RLS, auth, webhook & vulnerability disclosure policy
```

---

## API Endpoints

| Group | Method & Path | Description |
|---|---|---|
| **Auth** | `POST /api/auth/verify` | Verifies Firebase ID tokens and returns role claims |
| **Products** | `GET /api/products`, `GET /api/products/featured` | Fetches catalog and featured footwear items |
| **Semantic Search** | `POST /api/products/search-semantic` | Queries `pgvector` embeddings via cosine similarity |
| **Reviews** | `POST /api/products/:id/reviews` | Submits authenticated product reviews |
| **Payments** | `POST /api/payments/create-checkout-session`, `GET /api/payments/my-orders`, `GET /api/payments/session/:sessionId`, `POST /api/payments/webhook` | Stripe Checkout sessions, authenticated order history, session status & signed webhook |
| **Currency** | `GET /api/currency`, `GET /api/currency/detect-ip` | Live exchange rates and IP-based currency localization |
| **Offers** | `GET /api/offers/flash-sales`, `POST /api/offers/validate` | Active flash sales and promo coupon validation |
| **AI & Media** | `POST /api/ai/track-order`, `POST /api/ai/generate-product-image` | Weather-aware tracking summary & admin FLUX studio photography |
| **Admin** | `/api/admin/*` (`products`, `inventory/bulk-update`, `offers`, `orders`, `delivery-options`, `notifications`, `upload-image-url`) | Role-gated store management (`requireAuth` + `requireAdmin`) |
| **Uploads & Support** | `POST /api/uploads/image`, `POST /api/images/delete`, `POST /api/support/session`, `POST /api/newsletter/subscribe`, `POST /api/contact` | Authenticated Cloudinary uploads/deletes, Aptus session, Resend email |
| **Health & SEO** | `GET /healthz`, `GET /api/healthz`, `GET /api/health`, `GET /sitemap.xml` | Process liveness, Supabase DB check & dynamic XML sitemap |

---

## Quick Start & Local Development

### Prerequisites
- **Node.js**: `>= 20.0.0` (server tested on `22.x`)
- **npm**

### Setup & Run
```bash
# 1. Install dependencies
cd client && npm ci
cd ../server && npm ci

# 2. Configure environment files
cp client/.env.example client/.env
cp server/.env.example server/.env

# 3. Verify lint, build & server syntax
cd client && npm run lint && npm run build
cd ../server && node --check server.js

# 4. Run locally (in separate terminals)
cd server && npm run dev
cd client && npm run dev
```

Or orchestrate `client`, `server`, and `redis` via Docker:
```bash
docker compose up --build
```

---

## Database Schema (Supabase PostgreSQL + `pgvector`)

- **`products`:** `id`, `brand`, `name`, `description`, `price`, `tags`, `main_image_url`, `embedding` (`vector(384/768)`), `created_at`
- **`product_colors`:** `id`, `product_id` (FK -> `products.id`), `color_name`, `image_url`
- **`product_sizes`:** `id`, `product_id` (FK -> `products.id`), `size`, `stock_quantity`
- **`orders`:** `id`, `created_at`, `full_name`, `email`, `phone`, `address`, `postal_code`, `items` (`json`), `total_amount`, `status`, `is_manual_override`
- **`delivery_options`:** `id`, `name`, `cost`, `is_free`, `time`
- **`offers`:** `id`, `type` (`coupon` / `flash`), `code`, `discount_percentage`, `target_product_id`, `valid_until`, `limit`
- **`platform_notifications`:** `id`, `type`, `title`, `message`, `related_id`, `is_read`, `created_at`
- **`reviews`:** `id`, `product_id` (FK -> `products.id`), `user_id`, `user_name`, `rating`, `text`, `created_at`

---

## DevOps, Security & License

- **Live Deployment (Vercel):** Configured via [`vercel.json`](vercel.json) with strict CSP headers, immutable asset caching, and Express serverless API routing.
- **Enterprise AWS IaC (`terraform/`):** Multi-AZ VPC, ALB, ASG, ECR, IAM, and Route53 modules with manual zero-downtime deployment via [`.github/workflows/deploy-production.yml`](.github/workflows/deploy-production.yml).
- **CI Validation:** Every push/PR to `main` runs [`.github/workflows/ci.yml`](.github/workflows/ci.yml) (secret-tracking guard, client lint/build, server syntax check, and Docker image builds).
- **Security:** See [`SECURITY.md`](SECURITY.md) for Supabase RLS, Firebase Auth claims, Stripe webhook signing, and private vulnerability reporting.
- **License:** Released under the [MIT License](./LICENSE) © 2026 Hashir Sajid.
