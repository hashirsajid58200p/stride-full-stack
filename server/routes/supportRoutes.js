// server/routes/supportRoutes.js
const express = require("express");
const router = express.Router();
const { supportLimiter } = require("../middleware/rateLimiters");

const DEFAULT_APTUS_API_URL = "https://aptus-ai.vercel.app/api/v1";

// Explicit allowlist of Aptus widget API paths and methods
const ALLOWED_PROXY_ENDPOINTS = new Map([
  ["/user/token/verify", new Set(["GET"])],
  ["/session/create", new Set(["POST"])],
  ["/session/request-human", new Set(["POST"])],
  ["/session/messages", new Set(["GET"])],
  ["/chatbot/generate", new Set(["POST"])],
  ["/chatbot/transcribe", new Set(["POST"])],
  ["/chatbot/getResponse", new Set(["POST"])],
]);

/**
 * Lightweight session check so the client can know whether support is configured
 * without exposing the Aptus secret token.
 */
router.post("/session", supportLimiter, (_req, res) => {
  const token = (process.env.APTUS_TOKEN || "").trim();
  if (!token) {
    return res.status(503).json({ enabled: false, error: "Support chat is not configured" });
  }
  return res.status(200).json({
    enabled: true,
    proxyPath: "/api/support/proxy",
  });
});

/**
 * Proxies allowlisted Aptus widget requests and injects APTUS_TOKEN server-side.
 */
router.use("/proxy", supportLimiter, async (req, res) => {
  const token = (process.env.APTUS_TOKEN || "").trim();
  const baseUrl = (process.env.APTUS_API_URL || DEFAULT_APTUS_API_URL).trim().replace(/\/+$/, "");

  if (!token) {
    return res.status(503).json({ message: "Support chat is not configured" });
  }

  const allowedMethods = ALLOWED_PROXY_ENDPOINTS.get(req.path);
  if (!allowedMethods || !allowedMethods.has(req.method.toUpperCase())) {
    return res.status(404).json({ message: "Unsupported support endpoint" });
  }

  try {
    const queryIndex = req.originalUrl.indexOf("?");
    const queryString = queryIndex !== -1 ? req.originalUrl.slice(queryIndex) : "";
    const targetUrl = `${baseUrl}${req.path}${queryString}`;

    const headers = {
      "x-chatbot-token": token,
    };

    const fetchOptions = {
      method: req.method,
      headers,
    };

    if (req.method !== "GET" && req.method !== "HEAD") {
      headers["Content-Type"] = "application/json";
      const bodyPayload =
        req.body && typeof req.body === "object" ? { ...req.body } : {};
      if (Object.prototype.hasOwnProperty.call(bodyPayload, "token")) {
        bodyPayload.token = token;
      }
      fetchOptions.body = JSON.stringify(bodyPayload);
    }

    const upstreamRes = await fetch(targetUrl, fetchOptions);
    const contentType = upstreamRes.headers.get("content-type") || "application/json";
    const text = await upstreamRes.text();

    res.status(upstreamRes.status).type(contentType).send(text);
  } catch (err) {
    console.error("[Support Proxy Error]:", err.message);
    return res.status(502).json({ message: "Support service temporarily unavailable" });
  }
});

module.exports = router;
