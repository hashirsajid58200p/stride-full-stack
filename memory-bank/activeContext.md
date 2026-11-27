# Active Context: Production Deployment & Architecture Blueprint

## Current Focus & Live Production Status
- **LIVE Production Deployment (100% Free - Vercel Edge)**:
  - Frontend & Serverless API: [https://stride-full-stack.vercel.app/](https://stride-full-stack.vercel.app/)
  - Database: PostgreSQL with Row-Level Security on Supabase
  - Media & Avatars: Cloudinary CDN (all assets verified 200 OK)
  - Cost: **$0.00 / month (Zero Billing Overhead)**
  - Health Verification:
    - `/api/healthz` -> 200 OK (Process Liveness)
    - `/api/health` -> 200 OK (Deep Database Connectivity)

## Automated CI/CD & Enterprise Cloud Architecture
- **Continuous Integration (`.github/workflows/ci.yml`)**:
  - Automated client build & linting, server syntax check, and client/server Docker container build validation (`push: false`) on every commit to `main` and `staging`.
  - Runs 100% free on GitHub runners with no external cloud secrets required, ensuring a green repository badge.
- **Enterprise AWS Modular IaC (`terraform/`)**:
  - Modular Terraform code for VPC (multi-AZ), Security Groups, ALB, Auto Scaling Groups (ASG) with CPU target tracking, ECR repositories, and IAM least-privilege roles.
- **On-Demand Zero-Downtime AWS ASG Refresh (`deploy-production.yml`, `deploy-staging.yml`)**:
  - Maintained as manual `workflow_dispatch` pipelines ready for enterprise AWS deployment whenever OIDC IAM role secrets are provisioned.

## Recent Updates & Cloud Asset Management
- **Aptus AI Chatbot & Legacy Chat Cleanup**:
  - Replaced legacy SSE Groq chatbot (`/api/chat`) and Socket.io admin `LiveChat` with `aptus-ai-chatbot-widget` in `client/src/components/Layout/Support/Support.jsx`.
  - Added automatic session recovery in `Support.jsx` so stale non-`"active"` `aptus_visitor_id` keys rotate cleanly.
- **Cloudflare Workers AI Studio Image Generation**:
  - Migrated `/api/ai/generate-product-image` (`server/controllers/aiController.js`) from retired Pollinations to Cloudflare Workers AI (`@cf/black-forest-labs/flux-1-schnell`) with Stride's concrete-pedestal studio prompt.
  - Removed `LiveChat`, `socket.io`, `chatRoutes.js`, `chatController.js`, and obsolete audit docs (`ROUND_2_CHANGES.md`, `SECURITY_FIXES.md`).
- **Cloudinary Storage Optimization**:
  - All avatars organized under canonical `stride/avatars/` (canonical 3D clay avatars restored and linked in `client/src/utils/avatars.js`).
  - `/api/ai/generate-product-image` returns base64 preview URLs directly without uploading to Cloudinary upon generation; assets persist to Cloudinary (`stride/products`) only when saved.
- **Multi-System Product Deletion**:
  - Product deletion via admin controller automatically purges associated images from Cloudinary while simultaneously removing records from Supabase and cache from Redis.
- **Notion Project Secrets Vault Backup**:
  - Full environment files (`client/.env`, `server/.env`), Firebase Admin SDK key (`serviceAccountKey.json`), Supabase, Stripe, Groq, Redis credentials, and AWS EC2 SSH key (`stride-key.pem`) saved to Notion under `Project Secrets` -> `Stride` prior to local cleanup.
