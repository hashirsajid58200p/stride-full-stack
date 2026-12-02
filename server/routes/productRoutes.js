const express = require('express');
const router = express.Router();
const {
  getProducts,
  getFeaturedProducts,
  vectorSearch,
  createReview,
} = require('../controllers/productController');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const { semanticSearchLimiter, submissionLimiter } = require('../middleware/rateLimiters');

// Paginated & filtered public product listing
router.get('/', getProducts);
router.get('/featured', getFeaturedProducts);

// Rate-limited public semantic vector search (lower budget for unauthenticated callers)
router.post('/search-semantic', optionalAuth, semanticSearchLimiter, vectorSearch);

// Authenticated product review submission
router.post('/:id/reviews', requireAuth, submissionLimiter, createReview);

module.exports = router;
