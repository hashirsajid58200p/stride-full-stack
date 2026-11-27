// server/controllers/productController.js
const embeddingService = require('../services/embeddingService');
const redisService = require('../services/redisService');
const supabaseAdmin = require('../config/supabaseAdmin');
const { sendError } = require('../utils/safeError');

/**
 * Semantic Search using Gemini Embeddings + pgvector + Redis Cache
 */
const vectorSearch = async (req, res) => {
    try {
        const { query } = req.body;
        if (!query || typeof query !== 'string') {
            return res.status(400).json({ error: "Search query required" });
        }

        const normalizedQuery = query.trim().toLowerCase().slice(0, 100);
        const cacheKey = `search:semantic:${Buffer.from(normalizedQuery).toString('base64')}`;

        // 1. Try Redis cache first
        const cachedResults = await redisService.get(cacheKey);
        if (cachedResults !== null) {
            return res.status(200).json(cachedResults);
        }

        // 2. Generate embedding for the search query; gracefully fall back to SQL keyword search if unavailable
        let results = null;
        try {
            const embedding = await embeddingService.generateEmbedding(normalizedQuery);
            if (embedding) {
                const { data: rpcResults, error: rpcError } = await supabaseAdmin.rpc('match_products', {
                    query_embedding: embedding,
                    match_threshold: 0.3,
                    match_count: 10
                });
                if (!rpcError && Array.isArray(rpcResults)) {
                    results = rpcResults;
                }
            }
        } catch (embErr) {
            console.warn("[Vector Search Fallback]:", embErr.message);
        }

        if (results === null) {
            const cleanTerm = normalizedQuery.replace(/[,%()]/g, " ").trim();
            const { data: keywordResults, error: kwError } = await supabaseAdmin
                .from('products')
                .select('id, name, brand, description, price, tags, main_image_url')
                .or(`name.ilike.%${cleanTerm}%,brand.ilike.%${cleanTerm}%,description.ilike.%${cleanTerm}%,tags.ilike.%${cleanTerm}%`)
                .limit(10);

            if (kwError) throw kwError;
            results = keywordResults || [];
        }

        // Cache search results for 10 minutes
        await redisService.set(cacheKey, results, 600);

        res.status(200).json(results);
    } catch (error) {
        return sendError(res, 500, "Vector search failed", error);
    }
};

/**
 * Synchronize a specific product's embedding
 * Protected by requireAuth, requireAdmin
 */
const syncProductEmbedding = async (req, res) => {
    try {
        const { id } = req.params;
        if (!id) return res.status(400).json({ error: "Product ID is required" });

        // 1. Fetch current product data
        const { data: product, error: fetchError } = await supabaseAdmin
            .from('products')
            .select('*')
            .eq('id', id)
            .maybeSingle();

        if (fetchError || !product) {
            return res.status(404).json({ error: "Product not found" });
        }

        // 2. Generate new embedding
        const text = embeddingService.prepareProductText(product);
        const embedding = await embeddingService.generateEmbedding(text);

        // 3. Update DB
        const { error: updateError } = await supabaseAdmin
            .from('products')
            .update({ embedding })
            .eq('id', id);

        if (updateError) throw updateError;

        // Clear semantic search cache when products change
        await redisService.delPattern('search:semantic:*');

        res.status(200).json({ success: true, message: "Embedding synchronized" });
    } catch (error) {
        return sendError(res, 500, "Sync embedding failed", error);
    }
};

/**
 * Create an authenticated product review (replaces direct anon DB inserts)
 */
const createReview = async (req, res) => {
    try {
        const { id } = req.params;
        const { rating, review_text, user_name } = req.body;

        if (!id) {
            return res.status(400).json({ error: "Product ID is required" });
        }

        const parsedRating = parseInt(rating, 10);
        if (Number.isNaN(parsedRating) || parsedRating < 1 || parsedRating > 5) {
            return res.status(400).json({ error: "Rating must be between 1 and 5" });
        }

        const cleanText = typeof review_text === 'string' ? review_text.trim().slice(0, 2000) : '';
        if (!cleanText) {
            return res.status(400).json({ error: "Review text is required" });
        }

        const { data: product, error: prodError } = await supabaseAdmin
            .from('products')
            .select('id')
            .eq('id', id)
            .maybeSingle();

        if (prodError || !product) {
            return res.status(404).json({ error: "Product not found" });
        }

        const displayName =
            req.user?.name ||
            (typeof user_name === 'string' && user_name.trim()) ||
            "Verified Buyer";

        const { data, error } = await supabaseAdmin
            .from('reviews')
            .insert([
                {
                    product_id: id,
                    user_id: req.user.uid,
                    user_name: displayName.slice(0, 100),
                    user_photo_url: req.user?.picture || null,
                    rating: parsedRating,
                    review_text: cleanText,
                    created_at: new Date().toISOString(),
                },
            ])
            .select()
            .single();

        if (error) throw error;

        return res.status(201).json({ success: true, review: data });
    } catch (error) {
        return sendError(res, 500, "Failed to submit review", error);
    }
};

module.exports = { vectorSearch, syncProductEmbedding, createReview };
