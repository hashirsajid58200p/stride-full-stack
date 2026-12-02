import { memo, useState, useEffect, useRef, useCallback } from "react";
import { Link } from "react-router-dom";
import styles from "./ProductCards.module.css";
import { useCurrency } from "../../../context/CurrencyContext";
import { useOffers } from "../../../context/OfferContext";
import { useUserRole } from "../../../hooks/useUserRole";
import { createProductSlug } from "../../../utils/slugify";
import { getAdminTestConfig } from "../../../utils/testConfig";
import { optimizeCloudinaryUrl } from "../../../utils/imageOptimizer";
import { WishlistEngine } from "../../../utils/wishlistEngine";
import { loadFirebase } from "../../../utils/firebaseLoader";

function ProductCards({ product, index }) {
  useCurrency();
  const { getDiscountedPrice, getProductFlashSale } = useOffers();
  const { user: authUser } = useUserRole();
  const [isWished, setIsWished] = useState(false);
  const imgRef = useRef(null);

  // ==========================================
  // LOGIC 1: Data Parsing (Badges, Datasets)
  // ==========================================
  const tagsArray = product.tags
    ? product.tags.split(",").map((t) => t.trim()).filter(Boolean)
    : [];

  const categoryDataString = tagsArray
    .map((t) => t.toLowerCase().replace(/\s+/g, "-"))
    .join(" ");
  const brandDataString = product.brand
    ? product.brand.trim().toLowerCase().replace(/\s+/g, "-")
    : "";
  const sizeDataString = Array.isArray(product.sizes)
    ? product.sizes.join(",")
    : product.product_sizes
      ? product.product_sizes.map((s) => s.size).join(",")
      : "";

  // ==========================================
  // LOGIC 2: Rating Calculation (supports pre-aggregated API fields or nested reviews)
  // ==========================================
  let reviewCount = 0;
  let avgRating = 0;

  if (typeof product.review_count === "number") {
    reviewCount = product.review_count;
    avgRating = Number(product.avg_rating) || 0;
  } else if (product.reviews && product.reviews.length > 0) {
    reviewCount = product.reviews.length;
    const totalRating = product.reviews.reduce(
      (sum, rev) => sum + rev.rating,
      0,
    );
    avgRating = Math.round(totalRating / reviewCount);
  }

  // ==========================================
  // LOGIC 3: Wishlist Sync (shared AuthRoleContext, no per-card listener)
  // ==========================================
  const checkWishlistStatus = useCallback(() => {
    setIsWished(WishlistEngine.isSpecificWished(product.id, "Default"));
  }, [product.id]);

  useEffect(() => {
    const t = setTimeout(checkWishlistStatus, 0);
    window.addEventListener("wishlistUpdated", checkWishlistStatus);

    return () => {
      clearTimeout(t);
      window.removeEventListener("wishlistUpdated", checkWishlistStatus);
    };
  }, [checkWishlistStatus, authUser?.uid]);

  // ==========================================
  // LOGIC 4: Handle Wishlist Click
  // ==========================================
  const handleWishlistToggle = async (e) => {
    e.preventDefault();
    e.stopPropagation();

    // Admin Testing Lab Restriction
    const userRole = localStorage.getItem("userRole");
    if (userRole === "admin") {
      const testConfig = getAdminTestConfig();
      if (!testConfig.allowWishlist) {
        if (window.showToast) window.showToast("Admin restricted: 'Allow Wishlist Action' is turned OFF in Testing Lab.", "warning");
        return;
      }
    }

    let currentUser = authUser || window.auth?.currentUser;
    if (!currentUser) {
      const fb = await loadFirebase().catch(() => null);
      currentUser = fb?.auth?.currentUser;
    }

    if (!currentUser) {
      if (window.showToast) {
        window.showToast("Please sign in to save items to your wishlist", "info");
      }
      const currentPath = window.location.pathname + window.location.search;
      window.location.href = `/login?redirect=${encodeURIComponent(currentPath)}`;
      return;
    }

    const isNowWished = WishlistEngine.toggleFromCard(product);
    setIsWished(isNowWished);
  };

  // ==========================================
  // LOGIC 5: Redundant JS Hover (Preserved)
  // ==========================================
  const handleMouseEnter = () => {
    if (imgRef.current) imgRef.current.style.transform = "scale(1.1)";
  };

  const handleMouseLeave = () => {
    if (imgRef.current) imgRef.current.style.transform = "scale(1)";
  };

  return (
    <div
      className={styles["product-card"]}
      data-index={index}
      data-category={categoryDataString}
      data-brand={brandDataString}
      data-price={product.price}
      data-sizes={sizeDataString}
    >
      <div
        className={styles["product-image"]}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
      >
        <div className={styles["badge-container"]}>
          {tagsArray.map((tag) => {
            if (tag.toLowerCase() === "new arrival") {
              return (
                <span key={tag} className={styles["badge-new"]}>
                  New Arrival
                </span>
              );
            } else if (tag.toLowerCase() === "on sale") {
              return (
                <span
                  key={tag}
                  className={styles["badge-tag"]}
                  style={{ background: "#ef4444" }}
                >
                  Sale
                </span>
              );
            } else {
              return (
                <span key={tag} className={styles["badge-tag"]}>
                  {tag}
                </span>
              );
            }
          })}
        </div>

        <img
          ref={imgRef}
          src={optimizeCloudinaryUrl(product.main_image_url, 600)}
          alt={product.name}
          loading="lazy"
          decoding="async"
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = "/images/logos/stride_logo_dark.png";
          }}
        />
        <div className={styles["product-overlay"]}></div>
      </div>

      <div className={styles["product-content"]}>
        <div className={styles["product-info"]}>
          <div className={styles["product-header"]}>
            <div className={styles["name-container"]}>
              <span className={styles["product-brand"]}>{product.brand}</span>
              <h3 className={styles["product-name"]}>{product.name}</h3>
            </div>
            <button
              className={`${styles["action-btn-wishlist"]} ${isWished ? styles.active : ""}`}
              aria-label="Add to wishlist"
              title="Wishlist"
              onClick={handleWishlistToggle}
            >
              {isWished ? (
                <i className="bi bi-heart-fill"></i>
              ) : (
                <i className="bi bi-heart"></i>
              )}
            </button>
          </div>

          <div className={styles["product-stars"]}>
            {[1, 2, 3, 4, 5].map((star) => (
              <i
                key={star}
                className={`bi ${star <= avgRating ? "bi-star-fill" : "bi-star"}`}
              ></i>
            ))}
            <span className={styles["review-count"]}>({reviewCount})</span>
          </div>

          {getProductFlashSale(product) ? (
            <div className={styles["price-container"]}>
              <span className={styles["old-price"]}>
                {typeof window.formatPrice === "function"
                  ? window.formatPrice(product.price)
                  : `$${product.price.toFixed(2)}`}
              </span>
              <span className={styles["new-price"]}>
                {typeof window.formatPrice === "function"
                  ? window.formatPrice(getDiscountedPrice(product))
                  : `$${getDiscountedPrice(product).toFixed(2)}`}
              </span>
            </div>
          ) : (
            <p className={styles["product-price"]}>
              {typeof window.formatPrice === "function"
                ? window.formatPrice(product.price)
                : `$${product.price.toFixed(2)}`}
            </p>
          )}
        </div>

        <div className={styles["product-actions"]}>
          <Link
            to={`/products/${createProductSlug(product)}`}
            className={styles["action-btn-view"]}
            title="View Details"
          >
            View Details
          </Link>
        </div>
      </div>
    </div>
  );
}

export default memo(ProductCards);
