import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { useCart } from "../../context/CartContext";
import Coupon from "../../components/ECommerce/Coupon";
import ProductCards from "../../components/ECommerce/ProductCards";
import SkeletonAnimation from "../../components/UI/SkeletonAnimation";
import SEO from "../../components/SEO/SEO";
import styles from "./ShoppingCart.module.css";
import { optimizeCloudinaryUrl } from "../../utils/imageOptimizer";

const parseProductTags = (tags) => {
  if (Array.isArray(tags)) {
    return tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean);
  }
  if (typeof tags === "string") {
    return tags
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
  }
  return [];
};

export default function ShoppingCart() {
  const { cartItems, setCartItems, updateQuantity, discount, setDiscount } = useCart();
  const [recommendations, setRecommendations] = useState([]);
  const [loadingRecs, setLoadingRecs] = useState(false);
  const cartRecKey = JSON.stringify(
    cartItems.map((item) => ({
      id: item.id,
      brand: item.brand,
      tags: item.tags,
      price: item.price,
    })),
  );

  // 1. Calculations
  const subtotal = cartItems.reduce(
    (acc, item) => acc + item.price * (item.quantity || 1),
    0,
  );
  const finalTotal = Math.max(0, subtotal - discount);

  // 2. Handlers
  const handleQuantityChange = (index, delta) => {
    updateQuantity(index, delta);
  };

  const handleRemove = (index) => {
    const newCart = [...cartItems];
    newCart.splice(index, 1);
    setCartItems(newCart);
    localStorage.setItem("strideCart", JSON.stringify(newCart));

    // Reset discount if cart is completely emptied
    if (newCart.length === 0) {
      setDiscount(0);
      localStorage.removeItem("strideDiscount");
      localStorage.removeItem("strideAppliedOffer");
      if (window.resetCouponComponent) window.resetCouponComponent();
    }
  };

  // 3. Dynamic "You May Also Like" Logic
  useEffect(() => {
    const fetchRecs = async () => {
      let currentCart = [];
      try {
        const parsed = JSON.parse(cartRecKey);
        if (Array.isArray(parsed)) currentCart = parsed;
      } catch {
        /* ignore invalid cart key */
      }
      if (currentCart.length === 0) {
        setRecommendations([]);
        return;
      }

      setLoadingRecs(true);
      try {
        if (!window.supabase) throw new Error("Database not connected");

        // Fetch a larger pool of products to allow richer scoring
        const { data, error } = await window.supabase
          .from("products")
          .select("id, brand, name, price, tags, main_image_url, created_at, reviews(rating)")
          .limit(30);

        if (error) throw error;

        const cartIds = new Set(currentCart.map((item) => item.id));
        const cartBrands = new Set(currentCart.map((item) => item.brand));
        const cartTags = new Set(
          currentCart.flatMap((item) => parseProductTags(item.tags)),
        );

        // Calculate average price of items currently in cart
        const cartAvgPrice =
          currentCart.reduce((sum, item) => sum + item.price, 0) /
          currentCart.length;

        // Fetch User's overall browsing history safely
        let history = [];
        try {
          const existing = localStorage.getItem("stride_view_history");
          const parsed = existing ? JSON.parse(existing) : [];
          if (Array.isArray(parsed)) history = parsed;
        } catch {
          history = [];
        }

        const brandCounts = {};
        const tagCounts = {};
        history.forEach((p) => {
          if (p.brand) brandCounts[p.brand] = (brandCounts[p.brand] || 0) + 1;
          parseProductTags(p.tags).forEach((t) => {
            tagCounts[t] = (tagCounts[t] || 0) + 1;
          });
        });
        const historyIds = new Set(history.map((h) => h.id));

        // Score each candidate product in the pool using the AI recommendation engine
        const scoredRecs = (data || [])
          .filter((p) => !cartIds.has(p.id)) // Strictly exclude items already in the cart
          .map((product) => {
            let score = 0;

            // Brand affinity: same brand as any item in the cart (+4 points)
            if (product.brand && cartBrands.has(product.brand)) {
              score += 4;
            }

            // Tag affinity: shared tags with cart items (+2 points per matching tag, max +6)
            const pTags = parseProductTags(product.tags);
            let cartTagMatches = 0;
            pTags.forEach((t) => {
              if (cartTags.has(t)) cartTagMatches++;
              if (tagCounts[t]) score += tagCounts[t] * 1.2;
            });
            score += Math.min(6, cartTagMatches * 2);

            // History Match: User's general brand interest (+1.5 points per past view)
            if (product.brand && brandCounts[product.brand]) {
              score += brandCounts[product.brand] * 1.5;
            }

            // Price proximity to cart average (max +4 points)
            if (product.price && cartAvgPrice > 0) {
              const priceDiffRatio =
                Math.abs(product.price - cartAvgPrice) / cartAvgPrice;
              score += Math.max(0, 4 - priceDiffRatio * 4);
            }

            // Penalty for recently viewed items to encourage discovery
            if (historyIds.has(product.id)) {
              score -= 3;
            }

            // Exploration noise factor
            score += Math.random() * 0.3;

            return { product, score };
          });

        // Sort by score descending and pick top 4 items to keep the section full and premium
        scoredRecs.sort((a, b) => b.score - a.score);
        const recommended = scoredRecs.map((sr) => sr.product).slice(0, 4);

        setRecommendations(recommended);
      } catch (err) {
        console.error("AI Cart recommendations failed:", err);
        setRecommendations([]);
      } finally {
        setLoadingRecs(false);
      }
    };

    if (window.supabase) {
      fetchRecs();
    } else {
      window.addEventListener("supabaseInitialized", fetchRecs);
      return () => window.removeEventListener("supabaseInitialized", fetchRecs);
    }
  }, [cartRecKey]);

  return (
    <main className={styles["shopping-cart-page"]}>
      <SEO
        title="Your Shopping Cart"
        description="Review selected sneakers, calculate shipping, apply promo coupon codes, and proceed to secure Stripe checkout."
        canonicalUrl="/cart"
      />
      <div className={styles["page-banner"]}>
        <h2>SHOPPING CART</h2>
      </div>

      <div className="container">
        {cartItems.length === 0 ? (
          <div className={styles["cart-page-empty"]}>
            <i className="bi bi-cart-x"></i>
            <h3>YOUR CART IS EMPTY.</h3>
            <p>
              Before proceed to checkout you must add some products to your
              shopping cart.
              <br />
              You will find a lot of interesting products on our "Shop" page.
            </p>
            <Link to="/products" className={styles["return-shop-btn"]}>
              RETURN TO SHOP
            </Link>
          </div>
        ) : (
          <div className={styles["cart-page-filled"]}>
            <div className={styles["cart-table-header"]}>
              <div className={styles["col-product"]}>PRODUCT</div>
              <div
                className={`${styles["col-price"]} ${styles["text-center"]}`}
              >
                PRICE
              </div>
              <div className={`${styles["col-qty"]} ${styles["text-center"]}`}>
                QUANTITY
              </div>
              <div
                className={`${styles["col-total"]} ${styles["text-center"]}`}
              >
                TOTAL
              </div>
            </div>

            <div className={styles["cart-page-items"]}>
              {cartItems.map((item, index) => {
                const itemTotal = item.price * (item.quantity || 1);
                return (
                  <div
                    key={`${item.id}-${index}`}
                    className={styles["cart-page-item"]}
                  >
                    <div className={styles["col-product-wrap"]}>
                      <img
                        src={optimizeCloudinaryUrl(item.img, 240)}
                        alt={item.name}
                        width={96}
                        height={96}
                        loading="lazy"
                        decoding="async"
                        onError={(e) => {
                          e.currentTarget.onerror = null;
                          e.currentTarget.src = "/images/logos/stride_logo_dark.png";
                        }}
                      />
                      <div className={styles["product-info"]}>
                        <p className={styles["product-brand-tag"]}>
                          {item.brand}
                        </p>
                        <h4>{item.name}</h4>
                        <p>
                          Size: <strong>{item.size || "Standard"}</strong> |
                          Color: <strong>{item.color || "Default"}</strong>
                        </p>
                        <div className={styles["product-actions"]}>
                          <button
                            onClick={() => handleRemove(index)}
                            title="Remove Item"
                          >
                            <i className="bi bi-trash"></i>
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className={styles["col-price-wrap"]}>
                      <span className={styles["price-current"]}>
                        {window.formatPrice
                          ? window.formatPrice(item.price)
                          : `$${item.price.toFixed(2)}`}
                      </span>
                    </div>

                    <div className={styles["col-qty-wrap"]}>
                      <div className={styles["quantity-control"]}>
                        <button
                          className={styles["qty-btn"]}
                          onClick={() => handleQuantityChange(index, -1)}
                        >
                          <i className="bi bi-dash"></i>
                        </button>
                        <span className={styles["qty-value"]}>
                          {item.quantity || 1}
                        </span>
                        <button
                          className={styles["qty-btn"]}
                          onClick={() => handleQuantityChange(index, 1)}
                        >
                          <i className="bi bi-plus"></i>
                        </button>
                      </div>
                    </div>

                    <div className={styles["col-total-wrap"]}>
                      {window.formatPrice
                        ? window.formatPrice(itemTotal)
                        : `$${itemTotal.toFixed(2)}`}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className={styles["cart-bottom-section"]}>
              <div className={styles["cart-notes-spacer"]}>
                <Coupon />
              </div>

              <div className={styles["cart-totals"]}>
                {discount > 0 && (
                  <div className={styles["cart-discount-row"]}>
                    <span className={styles.label}>DISCOUNT:</span>
                    <span className={styles.value}>
                      -
                      {window.formatPrice
                        ? window.formatPrice(discount)
                        : `$${discount.toFixed(2)}`}
                    </span>
                  </div>
                )}

                <div className={styles["subtotal-row"]}>
                  <span className={styles.label}>SUBTOTAL:</span>
                  <div className={styles["price-wrapper"]}>
                    {discount > 0 && (
                      <span className={styles["original-total"]}>
                        {window.formatPrice
                          ? window.formatPrice(subtotal)
                          : `$${subtotal.toFixed(2)}`}
                      </span>
                    )}
                    <span className={styles.value}>
                      {window.formatPrice
                        ? window.formatPrice(finalTotal)
                        : `$${finalTotal.toFixed(2)}`}
                    </span>
                  </div>
                </div>

                <Link to="/checkout" className={styles["checkout-btn"]}>
                  Check Out
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Dynamic Suggestions (Only shows if cart has items AND recommendations exist) */}
      {cartItems.length > 0 && (loadingRecs || recommendations.length > 0) && (
        <section className={styles["related-products-section"]}>
          <div className="container">
            <div className={styles["section-header"]}>
              <h2 className={styles["section-title"]}>You May Also Like</h2>
            </div>
            <div className={styles["featured-products-override"]}>
              {loadingRecs ? (
                <SkeletonAnimation count={4} />
              ) : (
                recommendations.map((p, i) => (
                  <ProductCards key={p.id} product={p} index={i} />
                ))
              )}
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
