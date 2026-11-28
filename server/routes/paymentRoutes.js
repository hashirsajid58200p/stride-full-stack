// server/routes/paymentRoutes.js
const express = require("express");
const router = express.Router();
const paymentController = require("../controllers/paymentController");
const { checkoutLimiter } = require("../middleware/rateLimiters");
const { requireAuth, optionalAuth } = require("../middleware/auth");

// Create checkout session with optional auth UID binding, rate limiting, and server-side price/stock validation
router.post(
  "/create-checkout-session",
  optionalAuth,
  checkoutLimiter,
  paymentController.createCheckoutSession
);

// Fetch authenticated user's own orders
router.get(
  "/my-orders",
  requireAuth,
  paymentController.getMyOrders
);

// Get authoritative order / session confirmation status (rate-limited, PII masked unless authenticated owner/admin)
router.get(
  "/session/:sessionId",
  optionalAuth,
  checkoutLimiter,
  paymentController.getSessionStatus
);

module.exports = router;
