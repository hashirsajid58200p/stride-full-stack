// server/routes/offerRoutes.js
const express = require("express");
const router = express.Router();
const offerController = require("../controllers/offerController");
const { offerValidateLimiter } = require("../middleware/rateLimiters");

router.get("/flash-sales", offerController.getActiveFlashSales);
router.post("/validate", offerValidateLimiter, offerController.validateCoupon);

module.exports = router;
