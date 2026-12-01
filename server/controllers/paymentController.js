// server/controllers/paymentController.js
const crypto = require("crypto");
const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);
const supabaseAdmin = require("../config/supabaseAdmin");
const redisService = require("../services/redisService");

function isOfferValid(offer) {
  if (!offer || offer.status !== "Active") return false;
  if (!offer.valid_until) return true;
  const expiry = new Date(offer.valid_until);
  if (Number.isNaN(expiry.getTime())) return true;
  return new Date() <= expiry;
}

function maskEmail(email) {
  if (!email || typeof email !== "string" || !email.includes("@")) return "";
  const [local, domain] = email.split("@");
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}

function sanitizeOrderForViewer(order, viewer) {
  if (!order) return order;
  const isAdmin = viewer?.role === "admin";
  const isOwnerByUid = Boolean(order.user_id && viewer?.uid && order.user_id === viewer.uid);
  const isOwnerByVerifiedEmail = Boolean(
    viewer?.email_verified === true &&
      viewer?.email &&
      order.email &&
      viewer.email.toLowerCase() === order.email.toLowerCase()
  );

  if (isAdmin || isOwnerByUid || isOwnerByVerifiedEmail) {
    return order;
  }

  return {
    id: order.id,
    created_at: order.created_at,
    full_name: "Customer",
    email: maskEmail(order.email),
    total_amount: order.total_amount,
    items_count: order.items_count,
    items: order.items,
    status: order.status,
  };
}

async function insertOrderIdempotent(orderPayload) {
  let attempt = await supabaseAdmin
    .from("orders")
    .insert([orderPayload])
    .select()
    .single();

  if (attempt.error?.code === "42703") {
    // Backwards-compatible fallback until migrations 002/003 (005) are applied
    const { stripe_session_id: _s, user_id: _u, ...legacyPayload } = orderPayload;
    attempt = await supabaseAdmin
      .from("orders")
      .insert([legacyPayload])
      .select()
      .single();
  }

  return attempt;
}

async function decrementOfferUsage(offerId) {
  if (!offerId) return;
  try {
    const { data: offer, error } = await supabaseAdmin
      .from("offers")
      .select("id, usage_limit")
      .eq("id", offerId)
      .maybeSingle();

    if (error || !offer || offer.usage_limit === null || offer.usage_limit === undefined) return;
    const currentLimit = Number(offer.usage_limit);
    if (!Number.isFinite(currentLimit)) return;

    await supabaseAdmin
      .from("offers")
      .update({ usage_limit: Math.max(0, currentLimit - 1) })
      .eq("id", offer.id)
      .gte("usage_limit", 1);
  } catch (err) {
    console.warn(`[Offers] Usage limit decrement warning for offer ${offerId}:`, err.message);
  }
}

function reconstructCartItemsFromStripe(lineItems = [], stockItemsMetaRaw = "") {
  let stockMeta = [];
  if (stockItemsMetaRaw) {
    try {
      const parsed = JSON.parse(stockItemsMetaRaw);
      if (Array.isArray(parsed)) stockMeta = parsed;
    } catch {
      /* ignore malformed metadata */
    }
  }

  return lineItems.map((li, idx) => {
    const prodMeta = typeof li.price?.product === "object" ? li.price.product?.metadata : null;
    const metaEntry = stockMeta[idx] || null;
    const prodDesc = typeof li.price?.product === "object" ? li.price.product?.description : "";
    const textForParse = prodDesc || li.description || "";

    let size = prodMeta?.size || metaEntry?.size || "Standard";
    let color = prodMeta?.color || "Default";
    let brand = "Stride";

    if (textForParse) {
      const sizeMatch = textForParse.match(/Size:\s*([^|]+)/i);
      const colorMatch = textForParse.match(/Color:\s*([^|]+)/i);
      const brandMatch = textForParse.match(/Brand:\s*([^|]+)/i);
      if (size === "Standard" && sizeMatch) size = sizeMatch[1].trim();
      if (color === "Default" && colorMatch) color = colorMatch[1].trim();
      if (brandMatch) brand = brandMatch[1].trim();
    }

    return {
      id: prodMeta?.productId || metaEntry?.id || undefined,
      name: li.description || "Stride Footwear",
      brand,
      price: (li.amount_total || 0) / 100 / (li.quantity || 1),
      quantity: li.quantity || 1,
      size,
      color,
    };
  });
}

async function decrementOrderStock(items = []) {
  for (const item of items) {
    if (item.id && item.size !== undefined && item.size !== null) {
      const numericSize = parseFloat(item.size);
      if (!Number.isNaN(numericSize)) {
        try {
          const { data: success, error: rpcError } = await supabaseAdmin.rpc("decrement_stock", {
            p_product_id: String(item.id),
            p_size: numericSize,
            p_qty: parseInt(item.quantity, 10) || 1,
          });

          if (rpcError) {
            console.warn(`[Stock] decrement_stock RPC warning for product ${item.id}:`, rpcError.message);
          } else if (success === false) {
            console.warn(`[Stock] Product ${item.id} size ${numericSize} had insufficient stock during fulfillment.`);
          }
        } catch (stockErr) {
          console.error(`[Stock] decrement_stock error for product ${item.id}:`, stockErr.message);
        }
      }
    }
  }
}

/**
 * Creates a Stripe Checkout Session with strict server-verified prices, offers, shipping, and inventory.
 */
exports.createCheckoutSession = async (req, res) => {
  try {
    const {
      items,
      customerEmail,
      customerName,
      shippingInfo,
      couponCode,
      deliveryOptionId,
      deliveryOptionName,
    } = req.body;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: "Cart items are required" });
    }

    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const rawIds = items.map((i) => (typeof i?.id === "string" ? i.id.trim() : ""));
    if (rawIds.some((id) => !UUID_RE.test(id))) {
      return res.status(400).json({ error: "Valid product IDs are required for all cart items" });
    }
    const productIds = [...new Set(rawIds)];

    // 1. Fetch authoritative products, sizes, offers, and delivery options from database
    const [prodRes, sizesRes, offersRes, delivRes] = await Promise.all([
      supabaseAdmin
        .from("products")
        .select("id, name, price, brand, main_image_url")
        .in("id", productIds),
      supabaseAdmin
        .from("product_sizes")
        .select("product_id, size, stock_quantity")
        .in("product_id", productIds),
      supabaseAdmin
        .from("offers")
        .select("id, type, target_product_id, code, discount_percentage, usage_limit, valid_until, status")
        .eq("status", "Active"),
      supabaseAdmin
        .from("delivery_options")
        .select("id, name, cost, status")
        .eq("status", "Active"),
    ]);

    if (prodRes.error || sizesRes.error || offersRes.error || delivRes.error) {
      const firstErr = prodRes.error || sizesRes.error || offersRes.error || delivRes.error;
      console.error("[Checkout] Failed to fetch checkout verification data:", firstErr.message);
      return res.status(500).json({ error: "Unable to verify checkout inventory and pricing" });
    }

    const dbProductMap = new Map((prodRes.data || []).map((p) => [p.id, p]));
    const dbSizes = sizesRes.data || [];
    const activeOffers = (offersRes.data || []).filter(isOfferValid);
    const activeFlashSales = activeOffers.filter((o) => o.type === "flash_sale");
    const activeDeliveries = delivRes.data || [];

    // 2. Validate every product exists, has sufficient stock, and compute authoritative post-flash-sale price
    let computedSubtotal = 0;
    const requestedQtyBySize = new Map();
    const verifiedItems = [];

    for (const clientItem of items) {
      const dbProduct = clientItem?.id ? dbProductMap.get(clientItem.id) : null;
      if (!dbProduct) {
        return res.status(400).json({
          error: `Product "${clientItem?.name || clientItem?.id || "unknown"}" is no longer available.`,
        });
      }

      const qty = Math.max(1, parseInt(clientItem.quantity, 10) || 1);
      const requestedSize = clientItem.size !== undefined && clientItem.size !== null ? String(clientItem.size) : "Standard";

      // Enforce stock check whenever product has size rows (never allow missing/"Standard" size bypass)
      const productSizeRows = dbSizes.filter((s) => s.product_id === dbProduct.id);
      if (productSizeRows.length > 0) {
        if (requestedSize === "Standard") {
          return res.status(400).json({
            error: `Please select a valid size for ${dbProduct.name}.`,
          });
        }
        const matchedSize = productSizeRows.find(
          (s) => String(s.size) === requestedSize || Number(s.size) === Number(requestedSize)
        );
        if (!matchedSize) {
          return res.status(400).json({
            error: `Size ${requestedSize} is not available for ${dbProduct.name}.`,
          });
        }
        const sizeKey = `${dbProduct.id}:${matchedSize.size}`;
        const accumulatedQty = (requestedQtyBySize.get(sizeKey) || 0) + qty;
        requestedQtyBySize.set(sizeKey, accumulatedQty);

        if (accumulatedQty > (matchedSize.stock_quantity || 0)) {
          return res.status(400).json({
            error: `Insufficient stock for ${dbProduct.name} (Size ${matchedSize.size}). Available: ${matchedSize.stock_quantity || 0}.`,
          });
        }
      }

      const basePrice = Number(dbProduct.price) || 0;
      const applicableFlashSale =
        activeFlashSales.find((s) => s.target_product_id === dbProduct.id) ||
        activeFlashSales.find((s) => s.target_product_id === null);

      const effectiveUnitPrice = applicableFlashSale
        ? Math.max(0, Number((basePrice * (1 - Number(applicableFlashSale.discount_percentage || 0) / 100)).toFixed(2)))
        : basePrice;

      computedSubtotal += effectiveUnitPrice * qty;

      verifiedItems.push({
        id: dbProduct.id,
        name: dbProduct.name,
        brand: dbProduct.brand || "Stride",
        price: effectiveUnitPrice,
        size: requestedSize,
        color: clientItem.color || "Default",
        quantity: qty,
        img: dbProduct.main_image_url || "",
      });
    }

    // 3. Server-side coupon / offer discount computation (NEVER trust req.body.appliedDiscount)
    let verifiedDiscount = 0;
    let appliedOfferRecord = null;
    if (couponCode && typeof couponCode === "string" && couponCode.trim()) {
      const normalizedCode = couponCode.trim().toLowerCase();
      appliedOfferRecord = activeOffers.find(
        (o) => o.code && o.code.trim().toLowerCase() === normalizedCode
      );
      if (!appliedOfferRecord) {
        return res.status(400).json({ error: "Invalid or expired coupon code." });
      }
      if (
        appliedOfferRecord.usage_limit !== null &&
        appliedOfferRecord.usage_limit !== undefined &&
        Number(appliedOfferRecord.usage_limit) <= 0
      ) {
        return res.status(400).json({ error: "This coupon code has reached its usage limit." });
      }
      const pct = Math.min(100, Math.max(0, Number(appliedOfferRecord.discount_percentage) || 0));
      if (appliedOfferRecord.type === "coupon") {
        const highestUnit = verifiedItems.reduce((maxP, item) => Math.max(maxP, item.price), 0);
        verifiedDiscount = Number((highestUnit * (pct / 100)).toFixed(2));
      } else if (appliedOfferRecord.type === "product") {
        const targetItem = verifiedItems.find((i) => i.id === appliedOfferRecord.target_product_id);
        if (targetItem) {
          verifiedDiscount = Number((targetItem.price * targetItem.quantity * (pct / 100)).toFixed(2));
        }
      }
    }

    // 4. Server-side shipping cost resolution from delivery_options
    let shippingCost = 0;
    let shippingLabel = "Standard Shipping";
    if (activeDeliveries.length > 0) {
      if (deliveryOptionId !== undefined || deliveryOptionName !== undefined) {
        const matchedDelivery = activeDeliveries.find(
          (d) =>
            (deliveryOptionId !== undefined && String(d.id) === String(deliveryOptionId)) ||
            (deliveryOptionName && d.name === deliveryOptionName)
        );
        if (!matchedDelivery) {
          return res.status(400).json({ error: "Selected shipping option is invalid or unavailable." });
        }
        shippingCost = Math.max(0, Number(matchedDelivery.cost) || 0);
        shippingLabel = matchedDelivery.name;
      } else {
        const defaultDelivery = activeDeliveries[0];
        shippingCost = Math.max(0, Number(defaultDelivery.cost) || 0);
        shippingLabel = defaultDelivery.name;
      }
    }

    const subtotalCents = Math.round(computedSubtotal * 100);
    const discountCents = Math.min(subtotalCents, Math.round(verifiedDiscount * 100));
    const shippingCents = Math.round(shippingCost * 100);
    const finalTotal = Number(((subtotalCents - discountCents + shippingCents) / 100).toFixed(2));

    // 5. Build authoritative Stripe line items (+ real Stripe coupon & shipping option)
    const lineItems = verifiedItems.map((item) => ({
      price_data: {
        currency: "usd",
        product_data: {
          name: item.name,
          images: item.img ? [item.img] : [],
          description: `Brand: ${item.brand} | Size: ${item.size} | Color: ${item.color}`,
          metadata: {
            productId: String(item.id),
            size: String(item.size),
            color: String(item.color),
          },
        },
        unit_amount: Math.round(item.price * 100),
      },
      quantity: item.quantity,
    }));

    let stripeDiscounts;
    if (discountCents > 0) {
      const stripeCoupon = await stripe.coupons.create({
        amount_off: discountCents,
        currency: "usd",
        duration: "once",
        name: appliedOfferRecord?.code ? `Promo ${appliedOfferRecord.code}` : "Promo Discount",
      });
      stripeDiscounts = [{ coupon: stripeCoupon.id }];
    }

    const stripeShippingOptions =
      shippingCents > 0
        ? [
            {
              shipping_rate_data: {
                type: "fixed_amount",
                fixed_amount: { amount: shippingCents, currency: "usd" },
                display_name: shippingLabel,
              },
            },
          ]
        : undefined;

    // 6. Validate redirect base URL against trusted allowlist
    const allowedClientUrls = (
      process.env.ALLOWED_CLIENT_URLS ||
      "http://localhost:5173,http://localhost:5000,https://stride-full-stack.vercel.app"
    )
      .split(",")
      .map((u) => u.trim());

    let clientUrl = process.env.CLIENT_URL || "https://stride-full-stack.vercel.app";
    if (req.headers.origin && allowedClientUrls.includes(req.headers.origin)) {
      clientUrl = req.headers.origin;
    }

    // Bind userId strictly from verified Firebase auth token when present (never trust raw body userId)
    const verifiedUid = req.user?.uid || "";
    const orderId = crypto.randomUUID();
    const cleanCustomerEmail = (req.user?.email || customerEmail || "").toLowerCase().trim();
    const cleanCustomerName = (customerName || req.user?.name || "Customer").trim();

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      line_items: lineItems,
      ...(stripeDiscounts ? { discounts: stripeDiscounts } : {}),
      ...(stripeShippingOptions ? { shipping_options: stripeShippingOptions } : {}),
      mode: "payment",
      customer_email: cleanCustomerEmail || undefined,
      client_reference_id: orderId,
      metadata: {
        orderId,
        userId: verifiedUid,
        customerName: cleanCustomerName,
        customerEmail: cleanCustomerEmail,
        couponId: appliedOfferRecord?.id ? String(appliedOfferRecord.id) : "",
        discount: (discountCents / 100).toFixed(2),
        shipping: (shippingCents / 100).toFixed(2),
        total: finalTotal.toFixed(2),
        stockItems: (() => {
          const compact = JSON.stringify(verifiedItems.map((i) => ({ id: i.id, size: i.size, quantity: i.quantity })));
          return compact.length <= 500 ? compact : "";
        })(),
      },
      success_url: `${clientUrl}/order-confirmation?session_id={CHECKOUT_SESSION_ID}&order_id=${orderId}`,
      cancel_url: `${clientUrl}/checkout`,
    });

    // 7. Store validated cart in Redis keyed by session.id (24hr TTL)
    const cartData = {
      orderId,
      sessionId: session.id,
      userId: verifiedUid || null,
      customerName: cleanCustomerName,
      customerEmail: cleanCustomerEmail || session.customer_email || "guest@stride.com",
      shippingInfo: shippingInfo || {},
      items: verifiedItems,
      couponId: appliedOfferRecord?.id || null,
      subtotal: subtotalCents / 100,
      discount: discountCents / 100,
      shippingCost: shippingCents / 100,
      total: finalTotal,
      createdAt: new Date().toISOString(),
    };

    try {
      await redisService.set(`checkout:session:${session.id}`, cartData, 86400);
    } catch (redisErr) {
      console.warn("[Checkout] Failed to cache checkout session in Redis:", redisErr.message);
    }

    res.status(200).json({ id: session.id, url: session.url });
  } catch (error) {
    console.error("[Checkout] Stripe Session Error:", error.message);
    res.status(500).json({ error: "Failed to initialize payment session" });
  }
};

/**
 * Stripe Webhook Handler: Idempotently creates order & decrements stock upon payment confirmation
 */
exports.handleStripeWebhook = async (req, res) => {
  const sig = req.headers["stripe-signature"];
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const isLocalDev = process.env.NODE_ENV === "development" && !process.env.VERCEL && !process.env.AWS_EXECUTION_ENV;

  if (!webhookSecret && !isLocalDev) {
    console.error("[Webhook Error] STRIPE_WEBHOOK_SECRET is not configured in hosted environment.");
    return res.status(503).json({ error: "Webhook verification not configured" });
  }

  let event;
  try {
    if (webhookSecret) {
      if (!sig) {
        return res.status(400).send("Webhook Error: Missing stripe-signature header");
      }
      event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);
    } else {
      console.warn("[Webhook] Dev-only warning: STRIPE_WEBHOOK_SECRET unset; parsing unverified body.");
      if (Buffer.isBuffer(req.body)) {
        event = JSON.parse(req.body.toString("utf8"));
      } else if (typeof req.body === "string") {
        event = JSON.parse(req.body);
      } else {
        event = req.body;
      }
    }
  } catch (err) {
    console.error("[Webhook Error] Signature or payload parsing failed:", err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  if (!event || !event.type) {
    return res.status(400).json({ error: "Malformed webhook event payload" });
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data?.object;
    const sessionId = session?.id;
    if (!sessionId) {
      return res.status(400).json({ error: "Missing session ID in webhook event" });
    }

    try {
      let orderId = session.client_reference_id || session.metadata?.orderId;
      if (!orderId) {
        try {
          const cached = await redisService.get(`checkout:session:${sessionId}`);
          if (cached?.orderId) orderId = cached.orderId;
        } catch (e) {}
      }

      if (orderId) {
        const { data: existingOrder } = await supabaseAdmin
          .from("orders")
          .select("id, status")
          .eq("id", orderId)
          .maybeSingle();

        if (existingOrder) {
          return res.status(200).json({ received: true, orderId: existingOrder.id });
        }
      }

      let cartData = null;
      try {
        cartData = await redisService.get(`checkout:session:${sessionId}`);
      } catch (e) {}

      if (!cartData) {
        const lineItemsList = await stripe.checkout.sessions.listLineItems(sessionId, {
          limit: 50,
          expand: ["data.price.product"],
        });
        const reconstructedItems = reconstructCartItemsFromStripe(
          lineItemsList.data || [],
          session.metadata?.stockItems
        );

        cartData = {
          sessionId,
          userId: session.metadata?.userId || null,
          couponId: session.metadata?.couponId || null,
          customerName: session.metadata?.customerName || session.customer_details?.name || "Customer",
          customerEmail: session.metadata?.customerEmail || session.customer_details?.email || session.customer_email || "guest@stride.com",
          items: reconstructedItems,
          total: (session.amount_total || 0) / 100,
        };
      }

      const itemsCount = cartData.items.reduce((sum, item) => sum + (item.quantity || 1), 0);
      const finalOrderId = orderId || cartData.orderId || crypto.randomUUID();
      const cleanEmail = (cartData.customerEmail || session.customer_details?.email || session.customer_email || "guest@stride.com").toLowerCase().trim();
      const cleanName = (cartData.customerName || session.customer_details?.name || "Customer").trim();
      const authoritativeTotal = Number(((session.amount_total ?? 0) / 100 || cartData.total || 0).toFixed(2));

      const { data: insertedOrder, error: insertError } = await insertOrderIdempotent({
        id: finalOrderId,
        stripe_session_id: sessionId,
        user_id: cartData.userId || session.metadata?.userId || null,
        full_name: cleanName,
        email: cleanEmail,
        total_amount: authoritativeTotal,
        items_count: itemsCount,
        items: cartData.items,
        status: "Processing",
        is_manual_override: false,
      });

      if (insertError) {
        if (insertError.code === "23505") {
          const { data: concurrentOrder } = await supabaseAdmin
            .from("orders")
            .select("id")
            .or(`id.eq.${finalOrderId},stripe_session_id.eq.${sessionId}`)
            .maybeSingle();
          if (concurrentOrder) {
            return res.status(200).json({ received: true, orderId: concurrentOrder.id });
          }
        }
        throw insertError;
      }

      await Promise.all([
        decrementOrderStock(cartData.items),
        decrementOfferUsage(cartData.couponId || session.metadata?.couponId),
      ]);

      try {
        await redisService.del(`checkout:session:${sessionId}`);
      } catch (e) {}

      return res.status(200).json({ received: true, orderId: insertedOrder.id });
    } catch (orderProcessError) {
      console.error("[Webhook] Order processing error:", orderProcessError.message);
      return res.status(500).json({ error: "Order processing failed" });
    }
  }

  return res.status(200).json({ received: true });
};

/**
 * Client query endpoint: Checks if a Stripe session is verified and returns authoritative order
 */
exports.getSessionStatus = async (req, res) => {
  const { sessionId } = req.params;

  if (!sessionId) {
    return res.status(400).json({ error: "Session ID is required" });
  }

  const cleanId = String(sessionId).trim();
  if (!/^cs_[a-zA-Z0-9_]{10,120}$/.test(cleanId)) {
    return res.status(400).json({ error: "Invalid Stripe session ID format" });
  }

  try {
    let session = null;
    try {
      session = await stripe.checkout.sessions.retrieve(cleanId, {
        expand: ["line_items.data.price.product"],
      });
    } catch (stripeErr) {
      console.warn("[SessionStatus] Stripe retrieve error:", stripeErr.message);
      return res.status(404).json({ error: "Order session not found" });
    }

    if (!session || session.payment_status !== "paid") {
      return res.status(200).json({
        paid: false,
        status: session ? session.status : "unpaid",
      });
    }

    let orderId = session.client_reference_id || session.metadata?.orderId || null;
    if (!orderId) {
      try {
        const cached = await redisService.get(`checkout:session:${cleanId}`);
        if (cached?.orderId) orderId = cached.orderId;
      } catch (e) {}
    }

    if (orderId) {
      const { data: order } = await supabaseAdmin
        .from("orders")
        .select("*")
        .eq("id", orderId)
        .maybeSingle();

      if (order) {
        return res.status(200).json({
          paid: true,
          status: "confirmed",
          order: sanitizeOrderForViewer(order, req.user),
        });
      }
    }

    let cartData = null;
    try {
      cartData = await redisService.get(`checkout:session:${cleanId}`);
    } catch (e) {}

    if (!cartData || !Array.isArray(cartData.items) || cartData.items.length === 0) {
      const reconstructedItems = reconstructCartItemsFromStripe(
        session.line_items?.data || [],
        session.metadata?.stockItems
      );

      const authoritativeTotal = (session.amount_total || 0) / 100;
      cartData = {
        sessionId: cleanId,
        userId: session.metadata?.userId || null,
        couponId: session.metadata?.couponId || null,
        customerName: session.metadata?.customerName || session.customer_details?.name || "Customer",
        customerEmail:
          session.metadata?.customerEmail ||
          session.customer_details?.email ||
          session.customer_email ||
          "customer@stride.com",
        items: reconstructedItems,
        total: authoritativeTotal,
      };
    }

    const itemsCount = cartData.items.reduce((sum, item) => sum + (item.quantity || 1), 0);
    if (!orderId) {
      orderId = session.client_reference_id || session.metadata?.orderId || cartData.orderId || crypto.randomUUID();
    }

    const { data: existingOrder } = await supabaseAdmin
      .from("orders")
      .select("*")
      .eq("id", orderId)
      .maybeSingle();

    if (existingOrder) {
      return res.status(200).json({
        paid: true,
        status: "confirmed",
        order: sanitizeOrderForViewer(existingOrder, req.user),
      });
    }

    const cleanEmail = (
      cartData.customerEmail ||
      session.customer_details?.email ||
      session.customer_email ||
      "customer@stride.com"
    )
      .toLowerCase()
      .trim();
    const cleanName = (cartData.customerName || session.customer_details?.name || "Customer").trim();
    const authoritativeTotal = Number(((session.amount_total ?? 0) / 100 || cartData.total || 0).toFixed(2));

    const { data: insertedOrder, error: insertError } = await insertOrderIdempotent({
      id: orderId,
      stripe_session_id: cleanId,
      user_id: cartData.userId || session.metadata?.userId || null,
      full_name: cleanName,
      email: cleanEmail,
      total_amount: authoritativeTotal,
      items_count: itemsCount,
      items: cartData.items,
      status: "Processing",
      is_manual_override: false,
    });

    if (insertError?.code === "23505") {
      const { data: concurrentOrder } = await supabaseAdmin
        .from("orders")
        .select("*")
        .or(`id.eq.${orderId},stripe_session_id.eq.${cleanId}`)
        .maybeSingle();
      if (concurrentOrder) {
        return res.status(200).json({
          paid: true,
          status: "confirmed",
          order: sanitizeOrderForViewer(concurrentOrder, req.user),
        });
      }
    }

    if (insertError) {
      throw insertError;
    }

    if (insertedOrder) {
      await Promise.all([
        decrementOrderStock(cartData.items),
        decrementOfferUsage(cartData.couponId || session.metadata?.couponId),
      ]);

      try {
        await redisService.del(`checkout:session:${cleanId}`);
      } catch (e) {}

      return res.status(200).json({
        paid: true,
        status: "confirmed",
        order: sanitizeOrderForViewer(insertedOrder, req.user),
      });
    }

    return res.status(404).json({ error: "Order session not found" });
  } catch (err) {
    console.error("[SessionStatus] Error checking session status:", err.message);
    return res.status(500).json({ error: "Failed to retrieve order status" });
  }
};

/**
 * Authenticated customer order history (replaces direct client queries on orders table)
 */
exports.getMyOrders = async (req, res) => {
  try {
    const uid = req.user?.uid;
    const verifiedEmail = req.user?.email_verified === true
      ? (req.user?.email || "").trim().toLowerCase()
      : "";

    if (!uid && !verifiedEmail) {
      return res.status(200).json({ success: true, orders: [] });
    }

    if (uid && verifiedEmail) {
      const safeEmailFilter = verifiedEmail.replace(/["\\]/g, "");
      const resWithUid = await supabaseAdmin
        .from("orders")
        .select("*")
        .or(`user_id.eq.${uid},email.ilike."${safeEmailFilter}"`)
        .order("created_at", { ascending: false });

      if (!resWithUid.error) {
        return res.status(200).json({ success: true, orders: resWithUid.data || [] });
      }
      if (resWithUid.error.code !== "42703") {
        throw resWithUid.error;
      }
    }

    if (uid && !verifiedEmail) {
      const resUidOnly = await supabaseAdmin
        .from("orders")
        .select("*")
        .eq("user_id", uid)
        .order("created_at", { ascending: false });

      if (resUidOnly.error) {
        if (resUidOnly.error.code === "42703") {
          return res.status(200).json({ success: true, orders: [] });
        }
        throw resUidOnly.error;
      }
      return res.status(200).json({ success: true, orders: resUidOnly.data || [] });
    }

    const { data, error } = await supabaseAdmin
      .from("orders")
      .select("*")
      .ilike("email", verifiedEmail)
      .order("created_at", { ascending: false });

    if (error) throw error;

    return res.status(200).json({ success: true, orders: data || [] });
  } catch (err) {
    console.error("[GetMyOrders] Error fetching customer orders:", err.message);
    return res.status(500).json({ error: "Failed to retrieve customer orders" });
  }
};
