const express = require("express");
const router = express.Router();
const aiController = require("../controllers/aiController");
const { requireAuth, requireAdmin } = require("../middleware/auth");
const { chatLimiter, aiImageLimiter } = require("../middleware/rateLimiters");

// Authenticated user order tracking (auth before limiter so keyGenerator uses UID)
router.post("/track-order", requireAuth, chatLimiter, aiController.getSmartTrackingUpdate);

// Admin-only AI product image generation (auth before limiter so keyGenerator uses UID)
router.post("/generate-product-image", requireAuth, requireAdmin, aiImageLimiter, aiController.generateProductImage);

module.exports = router;
