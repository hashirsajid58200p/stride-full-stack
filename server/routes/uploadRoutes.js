// server/routes/uploadRoutes.js
const express = require("express");
const router = express.Router();
const uploadController = require("../controllers/uploadController");
const { requireAuth } = require("../middleware/auth");
const { uploadLimiter } = require("../middleware/rateLimiters");

router.post("/image", requireAuth, uploadLimiter, uploadController.uploadImage);

module.exports = router;
