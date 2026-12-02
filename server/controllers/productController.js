// server/controllers/productController.js
const embeddingService = require("../services/embeddingService");
const redisService = require("../services/redisService");
const supabaseAdmin = require("../config/supabaseAdmin");
const { sendError } = require("../utils/safeError");

const CATALOG_LIST_CACHE_KEY = "products:catalog:list";
const CATALOG_LIST_TTL_SECONDS = 120;

function stripHtmlTags(str) {
  return String(str || "").replace(/<[^>]*>/g, "").trim();
}

function toProductListItem(row) {
  const reviews = Array.isArray(row.reviews) ? row.reviews : [];
  const reviewCount = reviews.length;
  const avgRating =
    reviewCount > 0
      ? Math.round(
          reviews.reduce((sum, r) => sum + (Number(r.rating) || 0), 0) / reviewCount
        )
      : 0;
  const sizes = Array.isArray(row.product_sizes)
    ? row.product_sizes.map((s) => String(s.size))
    : [];

  return {
    id: row.id,
    brand: row.brand,
    name: row.name,
    price: row.price,
    tags: row.tags,
    main_image_url: row.main_image_url,
    created_at: row.created_at,
    avg_rating: avgRating,
    review_count: reviewCount,
    sizes,
  };
}

async function getCachedCatalogList() {
  const cached = await redisService.get(CATALOG_LIST_CACHE_KEY);
  if (Array.isArray(cached)) {
    return cached;
  }

  const { data, error } = await supabaseAdmin
    .from("products")
    .select(
      "id, brand, name, price, tags, main_image_url, created_at, product_sizes(size), reviews(rating)"
    )
    .order("created_at", { ascending: false });

  if (error) throw error;

  const list = (data || []).map(toProductListItem);
  await redisService.set(CATALOG_LIST_CACHE_KEY, list, CATALOG_LIST_TTL_SECONDS);
  return list;
}

/**
 * Paginated & filtered public product catalog list (never returns nested reviews).
 * GET /api/products?page=1&limit=9&category=&brand=&q=&minPrice=&maxPrice=&sizes=&sort=
 */
const getProducts = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 9));
    const category = String(req.query.category || "all").trim().toLowerCase();
    const brand = String(req.query.brand || "all").trim().toLowerCase();
    const q = String(req.query.q || "").trim().toLowerCase();
    const sort = String(req.query.sort || "default").trim();
    const minPrice =
      req.query.minPrice !== undefined && req.query.minPrice !== ""
        ? Number(req.query.minPrice)
        : null;
    const maxPrice =
      req.query.maxPrice !== undefined && req.query.maxPrice !== ""
        ? Number(req.query.maxPrice)
        : null;
    const sizeList = req.query.sizes
      ? String(req.query.sizes)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    const catalog = await getCachedCatalogList();

    const filtered = catalog.filter((p) => {
      const pTags = (p.tags || "")
        .split(",")
        .map((t) => t.trim().toLowerCase().replace(/\s+/g, "-"));
      const pBrand = (p.brand || "").trim().toLowerCase().replace(/\s+/g, "-");
      const pName = (p.name || "").toLowerCase();
      const pSizes = Array.isArray(p.sizes) ? p.sizes : [];

      if (category && category !== "all" && !pTags.includes(category)) {
        return false;
      }
      if (brand && brand !== "all" && pBrand !== brand) {
        return false;
      }
      if (q && !pName.includes(q) && !pBrand.includes(q) && !pTags.some((t) => t.includes(q))) {
        return false;
      }
      if (minPrice !== null && Number.isFinite(minPrice) && Number(p.price) < minPrice) {
        return false;
      }
      if (maxPrice !== null && Number.isFinite(maxPrice) && Number(p.price) > maxPrice) {
        return false;
      }
      if (sizeList.length > 0 && !sizeList.some((sz) => pSizes.includes(sz))) {
        return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      switch (sort) {
        case "price-low":
          return Number(a.price) - Number(b.price);
        case "price-high":
          return Number(b.price) - Number(a.price);
        case "name-asc":
          return String(a.name).localeCompare(String(b.name));
        case "name-desc":
          return String(b.name).localeCompare(String(a.name));
        default:
          return new Date(b.created_at) - new Date(a.created_at);
      }
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const startIndex = (safePage - 1) * limit;
    const products = filtered.slice(startIndex, startIndex + limit);

    return res.status(200).json({
      success: true,
      products,
      total,
      page: safePage,
      limit,
      totalPages,
    });
  } catch (error) {
    return sendError(res, 500, "Failed to fetch products", error);
  }
};

/**
 * Lightweight featured products endpoint for Home page.
 * GET /api/products/featured?limit=6
 */
const getFeaturedProducts = async (req, res) => {
  try {
    const limit = Math.min(18, Math.max(1, parseInt(req.query.limit, 10) || 6));
    const catalog = await getCachedCatalogList();
    return res.status(200).json({
      success: true,
      products: catalog.slice(0, limit),
    });
  } catch (error) {
    return sendError(res, 500, "Failed to fetch featured products", error);
  }
};

/**
 * Semantic Search using Gemini Embeddings + pgvector + Redis Cache
 */
const vectorSearch = async (req, res) => {
  try {
    const { query } = req.body;
    if (!query || typeof query !== "string") {
      return res.status(400).json({ error: "Search query required" });
    }

    const normalizedQuery = query.trim().toLowerCase().slice(0, 100);
    const cacheKey = `search:semantic:${Buffer.from(normalizedQuery).toString("base64")}`;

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
        const { data: rpcResults, error: rpcError } = await supabaseAdmin.rpc(
          "match_products",
          {
            query_embedding: embedding,
            match_threshold: 0.3,
            match_count: 10,
          }
        );
        if (!rpcError && Array.isArray(rpcResults)) {
          results = rpcResults;
        }
      }
    } catch (embErr) {
      console.warn("[Vector Search Fallback]:", embErr.message);
    }

    if (!Array.isArray(results) || results.length === 0) {
      const cleanPhrase = normalizedQuery.replace(/[^a-z0-9\s-]/gi, " ").trim();
      const stopWords = new Set([
        "for",
        "and",
        "the",
        "with",
        "shoes",
        "shoe",
        "sneaker",
        "sneakers",
        "pair",
      ]);
      const rawTokens = cleanPhrase.split(/\s+/).filter((t) => t.length >= 2);
      const meaningfulTokens = rawTokens.filter((t) => !stopWords.has(t));
      const tokens = (
        meaningfulTokens.length > 0 ? meaningfulTokens : rawTokens
      ).slice(0, 6);

      if (tokens.length > 0) {
        const orClauses = tokens
          .flatMap((tok) => [
            `name.ilike.%${tok}%`,
            `brand.ilike.%${tok}%`,
            `description.ilike.%${tok}%`,
            `tags.ilike.%${tok}%`,
          ])
          .join(",");

        const { data: keywordResults, error: kwError } = await supabaseAdmin
          .from("products")
          .select("id, name, brand, description, price, tags, main_image_url, created_at")
          .or(orClauses)
          .limit(30);

        if (kwError) throw kwError;

        const scored = (keywordResults || []).map((item) => {
          const haystack = `${item.name || ""} ${item.brand || ""} ${item.tags || ""} ${item.description || ""}`.toLowerCase();
          let score = 0;
          for (const tok of tokens) {
            if ((item.name || "").toLowerCase().includes(tok)) score += 3;
            else if (
              (item.brand || "").toLowerCase().includes(tok) ||
              (item.tags || "").toLowerCase().includes(tok)
            )
              score += 2;
            else if (haystack.includes(tok)) score += 1;
          }
          return { item, score };
        });

        scored.sort((a, b) => b.score - a.score);
        results = scored.slice(0, 10).map((entry) => entry.item);
      } else {
        results = [];
      }
    }

    // Enrich semantic search items with cached avg_rating, review_count, and sizes if available
    if (Array.isArray(results) && results.length > 0) {
      try {
        const catalog = await getCachedCatalogList();
        const byId = new Map(catalog.map((c) => [c.id, c]));
        results = results.map((item) => {
          const meta = byId.get(item.id);
          return meta
            ? {
                ...item,
                avg_rating: meta.avg_rating,
                review_count: meta.review_count,
                sizes: meta.sizes,
              }
            : item;
        });
      } catch {
        /* non-fatal enrichment */
      }
    }

    // Cache search results for 10 minutes
    await redisService.set(cacheKey, results, 600);

    res.status(200).json(results);
  } catch (error) {
    return sendError(res, 500, "Vector search failed", error);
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

    const cleanText =
      typeof review_text === "string"
        ? stripHtmlTags(review_text).slice(0, 2000)
        : "";
    if (!cleanText) {
      return res.status(400).json({ error: "Review text is required" });
    }

    const { data: product, error: prodError } = await supabaseAdmin
      .from("products")
      .select("id")
      .eq("id", id)
      .maybeSingle();

    if (prodError) {
      return sendError(res, 500, "Failed to verify product", prodError);
    }
    if (!product) {
      return res.status(404).json({ error: "Product not found" });
    }

    const rawDisplayName =
      req.user?.name ||
      (typeof user_name === "string" && user_name.trim()) ||
      "Verified Buyer";
    const safeDisplayName = stripHtmlTags(rawDisplayName).slice(0, 100) || "Verified Buyer";

    const { data, error } = await supabaseAdmin
      .from("reviews")
      .insert([
        {
          product_id: id,
          user_id: req.user.uid,
          user_name: safeDisplayName,
          user_photo_url: req.user?.picture || null,
          rating: parsedRating,
          review_text: cleanText,
          created_at: new Date().toISOString(),
        },
      ])
      .select()
      .single();

    if (error) throw error;

    await redisService.del(CATALOG_LIST_CACHE_KEY);

    return res.status(201).json({ success: true, review: data });
  } catch (error) {
    return sendError(res, 500, "Failed to submit review", error);
  }
};

module.exports = { getProducts, getFeaturedProducts, vectorSearch, createReview };
