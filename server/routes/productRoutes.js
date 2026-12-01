const express = require('express');
const router = express.Router();
const { vectorSearch, createReview } = require('../controllers/productController');
const { requireAuth } = require('../middleware/auth');
const { semanticSearchLimiter, submissionLimiter } = require('../middleware/rateLimiters');

// Rate-limited public semantic vector search
router.post('/search-semantic', semanticSearchLimiter, vectorSearch);

// Authenticated product review submission
router.post('/:id/reviews', requireAuth, submissionLimiter, createReview);

module.exports = router;
