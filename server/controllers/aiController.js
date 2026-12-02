// server/controllers/aiController.js
const supabaseAdmin = require("../config/supabaseAdmin");
const redisService = require("../services/redisService");
const { sendError } = require("../utils/safeError");

const CLOUDFLARE_IMAGE_MODEL = "@cf/black-forest-labs/flux-1-schnell";

async function fetchWithTimeout(url, options = {}, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Smart Tracking Update:
 * Protected by requireAuth. Verifies that the authenticated caller owns the order or is an admin.
 */
const getSmartTrackingUpdate = async (req, res) => {
  const { orderId, userCity } = req.body;

  if (!orderId || !userCity) {
    return res.status(400).json({ error: "orderId and userCity are required" });
  }

  try {
    const cleanOrderId = String(orderId).trim();
    const { data: orderData, error: dbError } = await supabaseAdmin
      .from("orders")
      .select("id, user_id, status, email, full_name")
      .eq("id", cleanOrderId)
      .maybeSingle();

    if (dbError) {
      return sendError(res, 500, "Failed to verify order", dbError);
    }
    if (!orderData) {
      return res.status(404).json({ error: "Order not found" });
    }

    const requesterEmail = req.user?.email_verified ? req.user?.email?.toLowerCase() : null;
    const isAdmin = req.user?.role === "admin";
    const isOwnerByUid = Boolean(orderData.user_id && req.user?.uid && orderData.user_id === req.user.uid);
    const isOwnerByEmail = Boolean(
      orderData.email && requesterEmail && orderData.email.toLowerCase() === requesterEmail
    );

    if (!isAdmin && !isOwnerByUid && !isOwnerByEmail) {
      return res.status(403).json({ error: "Access denied. You do not have permission to view this order." });
    }

    const orderStatus = orderData.status || "Processing";

    const sanitizedCity = String(userCity)
      .replace(/[^a-zA-Z0-9\s,.-]/g, "")
      .trim()
      .slice(0, 50) || "Local City";
    const encodedCity = encodeURIComponent(sanitizedCity);
    const weatherCacheKey = `weather:city:${sanitizedCity.toLowerCase()}`;
    let weatherDesc = "Clear";
    let temp = "N/A";

    try {
      const cachedWeather = await redisService.get(weatherCacheKey);
      if (cachedWeather && typeof cachedWeather === "object") {
        weatherDesc = cachedWeather.desc || "Clear";
        temp = cachedWeather.temp ?? "N/A";
      } else {
        const weatherResponse = await fetchWithTimeout(
          `https://api.weatherapi.com/v1/current.json?key=${process.env.WEATHER_API_KEY}&q=${encodedCity}`,
          {},
          5000
        );
        if (weatherResponse.ok) {
          const weatherData = await weatherResponse.json();
          weatherDesc = weatherData.current?.condition?.text || "Clear";
          temp = weatherData.current?.temp_c ?? "N/A";
          await redisService.set(weatherCacheKey, { desc: weatherDesc, temp }, 1800);
        }
      }
    } catch (wErr) {
      console.warn("[Smart Tracking] Weather API fetch failed:", wErr.message);
    }

    const systemPrompt = "You are the Stride Logistics Officer. Give a realistic, polite, reassuring order status delivery commentary under 45 words.";
    const userPrompt = `Current weather in ${sanitizedCity} is ${weatherDesc} with a temperature of ${temp}°C. Order #${orderData.id.substring(0, 8)} status is ${orderStatus}. Provide a brief delivery update.`;

    const groqResponse = await fetchWithTimeout("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.GROQ_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        max_tokens: 300,
      }),
    }, 12000);

    if (!groqResponse.ok) {
      throw new Error("AI delivery assistant unavailable");
    }

    const aiData = await groqResponse.json();
    const aiMessage = aiData.choices?.[0]?.message?.content?.trim() || `Your order is currently ${orderStatus}.`;

    res.status(200).json({
      success: true,
      update: aiMessage,
      weather: { city: userCity, desc: weatherDesc, temp: temp },
      status: orderStatus,
    });
  } catch (error) {
    return sendError(res, 500, "Failed to generate smart tracking update", error);
  }
};

/**
 * Product Studio Image Generation via Cloudflare Workers AI (FLUX.1-schnell).
 * Matches Stride's catalog studio composition (concrete pedestal + left daylight window).
 */
const generateProductImage = async (req, res) => {
  const { name, brand, color, category, gender, customPrompt } = req.body;

  if (!name || !brand) {
    return res.status(400).json({ error: "Product name and brand are required" });
  }

  const cfAccountId = (process.env.CLOUDFLARE_ACCOUNT_ID || "").trim();
  const cfApiToken = (process.env.CLOUDFLARE_API_TOKEN || "").trim();

  if (!cfAccountId || !cfApiToken) {
    return res.status(503).json({
      error: "Image generation service is not configured on the server.",
    });
  }

  try {
    const shoeName = String(name).trim().slice(0, 80);
    const shoeBrand = String(brand).trim().slice(0, 60);
    const rawColor = color ? String(color).trim().slice(0, 40) : "classic neutral";
    const shoeColor = rawColor.toLowerCase() === "default" ? "clean white and neutral" : rawColor.toLowerCase();
    const shoeCategory = category ? String(category).trim().slice(0, 40) : "sneakers";
    const shoeGender = gender ? String(gender).trim().slice(0, 30) : "unisex";

    let prompt = "";

    if (customPrompt) {
      const sanitizedCustom = String(customPrompt).trim().slice(0, 300);
      const disallowed = /(nsfw|nude|hate|weapon|violence|illegal)/i;
      if (disallowed.test(sanitizedCustom)) {
        return res.status(400).json({ error: "Custom prompt contains disallowed content" });
      }
      prompt = sanitizedCustom;
    } else {
      prompt = `Commercial studio product photography of a pair of monochrome ${shoeColor} ${shoeBrand} ${shoeName} ${shoeCategory} for ${shoeGender} resting on top of a speckled gray architectural concrete cube pedestal, left shoe leaning forward diagonally resting its heel on top of the right shoe showing its outsole tread underneath, minimalist soft-lit light-gray plaster studio room with a subtle daylight window frame on the far left wall, clean soft contact shadows, crisp footwear stitching and leather/suede/mesh details, photorealistic, square 1:1 composition, no text, no watermark`;
    }

    console.log(
      `[Studio Image Gen] Admin UID: ${req.user?.uid} (${req.user?.email}) generating image for "${shoeBrand} ${shoeName}" (${shoeColor})`
    );

    const cfRes = await fetchWithTimeout(
      `https://api.cloudflare.com/client/v4/accounts/${cfAccountId}/ai/run/${CLOUDFLARE_IMAGE_MODEL}`,
      {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${cfApiToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ prompt, steps: 6 }),
      },
      25000
    );

    const contentType = cfRes.headers.get("content-type") || "";
    if (!cfRes.ok) {
      const errBody = await cfRes.text().catch(() => "");
      console.error("[Cloudflare AI Error]:", cfRes.status, errBody.slice(0, 300));
      return res.status(502).json({ error: "Studio image generation failed. Please try again." });
    }

    let imageUrl = "";
    if (contentType.includes("application/json")) {
      const cfJson = await cfRes.json();
      const base64Img = cfJson?.result?.image;
      if (!base64Img) {
        throw new Error("Cloudflare Workers AI returned an empty image payload");
      }
      imageUrl = `data:image/jpeg;base64,${base64Img}`;
    } else {
      const arrayBuf = await cfRes.arrayBuffer();
      const mime = contentType.split(";")[0] || "image/png";
      imageUrl = `data:${mime};base64,${Buffer.from(arrayBuf).toString("base64")}`;
    }

    return res.status(200).json({
      success: true,
      imageUrl,
      prompt,
      model: CLOUDFLARE_IMAGE_MODEL,
    });
  } catch (error) {
    return sendError(res, 500, "Failed to generate studio product image", error);
  }
};

module.exports = { getSmartTrackingUpdate, generateProductImage };
