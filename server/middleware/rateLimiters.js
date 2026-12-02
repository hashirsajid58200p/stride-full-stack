// server/middleware/rateLimiters.js
const { rateLimit, ipKeyGenerator } = require("express-rate-limit");

/**
 * Key generator: prefers authenticated user UID over IP address
 */
const customKeyGenerator = (req) => {
  if (req.user?.uid) return req.user.uid;
  return ipKeyGenerator(req);
};

// Global API Limiter: 150 requests per 15 minutes
const globalApiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 150,
  keyGenerator: customKeyGenerator,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { keyGeneratorIpFallback: false },
  message: { error: "Too many requests. Please try again later." },
});

// Checkout Session Limiter: 10 requests per minute
const checkoutLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  keyGenerator: customKeyGenerator,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { keyGeneratorIpFallback: false },
  message: { error: "Too many checkout requests. Please wait a moment." },
});

// AI & Groq Chat Limiter: 20 requests per minute
const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  keyGenerator: customKeyGenerator,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { keyGeneratorIpFallback: false },
  message: { error: "AI assistant rate limit reached. Please wait a moment." },
});

// AI Image Generation Limiter: 6 requests per minute
const aiImageLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 6,
  keyGenerator: customKeyGenerator,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { keyGeneratorIpFallback: false },
  message: { error: "AI generation rate limit reached. Please wait before creating more images." },
});

// Semantic Search Limiter: 30/min authenticated, 12/min unauthenticated
const semanticSearchLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: (req) => (req.user?.uid ? 30 : 12),
  keyGenerator: customKeyGenerator,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { keyGeneratorIpFallback: false },
  message: { error: "Search rate limit reached. Please slow down." },
});

// Coupon / Offer Validation Limiter: 10 requests per minute per IP
const offerValidateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  keyGenerator: (req) => ipKeyGenerator(req),
  standardHeaders: true,
  legacyHeaders: false,
  validate: { keyGeneratorIpFallback: false },
  message: { error: "Too many promo code attempts. Please try again in a minute." },
});

// Currency & Geo-IP Limiter: 30 requests per minute per IP
const currencyLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  keyGenerator: (req) => ipKeyGenerator(req),
  standardHeaders: true,
  legacyHeaders: false,
  validate: { keyGeneratorIpFallback: false },
  message: { error: "Too many currency requests. Please try again shortly." },
});

// Contact & Newsletter Limiter: 5 requests per minute
const submissionLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  keyGenerator: customKeyGenerator,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { keyGeneratorIpFallback: false },
  message: { error: "Form submission rate limit reached. Please try again in a minute." },
});

// Auth Verification Limiter: 30 requests per 15 minutes
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  keyGenerator: customKeyGenerator,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { keyGeneratorIpFallback: false },
  message: { error: "Too many authentication attempts. Please try again later." },
});

// Stripe Webhook Limiter: 120 requests per minute per IP
const webhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  keyGenerator: (req) => ipKeyGenerator(req),
  standardHeaders: true,
  legacyHeaders: false,
  validate: { keyGeneratorIpFallback: false },
  message: { error: "Too many webhook requests." },
});

// Authenticated Image Upload Limiter: 20 requests per minute
const uploadLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  keyGenerator: customKeyGenerator,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { keyGeneratorIpFallback: false },
  message: { error: "Upload rate limit reached. Please wait a moment." },
});

// Support Widget Proxy Limiter: 60 requests per minute
const supportLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  keyGenerator: customKeyGenerator,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { keyGeneratorIpFallback: false },
  message: { error: "Support chat rate limit reached. Please wait a moment." },
});

module.exports = {
  globalApiLimiter,
  checkoutLimiter,
  chatLimiter,
  aiImageLimiter,
  semanticSearchLimiter,
  offerValidateLimiter,
  currencyLimiter,
  submissionLimiter,
  authLimiter,
  webhookLimiter,
  uploadLimiter,
  supportLimiter,
};
