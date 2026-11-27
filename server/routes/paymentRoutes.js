// server/routes/paymentRoutes.js
const express = require("express");
const router = express.Router();
const paymentController = require("../controllers/paymentController");
const { checkoutLimiter } = require("../middleware/rateLimiters");
const { requireAuth } = require("../middleware/auth");

// Create checkout session with rate limiting and server-side price validation
router.post(
  "/create-checkout-session",
  checkoutLimiter,
  paymentController.createCheckoutSession
);

// Fetch authenticated user's own orders
router.get(
  "/my-orders",
  requireAuth,
  paymentController.getMyOrders
);

// Get authoritative order / session confirmation status
router.get(
  "/session/:sessionId",
  paymentController.getSessionStatus
);

// Stripe webhook
router.post(
  "/webhook",
  paymentController.handleStripeWebhook
);

module.exports = router;
