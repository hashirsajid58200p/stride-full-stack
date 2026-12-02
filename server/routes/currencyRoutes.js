// server/routes/currencyRoutes.js
const express = require("express");
const router = express.Router();
const currencyController = require("../controllers/currencyController");
const { currencyLimiter } = require("../middleware/rateLimiters");

// Handles GET requests to /api/currency
router.get("/", currencyLimiter, currencyController.getExchangeRate);

// Detect user IP and currency from server-side to avoid CORS
router.get("/detect-ip", currencyLimiter, currencyController.detectIp);

module.exports = router;
