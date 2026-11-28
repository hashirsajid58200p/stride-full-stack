// server/routes/offerRoutes.js
const express = require("express");
const router = express.Router();
const offerController = require("../controllers/offerController");
const { semanticSearchLimiter } = require("../middleware/rateLimiters");

router.get("/flash-sales", offerController.getActiveFlashSales);
router.post("/validate", semanticSearchLimiter, offerController.validateCoupon);

module.exports = router;
