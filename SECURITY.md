# Security Policy

## Architecture & Security Controls

Stride implements defense-in-depth across its React frontend, Express 5 API, Supabase PostgreSQL database, and Firebase authentication layer:

- **Authentication & Role Enforcement (`server/middleware/auth.js`):** Firebase ID tokens are verified server-side via `firebase-admin` (`requireAuth`, `requireAdmin`). Admin roles rely on custom Firebase claims (`node server/scripts/set-admin-claim.js`) rather than client-controlled state.
- **Database Row-Level Security (`server/migrations/004_enable_rls.sql`, `005_security_and_schema_sync.sql`):** Supabase PostgreSQL tables (`products`, `product_colors`, `product_sizes`, `delivery_options`, `offers`, `reviews`, `orders`, `platform_notifications`, `chat_messages`) enforce strict RLS policies while mutations route through authenticated backend endpoints using the service role.
- **Transport, CORS & Origin Protection (`server/server.js` + `vercel.json`):** Production responses set CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options`, `Referrer-Policy`, and HSTS headers. Mutating API requests enforce an explicit `ALLOWED_ORIGINS` CORS allowlist and rate limiters (`globalApiLimiter`, `submissionLimiter`, `webhookLimiter`).
- **Signed Payments & Media Uploads:** Stripe checkout webhooks (`/api/payments/webhook`) verify raw request signatures (`express.raw`). Image uploads route through authenticated backend Cloudinary endpoints (`/api/uploads/*`, `/api/admin/*`) rather than unsigned presets.
- **Secrets Hygiene:** `.env*`, `serviceAccountKey.json`, and `*.pem` files are gitignored and guarded by CI (`ci.yml` secret-tracking check).

## Reporting a Vulnerability

If you discover a security vulnerability in Stride:

1. **Do not** disclose exploit details in a public GitHub issue.
2. Report privately via GitHub Security Advisories (`Security` → `Advisories` → `New draft security advisory` on `hashirsajid58200p/stride-full-stack`).
3. Include affected routes/files, reproduction steps, and potential impact so it can be remediated promptly.
