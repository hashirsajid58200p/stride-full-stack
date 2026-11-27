const express = require('express');
const router = express.Router();
const { vectorSearch, syncProductEmbedding, createReview } = require('../controllers/productController');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { semanticSearchLimiter, submissionLimiter } = require('../middleware/rateLimiters');

// Rate-limited public semantic vector search
router.post('/search-semantic', semanticSearchLimiter, vectorSearch);

// Authenticated product review submission
router.post('/:id/reviews', requireAuth, submissionLimiter, createReview);

// Admin-only embedding regeneration
router.post('/sync-embedding/:id', requireAuth, requireAdmin, syncProductEmbedding);

module.exports = router;
