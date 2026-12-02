## 👟 Stride — Full Stack Footwear E-Commerce

Stride is a production-grade full-stack footwear e-commerce platform featuring semantic vector search, multi-currency localization, automated studio product photography, Stripe checkout, and an embedded Aptus AI support assistant with live agent handover. The platform delivers a fast shopping experience with a minimalist design aesthetic and responsive interface across devices. 

## 🌐 Live Demo

🔗 [View Stride](https://stride-full-stack.vercel.app/)

## 👀 Previews

### 🏠 Home Page
![Home Page](previews/home.png)

### 🛍️ Product Page
![Product Page](previews/products.png)

### 🛡️ Admin Dashboard
![Admin Dashboard](previews/admin.png)

### 👤 User Dashboard
![User Dashboard](previews/user.png)

## ✨ Features

### 🛍️ Shopping Experience
- **Responsive Layout**: Designed from modern UI mockups with fluid Vanilla CSS, light/dark layout toggles, custom interactive scroll controls, and skeleton animation states.
- **Dynamic Product Detail Page**: Implements color-block swatch variants, size matrix grids, and image zoom panels.
- **Multi-Currency Localizer**: Recognizes client location by IP addresses to execute dynamic currency conversion (supporting USD, EUR, GBP, PKR, etc.) using live exchange rates.
- **Custom Checkout Journey**: Persists shopping cart state locally, validates valid coupons and active flash discounts, and processes payments via Stripe checkout elements.

### 🧠 Cognitive & AI Capabilities
- **Semantic Product Search**: Resolves natural-language search queries using high-dimensional vector embeddings (`text-embedding-004` / local Xenova fallbacks) via `pgvector` cosine distance similarity.
- **Aptus AI Customer Support**: Embedded `aptus-ai-chatbot-widget` trained on Stride's catalog, sizing, shipping, and policy knowledge base with voice STT and live support handover.
- **Studio Product Photography Generator**: Generates colorway studio photography on concrete pedestals via Cloudflare Workers AI (`@cf/black-forest-labs/flux-1-schnell`) with deferred Cloudinary persistence on product save.
- **Smart Logistics Tracking API**: Queries weather conditions alongside order status to generate concise delivery commentary via Groq LLM.

### 🔐 Authentication & User Accounts
- **Firebase Authentication**: Secures signup, login, password reset, and session tracking using JWT token exchanges.
- **Customer Dashboard**: Displays past orders, provides item shipping status tracking updates, cloud-synced wishlist, and account controls (including account deletion).

### 🛡️ Super Admin Control Panel
- **Real-Time Analytics Dashboard**: Displays total store sales revenue logs (Line Charts) and item variant stock distributions (Doughnut Charts) using Chart.js.
- **Variant Product Creator**: Houses forms to map footwear metadata, render or upload colorway photos directly to Cloudinary, assign variant colors, and build size matrices.
- **Bulk Inventory Restocker**: Serves a spreadsheet interface to update quantities of sizes 7 to 12 across products simultaneously.
- **Promotional Planner**: Configures discount coupon thresholds and launches global flash sales.
- **Sandbox Testing Lab**: Allows testing flags (e.g., enable/disable checkout, support widget, reviews, and content protection modules which lock right-clicks and drag actions on images/videos).

## 🛠️ Tech Stack

### Frontend (Client)
| Technology | Purpose |
|------------|---------|
| **React 19** | Core SPA framework for building the reactive UI |
| **Vite** | Tooling and high-performance development server |
| **Vanilla CSS / CSS Modules** | Custom styles, layout variables, and responsive transitions |
| **React Router DOM v7** | Client-side routing engine |
| **Firebase Client SDK** | Secure credentials-based authentication |
| **Aptus AI Chatbot Widget** | Hosted AI assistant widget with live support integration |
| **Supabase Client SDK** | Direct database read integrations |

### Backend (Server)
| Technology | Purpose |
|------------|---------|
| **Node.js & Express** | RESTful routing, auth verification, and API middleware |
| **Firebase Admin SDK** | Backend validation for client JWT auth tokens |
| **Stripe SDK** | Secure credit card transaction sessions & webhooks |
| **Cloudinary SDK** | Automated media uploading and asset cleanup |
| **Cloudflare Workers AI** | `FLUX.1-schnell` studio product image generation |
| **Resend SDK** | Contact form routing and newsletter updates |
| **Google Generative AI / Xenova** | Vector embedding generation for semantic search |

### Database & Infrastructure
| Technology | Purpose |
|------------|---------|
| **Supabase (PostgreSQL)** | Persistent relational database engine |
| **pgvector** | Vector similarity database extension |
| **Vercel** | Unified deployment hosting (Client and Serverless APIs) |

## 📁 Project Structure

```
stride-full-stack/
├── client/                  # Vite + React frontend
│   ├── public/              # Static media assets, logos, and videos
│   ├── src/                 # React source code
│   │   ├── components/      # Shared components (Layout, UI, Admin, ECommerce)
│   │   ├── context/         # React Context files (Cart, Currency, Offer)
│   │   ├── pages/           # Client views (Home, Products, Admin/User Dashboards)
│   │   ├── utils/           # API and configurations resolver
│   │   ├── App.jsx          # Route router config
│   │   ├── firebaseConfig.js# Firebase client SDK script
│   │   ├── index.css        # Global variables and resets
│   │   └── main.jsx         # App entry point
│   ├── package.json         # Client dependencies & scripts
│   └── vite.config.js       # Vite bundler parameters
├── server/                  # Node.js + Express backend
│   ├── config/              # Server configuration (Firebase Admin SDK)
│   ├── controllers/         # Logic handlers for endpoints
│   ├── routes/              # Express API endpoint definitions
│   ├── scripts/             # Database embedding generator scripts
│   ├── services/            # Embedding generation layer (Gemini/Xenova)
│   ├── server.js            # Express server configuration
│   └── package.json         # Server dependencies & scripts
├── vercel.json              # Vercel deployment config
└── README.md                # Project documentation
```

## 🔌 API Endpoints

### Auth Routes
| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/auth/verify` | Validates Firebase client ID tokens on requests |

### Product Routes
| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/products/search-semantic` | Queries products using high-dimensional cosine similarity |
| `POST` | `/api/products/sync-embedding/:id` | Generates and updates the vector embedding for a database product |

### Payment Routes
| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/payments/create-checkout-session` | Generates secure Stripe Checkout sessions for cart items |

### Currency Routes
| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/currency` | Retrieves current exchange rates for currency mapping |
| `GET` | `/api/currency/detect-ip` | Geolocates IP to return localized currency settings |

### AI & Studio Media Routes
| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/ai/track-order` | Compiles custom weather-aware delivery commentary |
| `POST` | `/api/ai/generate-product-image` | Renders studio sneaker photography via Cloudflare Workers AI |

### Utility & Global Actions (Root Server Routes)
| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/newsletter/subscribe` | Adds email to newsletter subscription logs |
| `POST` | `/api/contact` | Sends contact form message details to admin support |
| `GET` | `/api/config` | Dynamically fetches frontend credentials configurations |
| `POST` | `/api/images/delete` | Deletes uploaded image asset from Cloudinary |
| `GET` | `/` | Checks Express API server status |

## 🗄️ Database Schema

The database uses PostgreSQL on Supabase with the `pgvector` extension enabled.

### `products` Table
- `id` — text (Primary Key) — Unique product code
- `brand` — text (Not Null) — Shoe brand name
- `name` — text (Not Null) — Footwear model name
- `description` — text — In-depth description details
- `price` — numeric (Not Null) — Cost of item in USD
- `tags` — text — Descriptors for searching/filtering
- `main_image_url` — text (Not Null) — Main image URL
- `embedding` — vector (384/768 dimensions) — Vector embedding of product details
- `created_at` — timestamp — Catalog date record creation

### `product_colors` Table
- `id` — bigint (Primary Key, Auto-increment)
- `product_id` — text (Foreign Key -> `products.id` ON DELETE CASCADE) — Associated product
- `color_name` — text (Not Null) — Shade name description
- `image_url` — text (Not Null) — Cloudinary URL for variant

### `product_sizes` Table
- `id` — bigint (Primary Key, Auto-increment)
- `product_id` — text (Foreign Key -> `products.id` ON DELETE CASCADE) — Associated product
- `size` — numeric (Not Null) — UK/US shoe size
- `stock_quantity` — integer (Not Null) — Available inventory count

### `orders` Table
- `id` — text (Primary Key) — Order reference code
- `created_at` — timestamp — Date order was processed
- `full_name` — text (Not Null) — Recipient name
- `email` — text (Not Null) — Contact email
- `phone` — text — Shipping phone number
- `address` — text (Not Null) — Shipping address
- `postal_code` — text — Zipcode details
- `items` — json (Not Null) — List array of purchased variants details
- `total_amount` — numeric (Not Null) — Final order sum in USD
- `status` — text — Order progression: 'Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'
- `is_manual_override` — boolean — Keeps admin state static without time-based automation override

### `delivery_options` Table
- `id` — text (Primary Key) — Shipping tier code
- `name` — text (Not Null) — Shipping tier name
- `cost` — numeric (Not Null) — Shipping charge in USD
- `is_free` — boolean — Free delivery criteria flag
- `time` — text — Estimated duration details

### `offers` Table
- `id` — bigint (Primary Key, Auto-increment)
- `type` — text (Not Null) — Offer tier ('coupon' or 'flash')
- `code` — text (Unique) — Promo coupon text
- `discount_percentage` — integer (Not Null) — Discount percent (1-100%)
- `target_product_id` — text (Foreign Key -> `products.id` ON DELETE CASCADE) — Scope limit
- `valid_until` — date — Promo expiration limit
- `limit` — integer — Remaining claims count

### `platform_notifications` Table
- `id` — bigint (Primary Key, Auto-increment)
- `type` — text (Not Null) — Alert category type
- `title` — text (Not Null) — Brief header
- `message` — text (Not Null) — Detailed description content
- `related_id` — text — Reference key to related product/order/offer
- `is_read` — boolean — Read state flag
- `created_at` — timestamp — Notification dispatch timestamp

### `reviews` Table
- `id` — bigint (Primary Key, Auto-increment)
- `product_id` — text (Foreign Key -> `products.id` ON DELETE CASCADE) — Associated product
- `user_id` — text (Not Null) — Firebase user ID
- `user_name` — text — Display name of user
- `rating` — integer — Star count rating (1 to 5)
- `text` — text — Written review details
- `created_at` — timestamp — Submission date

## 🏗️ DevOps & Cloud Deployment Architecture

Stride features a production-grade dual deployment and cloud architecture:

### ⚡ Live Production (Vercel + Supabase)
- **Live URL**: [https://stride-full-stack.vercel.app/](https://stride-full-stack.vercel.app/)
- **Frontend & Serverless API**: Deployed on Vercel with global Edge CDN distribution and optimized asset caching.
- **Database & Media**: PostgreSQL with Row-Level Security on Supabase, high-resolution media optimized via Cloudinary CDN.
- **Health Endpoints**: Live process liveness (`/api/healthz`) and deep system connectivity (`/api/health`).

### ☁️ Enterprise AWS Cloud Architecture (IaC)
- **Terraform Modular Infrastructure (`terraform/`)**: Full Infrastructure as Code covering Multi-AZ VPC, strict Security Groups, Application Load Balancer (ALB), Auto Scaling Groups (ASG) with CPU target tracking, and Amazon Elastic Container Registry (ECR).
- **Dockerization**: Multi-stage, non-root Node 22 Alpine backend container with dumb-init, Vite + Nginx dual-stack frontend container, and Redis container orchestration via `docker-compose.yml`.
- **Automated CI/CD**: GitHub Actions pipeline (`.github/workflows/ci.yml`) validating client builds, server syntax, and container compilation on every commit, alongside an on-demand zero-downtime rolling ASG refresh workflow (`deploy-production.yml`).

### 🔒 Pre-Launch Security & Operations Checklist
1. **Confirm Supabase RLS**: Verify in the Supabase Dashboard (Authentication → Policies / SQL Editor) that Row-Level Security is enabled on `products`, `product_colors`, `product_sizes`, `delivery_options`, `offers`, `reviews`, `orders`, `platform_notifications`, and `chat_messages` (`server/migrations/004_enable_rls.sql` and `005_security_and_schema_sync.sql`), and that no client code writes directly to `orders` or admin tables.
2. **Deploy Firebase RTDB Rules**: Deploy `database.rules.json` using Firebase CLI before launch:
   ```bash
   firebase deploy --only database
   ```
3. **Cloudinary Signed Uploads Only**: Disable or delete the unsigned `ml_default` upload preset in the Cloudinary Console so uploads only succeed through authenticated server API routes (`/api/uploads/image` and `/api/admin/upload-image-url`).
4. **Admin Bootstrap & Offboarding**: Grant admin access exclusively with `node server/scripts/set-admin-claim.js <FIREBASE_UID>`. To offboard an admin, revoke custom claims in Firebase Auth (`setCustomUserClaims(uid, { role: null })` or via Firebase Console) and remove their email from `ADMIN_EMAILS`.
5. **Firebase Auth Hardening**: Enable Firebase App Check (reCAPTCHA Enterprise / v3) in the Firebase Console and configure a stronger password policy if required beyond Firebase's 6-character minimum.
6. **Production Redis (`REDIS_URL`)**: Set `REDIS_URL` (e.g., Upstash `rediss://...`) in Vercel/production server env so semantic search, embeddings, currency rates, and weather lookups share cache across serverless lambdas.
7. **Server-Side Aptus Secret**: Set `APTUS_TOKEN` and `APTUS_API_URL` in server env (never expose as `VITE_APTUS_TOKEN`).
