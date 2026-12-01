// server/controllers/offerController.js
const supabaseAdmin = require("../config/supabaseAdmin");
const redisService = require("../services/redisService");
const { sendError } = require("../utils/safeError");

function isOfferCurrentlyValid(offer) {
  if (!offer || offer.status !== "Active") return false;
  if (!offer.valid_until) return true;
  const expiry = new Date(offer.valid_until);
  if (Number.isNaN(expiry.getTime())) return true;
  return new Date() <= expiry;
}

exports.getActiveFlashSales = async (req, res) => {
  try {
    const cacheKey = "offers:flash_sales:active";
    const cached = await redisService.get(cacheKey);
    if (Array.isArray(cached)) {
      return res.status(200).json({ success: true, flashSales: cached });
    }

    const { data, error } = await supabaseAdmin
      .from("offers")
      .select("id, type, target_product_id, discount_percentage, valid_until, status")
      .eq("type", "flash_sale")
      .eq("status", "Active");

    if (error) throw error;

    const activeSales = (data || []).filter(isOfferCurrentlyValid);
    await redisService.set(cacheKey, activeSales, 60);

    return res.status(200).json({ success: true, flashSales: activeSales });
  } catch (error) {
    return sendError(res, 500, "Failed to fetch flash sales", error);
  }
};

exports.validateCoupon = async (req, res) => {
  try {
    const trimmedCode = String(req.body?.code || "").trim();
    if (!trimmedCode || trimmedCode.length > 64) {
      return res.status(400).json({ error: "Valid discount code is required." });
    }

    const { data: offers, error } = await supabaseAdmin
      .from("offers")
      .select("id, type, target_product_id, code, discount_percentage, usage_limit, valid_until, status")
      .ilike("code", trimmedCode)
      .eq("status", "Active")
      .limit(1);

    if (error) throw error;
    const offer = Array.isArray(offers) ? offers[0] : null;
    if (!offer) {
      return res.status(404).json({ error: "Invalid or expired discount code." });
    }

    if (!isOfferCurrentlyValid(offer)) {
      return res.status(400).json({ error: "This discount code has expired." });
    }

    if (offer.usage_limit !== null && offer.usage_limit !== undefined && Number(offer.usage_limit) <= 0) {
      return res.status(400).json({ error: "This discount code has reached its usage limit." });
    }

    return res.status(200).json({
      success: true,
      offer: {
        id: offer.id,
        type: offer.type,
        target_product_id: offer.target_product_id,
        code: offer.code,
        discount_percentage: offer.discount_percentage,
        valid_until: offer.valid_until,
        status: offer.status,
      },
    });
  } catch (error) {
    return sendError(res, 500, "Failed to validate discount code", error);
  }
};
