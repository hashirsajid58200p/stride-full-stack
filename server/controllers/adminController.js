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

/**
 * Ensure an image is stored in Cloudinary. If it's an external URL (e.g. AI preview), upload it.
 */
async function ensureCloudinaryImage(imageUrl, fallbackSlug = "product") {
  if (!imageUrl || typeof imageUrl !== "string") return imageUrl;
  if (imageUrl.includes("res.cloudinary.com")) return imageUrl;

  try {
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
  } catch (err) {
    console.error(`[Admin Save Product] Cloudinary upload failed for ${imageUrl}:`, err.message);
    return imageUrl;
  }
}


exports.createProduct = async (req, res) => {
  try {
    const { product, colors, sizes, notification } = req.body;

    if (!product || !product.name || !product.brand || product.price === undefined) {
      return res.status(400).json({ error: "Missing required product fields" });
    }

    // 1. Prepare and insert product
    const productInsertData = { ...product };
    const baseSlug = `${product.brand}-${product.name}`;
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
      if (colorErr) console.error("[Admin Create Product] Color insert error:", colorErr);
    }

    // 3. Insert sizes
    if (Array.isArray(sizes) && sizes.length > 0) {
      const sizeInserts = sizes.map((s) => ({
        product_id: productId,
        size: s.size,
        stock_quantity: parseInt(s.stock_quantity, 10) || 0,
      }));
      const { error: sizeErr } = await supabaseAdmin.from("product_sizes").insert(sizeInserts);
      if (sizeErr) console.error("[Admin Create Product] Size insert error:", sizeErr);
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

    // Clear semantic cache
    await redisService.delPattern("search:semantic:*");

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

    // 1. Update product details
    const productUpdateData = { ...product };
    const baseSlug = `${productUpdateData.brand || "product"}-${productUpdateData.name || id}`;
    if (productUpdateData.main_image_url) {
      productUpdateData.main_image_url = await ensureCloudinaryImage(
        productUpdateData.main_image_url,
        `${baseSlug}-main`
      );
    }

    try {
      const text = embeddingService.prepareProductText(productUpdateData);
      const embedding = await embeddingService.generateEmbedding(text);
      if (embedding) {
        productUpdateData.embedding = embedding;
      }
    } catch (e) {}

    const { data: updatedProd, error: prodErr } = await supabaseAdmin
      .from("products")
      .update(productUpdateData)
      .eq("id", id)
      .select()
      .single();

    if (prodErr) throw prodErr;

    // 2. Sync colors (delete existing and re-insert if provided)
    if (Array.isArray(colors)) {
      await supabaseAdmin.from("product_colors").delete().eq("product_id", id);
      if (colors.length > 0) {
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
        await supabaseAdmin.from("product_colors").insert(colorInserts);
      }
    }

    // 3. Sync sizes (delete existing and re-insert if provided)
    if (Array.isArray(sizes)) {
      await supabaseAdmin.from("product_sizes").delete().eq("product_id", id);
      if (sizes.length > 0) {
        const sizeInserts = sizes.map((s) => ({
          product_id: id,
          size: s.size,
          stock_quantity: parseInt(s.stock_quantity, 10) || 0,
        }));
        await supabaseAdmin.from("product_sizes").insert(sizeInserts);
      }
    }

    await redisService.delPattern("search:semantic:*");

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

    // Step 2: Extract Cloudinary public IDs and destroy assets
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

    if (publicIds.length > 0) {
      console.log(`[Admin Delete Product] Removing ${publicIds.length} Cloudinary assets for product ${id}:`, publicIds);
      for (const pid of publicIds) {
        try {
          await cloudinary.uploader.destroy(pid);
        } catch (cErr) {
          console.warn(`[Admin Delete Product] Cloudinary destroy failed for ${pid}:`, cErr.message);
        }
      }
    }

    // Step 3: Delete database records across all related tables
    await supabaseAdmin.from("product_sizes").delete().eq("product_id", id);
    await supabaseAdmin.from("product_colors").delete().eq("product_id", id);
    await supabaseAdmin.from("platform_notifications").delete().eq("related_id", id);

    const { error } = await supabaseAdmin.from("products").delete().eq("id", id);
    if (error) throw error;

    await redisService.delPattern("search:semantic:*");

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

    const targetFolder = folder || "stride/products";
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

    // Execute updates
    for (const update of updates) {
      const { product_id, size, stock_quantity } = update;
      if (product_id && size !== undefined && stock_quantity !== undefined) {
        await supabaseAdmin
          .from("product_sizes")
          .update({ stock_quantity: parseInt(stock_quantity, 10) })
          .eq("product_id", product_id)
          .eq("size", size);
      }
    }

    return res.status(200).json({ success: true, message: "Bulk stock updated successfully" });
  } catch (error) {
    return sendError(res, 500, "Failed to update bulk stock", error);
  }
};

// ==========================================
// OFFERS & COUPONS MUTATIONS
// ==========================================

exports.createOffer = async (req, res) => {
  try {
    const { offer, notification } = req.body;
    if (!offer || (!offer.code && !offer.type && !offer.title)) {
      return res.status(400).json({ error: "Offer details are required" });
    }

    const { title: _unusedTitle, ...cleanOffer } = offer;

    const { data: newOffer, error: offerErr } = await supabaseAdmin
      .from("offers")
      .insert([cleanOffer])
      .select()
      .single();

    if (offerErr) throw offerErr;

    if (notification && newOffer) {
      await supabaseAdmin.from("platform_notifications").insert([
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
      .single();

    if (error) throw error;

    return res.status(200).json({ success: true, order: data });
  } catch (error) {
    return sendError(res, 500, "Failed to update order status", error);
  }
};

exports.updateOrderTracking = async (req, res) => {
  try {
    const { id } = req.params;
    const { shipping_carrier, tracking_number, status } = req.body;

    if (!id) return res.status(400).json({ error: "Order ID is required" });

    const updatePayload = {};
    if (shipping_carrier !== undefined) updatePayload.shipping_carrier = shipping_carrier;
    if (tracking_number !== undefined) updatePayload.tracking_number = tracking_number;
    if (status !== undefined) updatePayload.status = status;

    const { data, error } = await supabaseAdmin
      .from("orders")
      .update(updatePayload)
      .eq("id", id)
      .select()
      .single();

    if (error) throw error;

    return res.status(200).json({ success: true, order: data });
  } catch (error) {
    return sendError(res, 500, "Failed to update order tracking", error);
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
      .single();

    if (error) throw error;

    return res.status(200).json({ success: true, deliveryOption: data });
  } catch (error) {
    return sendError(res, 500, "Failed to update delivery option", error);
  }
};

exports.markNotificationRead = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id) return res.status(400).json({ error: "Notification ID is required" });

    const { error } = await supabaseAdmin
      .from("platform_notifications")
      .update({ is_read: true })
      .eq("id", id);

    if (error) throw error;

    return res.status(200).json({ success: true, message: "Notification marked as read" });
  } catch (error) {
    return sendError(res, 500, "Failed to update notification", error);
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
