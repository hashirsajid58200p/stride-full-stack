// server/controllers/adminController.js
const cloudinary = require("cloudinary").v2;
const supabaseAdmin = require("../config/supabaseAdmin");
const embeddingService = require("../services/embeddingService");
const redisService = require("../services/redisService");
const { sendError } = require("../utils/safeError");

// ==========================================
// PRODUCTS MUTATIONS
// ==========================================
/**
 * Extract Cloudinary public_id from a Cloudinary URL
 */
function extractCloudinaryPublicId(url) {
  if (!url || typeof url !== "string" || !url.includes("cloudinary.com")) return null;
  try {
    const uploadIndex = url.indexOf("/upload/");
    if (uploadIndex === -1) return null;
    let path = url.substring(uploadIndex + 8);
    const versionMatch = path.match(/v\d+\/(.+)$/);
    if (versionMatch) {
      path = versionMatch[1];
    } else {
      const parts = path.split("/");
      if (parts[0] && (parts[0].includes(",") || parts[0].startsWith("c_") || parts[0].startsWith("w_"))) {
        parts.shift();
        path = parts.join("/");
      }
    }
    const queryIdx = path.indexOf("?");
    if (queryIdx !== -1) path = path.substring(0, queryIdx);
    const dotIdx = path.lastIndexOf(".");
    if (dotIdx !== -1) path = path.substring(0, dotIdx);
    return path;
  } catch (err) {
    return null;
  }
}

const ALLOWED_PRODUCT_FIELDS = [
  "brand",
  "name",
  "description",
  "price",
  "tags",
  "main_image_url",
];

const ALLOWED_OFFER_FIELDS = [
  "type",
  "target_product_id",
  "code",
  "discount_percentage",
  "usage_limit",
  "valid_until",
  "status",
];

function pickFields(source, allowedKeys) {
  const result = {};
  if (!source || typeof source !== "object") return result;
  for (const key of allowedKeys) {
    if (Object.prototype.hasOwnProperty.call(source, key) && source[key] !== undefined) {
      result[key] = source[key];
    }
  }
  return result;
}

function isSafeImageInput(url) {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (!host || !host.includes(".")) return false;
    if (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host === "::" ||
      host === "::1" ||
      host.startsWith("::ffff:") ||
      /^(fc|fd|fe[89ab])/i.test(host) ||
      /^0\./.test(host) ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^(0x[0-9a-f]+|\d+)$/i.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Ensure an image is stored in Cloudinary. If it's an external URL (e.g. AI preview), upload it.
 */
async function ensureCloudinaryImage(imageUrl, fallbackSlug = "product") {
  if (!imageUrl || typeof imageUrl !== "string") return imageUrl;
  if (imageUrl.includes("res.cloudinary.com")) return imageUrl;
  if (!isSafeImageInput(imageUrl)) {
    throw new Error("Invalid or unsafe image URL supplied");
  }

  const sanitizedSlug = (fallbackSlug || "product")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const publicId = `${sanitizedSlug}-${Date.now()}`;

  console.log(`[Admin Save Product] Persisting external/AI image to Cloudinary: ${publicId}`);
  const uploadResult = await cloudinary.uploader.upload(imageUrl, {
    folder: "stride/products",
    asset_folder: "stride/products",
    public_id: publicId,
    overwrite: true,
  });
  return uploadResult.secure_url;
}


exports.createProduct = async (req, res) => {
  try {
    const { product, colors, sizes, notification } = req.body;

    if (!product || !product.name || !product.brand || product.price === undefined) {
      return res.status(400).json({ error: "Missing required product fields" });
    }

    // 1. Prepare and insert allowlisted product fields
    const productInsertData = pickFields(product, ALLOWED_PRODUCT_FIELDS);
    const parsedPrice = Number(productInsertData.price);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      return res.status(400).json({ error: "Product price must be a non-negative number" });
    }
    productInsertData.price = parsedPrice;
    const baseSlug = `${productInsertData.brand}-${productInsertData.name}`;
    if (productInsertData.main_image_url) {
      productInsertData.main_image_url = await ensureCloudinaryImage(
        productInsertData.main_image_url,
        `${baseSlug}-main`
      );
    }

    // Generate semantic embedding on server
    try {
      const text = embeddingService.prepareProductText(productInsertData);
      const embedding = await embeddingService.generateEmbedding(text);
      if (embedding) {
        productInsertData.embedding = embedding;
      }
    } catch (embErr) {
      console.warn("[Admin Create Product] Embedding generation warning:", embErr.message);
    }

    const { data: newProd, error: prodErr } = await supabaseAdmin
      .from("products")
      .insert([productInsertData])
      .select()
      .single();

    if (prodErr || !newProd) {
      throw prodErr || new Error("Failed to insert product");
    }

    const productId = newProd.id;

    try {
      // 2. Insert colors (ensuring any external/AI images are stored in Cloudinary)
      if (Array.isArray(colors) && colors.length > 0) {
        const colorInserts = [];
        for (const c of colors) {
          const colorImageUrl = await ensureCloudinaryImage(
            c.image_url,
            `${baseSlug}-${c.color_name || "color"}`
          );
          colorInserts.push({
            product_id: productId,
            color_name: c.color_name,
            image_url: colorImageUrl || "",
          });
        }
        const { error: colorErr } = await supabaseAdmin.from("product_colors").insert(colorInserts);
        if (colorErr) throw colorErr;
      }

      // 3. Insert sizes
      if (Array.isArray(sizes) && sizes.length > 0) {
        const sizeInserts = sizes.map((s) => ({
          product_id: productId,
          size: s.size,
          stock_quantity: Math.max(0, parseInt(s.stock_quantity, 10) || 0),
        }));
        const { error: sizeErr } = await supabaseAdmin.from("product_sizes").insert(sizeInserts);
        if (sizeErr) throw sizeErr;
      }
    } catch (childErr) {
      await supabaseAdmin.from("product_colors").delete().eq("product_id", productId);
      await supabaseAdmin.from("product_sizes").delete().eq("product_id", productId);
      await supabaseAdmin.from("products").delete().eq("id", productId);
      throw childErr;
    }

    // 4. Create notification if provided
    if (notification) {
      await supabaseAdmin.from("platform_notifications").insert([
        {
          title: notification.title || "New Arrival Added",
          message: notification.message || `${product.brand} ${product.name} is now live!`,
          type: "product",
          is_read: false,
          related_id: productId,
          created_at: new Date().toISOString(),
        },
      ]);
    }

    // Clear semantic & sitemap caches
    await Promise.all([
      redisService.delPattern("search:semantic:*"),
      redisService.del("cache:sitemap:xml"),
    ]);

    return res.status(201).json({ success: true, product: newProd });
  } catch (error) {
    return sendError(res, 500, "Failed to create product", error);
  }
};

exports.updateProduct = async (req, res) => {
  try {
    const { id } = req.params;
    const { product, colors, sizes } = req.body;

    if (!id) return res.status(400).json({ error: "Product ID is required" });

    const { data: existingProd, error: fetchProdErr } = await supabaseAdmin
      .from("products")
      .select("id, name, brand, description, tags")
      .eq("id", id)
      .maybeSingle();

    if (fetchProdErr) throw fetchProdErr;
    if (!existingProd) {
      return res.status(404).json({ error: "Product not found" });
    }

    // 1. Update allowlisted product details
    const productUpdateData = pickFields(product, ALLOWED_PRODUCT_FIELDS);
    if (productUpdateData.price !== undefined) {
      const parsedPrice = Number(productUpdateData.price);
      if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
        return res.status(400).json({ error: "Product price must be a non-negative number" });
      }
      productUpdateData.price = parsedPrice;
    }
    const effectiveBrand = productUpdateData.brand || existingProd.brand || "product";
    const effectiveName = productUpdateData.name || existingProd.name || id;
    const baseSlug = `${effectiveBrand}-${effectiveName}`;
    if (productUpdateData.main_image_url) {
      productUpdateData.main_image_url = await ensureCloudinaryImage(
        productUpdateData.main_image_url,
        `${baseSlug}-main`
      );
    }

    if (
      productUpdateData.name !== undefined ||
      productUpdateData.brand !== undefined ||
      productUpdateData.description !== undefined ||
      productUpdateData.tags !== undefined
    ) {
      try {
        const mergedForEmbedding = { ...existingProd, ...productUpdateData };
        const text = embeddingService.prepareProductText(mergedForEmbedding);
        const embedding = await embeddingService.generateEmbedding(text);
        if (embedding) {
          productUpdateData.embedding = embedding;
        }
      } catch (e) {}
    }

    let updatedProd = existingProd;
    if (Object.keys(productUpdateData).length > 0) {
      const { data, error: prodErr } = await supabaseAdmin
        .from("products")
        .update(productUpdateData)
        .eq("id", id)
        .select()
        .maybeSingle();

      if (prodErr) throw prodErr;
      if (!data) return res.status(404).json({ error: "Product not found" });
      updatedProd = data;
    }

    // 2. Sync colors (prepare new rows first before replacing existing rows)
    if (Array.isArray(colors)) {
      const colorInserts = [];
      for (const c of colors) {
        const colorImageUrl = await ensureCloudinaryImage(
          c.image_url,
          `${baseSlug}-${c.color_name || "color"}`
        );
        colorInserts.push({
          product_id: id,
          color_name: c.color_name,
          image_url: colorImageUrl || "",
        });
      }
      const { error: delColorErr } = await supabaseAdmin.from("product_colors").delete().eq("product_id", id);
      if (delColorErr) throw delColorErr;
      if (colorInserts.length > 0) {
        const { error: insColorErr } = await supabaseAdmin.from("product_colors").insert(colorInserts);
        if (insColorErr) throw insColorErr;
      }
    }

    // 3. Sync sizes (delete existing and re-insert if provided)
    if (Array.isArray(sizes)) {
      const sizeInserts = sizes.map((s) => ({
        product_id: id,
        size: s.size,
        stock_quantity: Math.max(0, parseInt(s.stock_quantity, 10) || 0),
      }));
      const { error: delSizeErr } = await supabaseAdmin.from("product_sizes").delete().eq("product_id", id);
      if (delSizeErr) throw delSizeErr;
      if (sizeInserts.length > 0) {
        const { error: insSizeErr } = await supabaseAdmin.from("product_sizes").insert(sizeInserts);
        if (insSizeErr) throw insSizeErr;
      }
    }

    await Promise.all([
      redisService.delPattern("search:semantic:*"),
      redisService.del("cache:sitemap:xml"),
    ]);

    return res.status(200).json({ success: true, product: updatedProd });
  } catch (error) {
    return sendError(res, 500, "Failed to update product", error);
  }
};

exports.deleteProduct = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id) return res.status(400).json({ error: "Product ID is required" });

    // Step 1: Query image URLs from Supabase before deleting records
    const { data: product } = await supabaseAdmin
      .from("products")
      .select("id, main_image_url")
      .eq("id", id)
      .maybeSingle();

    const { data: colors } = await supabaseAdmin
      .from("product_colors")
      .select("image_url")
      .eq("product_id", id);

    // Step 2: Extract Cloudinary public IDs before deleting DB rows
    const imageUrls = new Set();
    if (product?.main_image_url) imageUrls.add(product.main_image_url);
    if (Array.isArray(colors)) {
      colors.forEach((c) => {
        if (c.image_url) imageUrls.add(c.image_url);
      });
    }

    const publicIds = [];
    for (const url of imageUrls) {
      const pid = extractCloudinaryPublicId(url);
      if (pid) publicIds.push(pid);
    }

    // Step 3: Delete database records across all related tables BEFORE destroying Cloudinary assets
    const childDeletes = await Promise.all([
      supabaseAdmin.from("reviews").delete().eq("product_id", id),
      supabaseAdmin.from("offers").delete().eq("target_product_id", id),
      supabaseAdmin.from("product_sizes").delete().eq("product_id", id),
      supabaseAdmin.from("product_colors").delete().eq("product_id", id),
      supabaseAdmin.from("platform_notifications").delete().eq("related_id", id),
    ]);
    for (const resChild of childDeletes) {
      if (resChild.error) throw resChild.error;
    }

    const { error } = await supabaseAdmin.from("products").delete().eq("id", id);
    if (error) throw error;

    if (publicIds.length > 0) {
      console.log(`[Admin Delete Product] Removing ${publicIds.length} Cloudinary assets for product ${id}:`, publicIds);
      for (const pid of publicIds) {
        try {
          await cloudinary.uploader.destroy(pid, { invalidate: true });
        } catch (cErr) {
          console.warn(`[Admin Delete Product] Cloudinary destroy failed for ${pid}:`, cErr.message);
        }
      }
    }

    await redisService.delPattern("search:semantic:*");
    await redisService.del("cache:sitemap:xml");

    return res.status(200).json({
      success: true,
      message: "Product and associated Cloudinary assets deleted successfully",
      deletedAssetsCount: publicIds.length,
    });
  } catch (error) {
    return sendError(res, 500, "Failed to delete product", error);
  }
};

exports.uploadImageUrl = async (req, res) => {
  try {
    const { url, folder, customName } = req.body;
    if (!url) return res.status(400).json({ error: "Image URL is required" });
    if (!isSafeImageInput(url)) {
      return res.status(400).json({ error: "Only HTTPS image URLs or data:image payloads are allowed" });
    }

    const allowedFolders = ["stride/products", "stride/avatars", "stride/profiles"];
    const targetFolder = allowedFolders.includes(folder) ? folder : "stride/products";
    let publicId;
    if (customName) {
      const sanitized = customName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
      publicId = `${sanitized}-${Date.now()}`;
    }

    const uploadOptions = {
      folder: targetFolder,
      asset_folder: targetFolder,
      overwrite: true,
    };
    if (publicId) uploadOptions.public_id = publicId;

    const result = await cloudinary.uploader.upload(url, uploadOptions);
    return res.status(200).json({
      success: true,
      secure_url: result.secure_url,
      public_id: result.public_id,
    });
  } catch (error) {
    return sendError(res, 500, "Failed to upload image URL to Cloudinary", error);
  }
};

// ==========================================
// INVENTORY MUTATIONS
// ==========================================

exports.bulkUpdateStock = async (req, res) => {
  try {
    const { updates } = req.body;
    if (!Array.isArray(updates) || updates.length === 0) {
      return res.status(400).json({ error: "Stock updates array is required" });
    }

    const validOps = [];
    for (const update of updates) {
      const { product_id, size, stock_quantity } = update || {};
      const parsedQty = Number(stock_quantity);
      if (
        !product_id ||
        size === undefined ||
        !Number.isInteger(parsedQty) ||
        parsedQty < 0
      ) {
        return res.status(400).json({
          error: "Each stock update requires product_id, size, and non-negative integer stock_quantity",
        });
      }
      validOps.push(
        supabaseAdmin
          .from("product_sizes")
          .update({ stock_quantity: parsedQty })
          .eq("product_id", product_id)
          .eq("size", size)
      );
    }

    const results = await Promise.all(validOps);
    for (const r of results) {
      if (r.error) throw r.error;
    }

    return res.status(200).json({ success: true, message: "Bulk stock updated successfully" });
  } catch (error) {
    return sendError(res, 500, "Failed to update bulk stock", error);
  }
};

// ==========================================
// OFFERS & COUPONS MUTATIONS
// ==========================================

exports.getOffers = async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from("offers")
      .select("*, products(name)")
      .order("created_at", { ascending: false });

    if (error) throw error;

    return res.status(200).json({ success: true, offers: data || [] });
  } catch (error) {
    return sendError(res, 500, "Failed to fetch offers", error);
  }
};

exports.createOffer = async (req, res) => {
  try {
    const { offer, notification } = req.body;
    if (!offer || (!offer.code && !offer.type && !offer.title)) {
      return res.status(400).json({ error: "Offer details are required" });
    }

    const cleanOffer = pickFields(offer, ALLOWED_OFFER_FIELDS);

    const { data: newOffer, error: offerErr } = await supabaseAdmin
      .from("offers")
      .insert([cleanOffer])
      .select()
      .single();

    if (offerErr) throw offerErr;

    await redisService.del("offers:flash_sales:active");

    if (notification && newOffer) {
      const { error: notifErr } = await supabaseAdmin.from("platform_notifications").insert([
        {
          title: notification.title || "Special Deal Available!",
          message:
            notification.message ||
            `${offer.code || offer.type || "Special Offer"} is now active!`,
          type: "deal",
          is_read: false,
          related_id: newOffer.id,
          created_at: new Date().toISOString(),
        },
      ]);
      if (notifErr) console.warn("[Admin Create Offer] Notification warning:", notifErr.message);
    }

    return res.status(201).json({ success: true, offer: newOffer });
  } catch (error) {
    return sendError(res, 500, "Failed to create offer", error);
  }
};

exports.deleteOffer = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id) return res.status(400).json({ error: "Offer ID is required" });

    await supabaseAdmin.from("platform_notifications").delete().eq("related_id", id);
    const { error } = await supabaseAdmin.from("offers").delete().eq("id", id);

    if (error) throw error;

    await redisService.del("offers:flash_sales:active");

    return res.status(200).json({ success: true, message: "Offer deleted successfully" });
  } catch (error) {
    return sendError(res, 500, "Failed to delete offer", error);
  }
};

// ==========================================
// ORDERS MUTATIONS
// ==========================================

exports.updateOrderStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!id || !status) {
      return res.status(400).json({ error: "Order ID and status are required" });
    }

    const { data, error } = await supabaseAdmin
      .from("orders")
      .update({ status, is_manual_override: true })
      .eq("id", id)
      .select()
      .maybeSingle();

    if (error) throw error;
    if (!data) return res.status(404).json({ error: "Order not found" });

    return res.status(200).json({ success: true, order: data });
  } catch (error) {
    return sendError(res, 500, "Failed to update order status", error);
  }
};

exports.deleteOrder = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id) return res.status(400).json({ error: "Order ID is required" });

    const { error } = await supabaseAdmin.from("orders").delete().eq("id", id);
    if (error) throw error;

    return res.status(200).json({ success: true, message: "Order deleted successfully" });
  } catch (error) {
    return sendError(res, 500, "Failed to delete order", error);
  }
};

// ==========================================
// DELIVERY & NOTIFICATIONS MUTATIONS
// ==========================================

exports.createDeliveryOption = async (req, res) => {
  try {
    const { name, cost, price, estimated_time, estimated_days, status, is_active } = req.body;
    const rawCost = cost !== undefined ? cost : price;

    if (!name || rawCost === undefined || Number.isNaN(parseFloat(rawCost))) {
      return res.status(400).json({ error: "Delivery name and cost are required" });
    }

    const insertPayload = {
      name: String(name).trim(),
      cost: parseFloat(rawCost),
      estimated_time: String(estimated_time ?? estimated_days ?? "").trim(),
      status: status || (is_active === false ? "Inactive" : "Active"),
    };

    const { data, error } = await supabaseAdmin
      .from("delivery_options")
      .insert([insertPayload])
      .select()
      .single();

    if (error) throw error;

    return res.status(201).json({ success: true, deliveryOption: data });
  } catch (error) {
    return sendError(res, 500, "Failed to create delivery option", error);
  }
};

exports.updateDeliveryOption = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, cost, price, estimated_time, estimated_days, status, is_active } = req.body;

    if (!id) return res.status(400).json({ error: "Delivery option ID is required" });

    const updatePayload = {};
    if (name !== undefined) updatePayload.name = String(name).trim();
    const rawCost = cost !== undefined ? cost : price;
    if (rawCost !== undefined && !Number.isNaN(parseFloat(rawCost))) {
      updatePayload.cost = parseFloat(rawCost);
    }
    const rawTime = estimated_time !== undefined ? estimated_time : estimated_days;
    if (rawTime !== undefined) updatePayload.estimated_time = String(rawTime).trim();
    if (status !== undefined) {
      updatePayload.status = status;
    } else if (is_active !== undefined) {
      updatePayload.status = is_active ? "Active" : "Inactive";
    }

    const { data, error } = await supabaseAdmin
      .from("delivery_options")
      .update(updatePayload)
      .eq("id", id)
      .select()
      .maybeSingle();

    if (error) throw error;
    if (!data) return res.status(404).json({ error: "Delivery option not found" });

    return res.status(200).json({ success: true, deliveryOption: data });
  } catch (error) {
    return sendError(res, 500, "Failed to update delivery option", error);
  }
};

exports.deleteNotification = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id) return res.status(400).json({ error: "Notification ID is required" });

    const { error } = await supabaseAdmin.from("platform_notifications").delete().eq("id", id);
    if (error) throw error;

    return res.status(200).json({ success: true, message: "Notification deleted successfully" });
  } catch (error) {
    return sendError(res, 500, "Failed to delete notification", error);
  }
};

exports.getOrders = async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from("orders")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;

    return res.status(200).json({ success: true, orders: data || [] });
  } catch (error) {
    return sendError(res, 500, "Failed to fetch orders", error);
  }
};

exports.getNotifications = async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from("platform_notifications")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(30);

    if (error) throw error;

    return res.status(200).json({ success: true, notifications: data || [] });
  } catch (error) {
    return sendError(res, 500, "Failed to fetch notifications", error);
  }
};

exports.createNotification = async (req, res) => {
  try {
    const { type, title, message, related_id = null } = req.body;
    if (!type || !title || !message) {
      return res.status(400).json({ error: "type, title, and message are required" });
    }

    const { data, error } = await supabaseAdmin
      .from("platform_notifications")
      .insert([
        {
          type: String(type).trim().slice(0, 64),
          title: String(title).trim().slice(0, 200),
          message: String(message).trim().slice(0, 1000),
          related_id: related_id ? String(related_id).slice(0, 128) : null,
          is_read: false,
          created_at: new Date().toISOString(),
        },
      ])
      .select()
      .single();

    if (error) throw error;

    return res.status(201).json({ success: true, notification: data });
  } catch (error) {
    return sendError(res, 500, "Failed to create notification", error);
  }
};
