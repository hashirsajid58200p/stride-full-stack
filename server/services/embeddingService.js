const crypto = require("crypto");
const { GoogleGenerativeAI } = require("@google/generative-ai");
const dotenv = require("dotenv");
const redisService = require("./redisService");

dotenv.config();

const EMBEDDING_CACHE_TTL_SECONDS = 86400; // 24 hours

class EmbeddingService {
  constructor() {
    this.genAI = process.env.GOOGLE_API_KEY
      ? new GoogleGenerativeAI(process.env.GOOGLE_API_KEY)
      : null;
    this.localModel = null;
  }

  isServerlessRuntime() {
    return Boolean(
      process.env.VERCEL ||
        process.env.VERCEL_ENV ||
        process.env.AWS_EXECUTION_ENV
    );
  }

  async getLocalModel() {
    if (this.isServerlessRuntime()) {
      return null;
    }
    if (!this.localModel) {
      const { pipeline } = require("@xenova/transformers");
      this.localModel = await pipeline(
        "feature-extraction",
        "Xenova/all-MiniLM-L6-v2"
      );
    }
    return this.localModel;
  }

  /**
   * Generate embedding for a given text.
   * Checks Redis embedding cache first, then Gemini, then local Xenova ONLY on non-serverless hosts.
   * Returns null on serverless when Gemini is unavailable so callers fall back to SQL keyword search.
   * @param {string} text
   * @returns {Promise<number[]|null>}
   */
  async generateEmbedding(text) {
    if (!text) return null;

    const normalized = String(text).trim().toLowerCase();
    if (!normalized) return null;

    const hash = crypto.createHash("sha256").update(normalized).digest("hex");
    const cacheKey = `search:embedding:${hash}`;

    try {
      const cached = await redisService.get(cacheKey);
      if (Array.isArray(cached) && cached.length > 0) {
        return cached;
      }
    } catch {
      /* ignore cache read failure */
    }

    let vector = null;

    // 1. Try Gemini if API key is present
    if (this.genAI) {
      try {
        const model = this.genAI.getGenerativeModel({
          model: "text-embedding-004",
        });
        const result = await model.embedContent(text);
        vector = Array.from(result.embedding.values);
      } catch (err) {
        console.error("Gemini Embedding Error:", err.message);
      }
    }

    // 2. Local Transformers fallback ONLY outside Vercel / AWS Lambda serverless
    if (!vector && !this.isServerlessRuntime()) {
      try {
        const model = await this.getLocalModel();
        if (model) {
          const output = await model(text, { pooling: "mean", normalize: true });
          vector = Array.from(output.data);
        }
      } catch (err) {
        console.error("Local Embedding Error:", err.message);
      }
    }

    if (vector) {
      try {
        await redisService.set(cacheKey, vector, EMBEDDING_CACHE_TTL_SECONDS);
      } catch {
        /* ignore cache write failure */
      }
    }

    return vector;
  }

  /**
   * Prepare product text for embedding.
   * Combines name, brand, description and tags.
   */
  prepareProductText(product) {
    return `${product.name} ${product.brand} ${product.description || ""} ${product.tags || ""}`.trim();
  }
}

module.exports = new EmbeddingService();
