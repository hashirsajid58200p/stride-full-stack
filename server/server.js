const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const cloudinary = require("cloudinary").v2;
const { Resend } = require("resend");

// Initialize environment variables BEFORE importing routes/configs
dotenv.config();

const supabaseAdmin = require("./config/supabaseAdmin");
const { requireAuth, requireAdmin } = require("./middleware/auth");
const { globalApiLimiter, submissionLimiter, webhookLimiter } = require("./middleware/rateLimiters");

const resend = new Resend(process.env.RESEND_API_KEY);

const authRoutes = require("./routes/authRoutes");
const paymentRoutes = require("./routes/paymentRoutes");
const currencyRoutes = require("./routes/currencyRoutes");
const aiRoutes = require("./routes/aiRoutes");
const productRoutes = require("./routes/productRoutes");
const adminRoutes = require("./routes/adminRoutes");
const offerRoutes = require("./routes/offerRoutes");
const sitemapRoutes = require("./routes/sitemapRoutes");
const uploadRoutes = require("./routes/uploadRoutes");
const supportRoutes = require("./routes/supportRoutes");
const paymentController = require("./controllers/paymentController");

const app = express();
app.set("trust proxy", process.env.TRUST_PROXY ? Number(process.env.TRUST_PROXY) || 1 : 1);

const isProduction = process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";

// Security headers (Helmet-equivalent hardening for Express API)
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-DNS-Prefetch-Control", "off");
  res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
  res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
  if (isProduction) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});

// Strict CORS allowlist
const allowedOrigins = (
  process.env.ALLOWED_ORIGINS ||
  "http://localhost:5173,http://localhost:5000,https://stride-full-stack.vercel.app"
)
  .split(",")
  .map((o) => o.trim());

const corsOptions = {
  origin: function (origin, callback) {
    if (!origin || allowedOrigins.indexOf(origin) !== -1) {
      callback(null, true);
    } else {
      callback(new Error("Blocked by CORS policy"));
    }
  },
  credentials: true,
};

// Stripe webhook requires raw body for signature verification (rate-limited by IP)
app.post(
  "/api/payments/webhook",
  webhookLimiter,
  express.raw({ type: "application/json" }),
  paymentController.handleStripeWebhook
);

// In production, require explicit Origin (or Bearer auth / same-origin fetch metadata) on mutating routes
app.use((req, res, next) => {
  if (!isProduction) return next();
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return next();
  const hasOrigin = Boolean(req.headers.origin);
  const hasBearer = Boolean(req.headers.authorization?.startsWith("Bearer "));
  const isSameOriginFetch = req.headers["sec-fetch-site"] === "same-origin";
  if (!hasOrigin && !hasBearer && !isSameOriginFetch) {
    return res.status(403).json({ error: "Origin header required" });
  }
  next();
});

// Global middleware (scope larger JSON limits only to upload, admin, and voice-support routes)
app.use(cors(corsOptions));
app.use(["/api/uploads", "/api/admin"], express.json({ limit: "6mb" }));
app.use("/api/support", express.json({ limit: "4mb" }));
app.use(express.json({ limit: "512kb" }));
// Express 5 leaves req.body undefined for empty/non-JSON payloads; normalize to {} cleanly
app.use((req, _res, next) => {
  if (req.body === undefined) req.body = {};
  next();
});
app.use("/api", globalApiLimiter);

// Configure Cloudinary globally
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// Mount API Routes
app.use("/api/auth", authRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/currency", currencyRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/products", productRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/offers", offerRoutes);
app.use("/api/uploads", uploadRoutes);
app.use("/api/support", supportRoutes);
app.use("/sitemap.xml", globalApiLimiter, sitemapRoutes);

// HTML escaping helper for email / contact form
const escapeHtml = (str) => {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
};

// Rate-limited Newsletter Subscription
app.post("/api/newsletter/subscribe", submissionLimiter, async (req, res) => {
  const { email } = req.body;
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!email || !emailRegex.test(email)) {
    return res.status(400).json({ error: "Valid email address is required" });
  }

  try {
    const { error } = await resend.contacts.create({ email: email.toLowerCase().trim(), unsubscribed: false });
    if (error) return res.status(500).json({ error: "Failed to subscribe email" });
    res.status(200).json({ success: true, message: "Successfully subscribed!" });
  } catch (err) {
    res.status(500).json({ error: "Failed to subscribe." });
  }
});

// Rate-limited & HTML Sanitized Contact Form
app.post("/api/contact", submissionLimiter, async (req, res) => {
  const { name, email, phone, message } = req.body;
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!name || !email || !message) {
    return res.status(400).json({ error: "Name, email, and message are required" });
  }

  if (!emailRegex.test(email)) {
    return res.status(400).json({ error: "Invalid email address format" });
  }

  const safeName = escapeHtml(String(name).trim().slice(0, 100));
  const safeEmail = escapeHtml(String(email).trim().slice(0, 120));
  const safePhone = escapeHtml(String(phone || "").trim().slice(0, 30));
  const safeMessage = escapeHtml(String(message).trim().slice(0, 2000));

  try {
    const contactReceiver = process.env.CONTACT_RECEIVER_EMAIL || "hs58200d@gmail.com";
    const { error } = await resend.emails.send({
      from: "Stride Support <onboarding@resend.dev>",
      to: [contactReceiver],
      subject: `New Contact Submission from ${safeName}`,
      html: `
        <h2>New Stride Contact Submission</h2>
        <p><strong>Name:</strong> ${safeName}</p>
        <p><strong>Email:</strong> ${safeEmail}</p>
        <p><strong>Phone:</strong> ${safePhone || "N/A"}</p>
        <p><strong>Message:</strong></p>
        <blockquote style="background:#f4f4f5;padding:12px;border-left:4px solid #ff6b00;">${safeMessage}</blockquote>
      `,
    });

    if (error) {
      console.error("[Resend Contact Error]:", error);
      return res.status(500).json({ error: "Failed to deliver contact message" });
    }

    res.status(200).json({ success: true, message: "Message sent successfully" });
  } catch (err) {
    console.error("[Contact API Error]:", err.message);
    res.status(500).json({ error: "Failed to process contact submission" });
  }
});

// Process Liveness Health Check (ALB & Container Orchestration)
app.get(["/healthz", "/api/healthz"], (req, res) => {
  if (isProduction) {
    return res.status(200).json({ status: "ok" });
  }
  res.status(200).json({
    status: "ok",
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

// Deep System Health Check (Database & Dependencies)
app.get("/api/health", async (req, res) => {
  try {
    const { error } = await supabaseAdmin.from("products").select("id").limit(1);
    if (error) throw error;
    res.status(200).json({ status: "active" });
  } catch (error) {
    res.status(500).json({ status: "error" });
  }
});

// Authenticated Cloudinary Image Deletion (uses requireAdmin for non-avatar assets)
app.post("/api/images/delete", requireAuth, async (req, res, next) => {
  const rawPublicId = req.body?.public_id;
  if (!rawPublicId || typeof rawPublicId !== "string" || rawPublicId.includes("..")) {
    return res.status(400).json({ error: "Valid public_id is required" });
  }
  const public_id = rawPublicId.trim();

  const isOwnAvatar =
    req.user &&
    (public_id.startsWith(`stride/avatars/${req.user.uid}/`) ||
      public_id.startsWith(`avatars/${req.user.uid}/`));

  if (!isOwnAvatar) {
    return requireAdmin(req, res, next);
  }
  return next();
}, async (req, res) => {
  const public_id = String(req.body.public_id).trim();
  try {
    const result = await cloudinary.uploader.destroy(public_id, { invalidate: true });
    res.status(200).json({ message: "Deleted", result });
  } catch (error) {
    console.error("[Cloudinary Delete Error]:", error.message);
    res.status(500).json({ error: "Failed to delete image" });
  }
});

app.get("/", (req, res) => {
  res.send("Stride Server Running...");
});

// Safe JSON error handler (prevents Express HTML stack trace responses on CORS/malformed JSON)
app.use((err, req, res, _next) => {
  if (err?.message === "Blocked by CORS policy") {
    return res.status(403).json({ error: "Blocked by CORS policy" });
  }
  const status = err?.status || err?.statusCode || 500;
  console.error("[Express Error Handler]:", err?.message || err);
  return res.status(status).json({
    error: status >= 500 ? "Internal server error" : (err?.message || "Request error"),
  });
});

const PORT = process.env.PORT || 5000;
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Stride Server running on http://localhost:${PORT}`);
  });
}

module.exports = app;
