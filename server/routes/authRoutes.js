const express = require("express");
const router = express.Router();
const authController = require("../controllers/authController");
const { authLimiter } = require("../middleware/rateLimiters");

// This defines the POST request to /api/auth/verify
router.post("/verify", authLimiter, authController.verifyToken);

module.exports = router;
