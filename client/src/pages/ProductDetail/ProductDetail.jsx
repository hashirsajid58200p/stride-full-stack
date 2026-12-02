import { useState, useEffect, useRef, useCallback } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useCart } from "../../context/CartContext";
import ProductCards from "../../components/ECommerce/ProductCards";
import Reviews from "../../components/ECommerce/Reviews";
import SkeletonAnimation from "../../components/UI/SkeletonAnimation";
import SEO from "../../components/SEO/SEO";
import { createProductSlug, extractIdFromSlug } from "../../utils/slugify";
import styles from "./ProductDetail.module.css";
import { useCurrency } from "../../context/CurrencyContext";
import { useOffers } from "../../context/OfferContext";
import { getAdminTestConfig } from "../../utils/testConfig";
import { optimizeCloudinaryUrl } from "../../utils/imageOptimizer";
import { WishlistEngine } from "../../utils/wishlistEngine";
import { loadFirebase, whenFirebaseReady } from "../../utils/firebaseLoader";
import { setBodyScrollLock } from "../../utils/scrollLock";

const getColorHexFallback = (colorStr) => {
  const str = colorStr.toLowerCase().replace(/\s|-/g, "");
  const shades = {
    red: "#ff0000",
    blue: "#0000ff",
    yellow: "#ffff00",
    green: "#008000",
    orange: "#ffa500",
    purple: "#800080",
    pink: "#ffc0cb",
    brown: "#a52a2a",
    black: "#000000",
    white: "#ffffff",
    gray: "#808080",
    grey: "#808080",
    maroon: "#800000",
    crimson: "#dc143c",
    scarlet: "#ff2400",
    navy: "#000080",
    navyblue: "#000080",
    skyblue: "#87ceeb",
    royalblue: "#4169e1",
    mustard: "#ffdb58",
    gold: "#ffd700",
    lemon: "#fff700",
    olive: "#808000",
    lime: "#00ff00",
    emerald: "#50c878",
    coral: "#ff7f50",
    peach: "#ffdab9",
    tangerine: "#f28500",
    violet: "#ee82ee",
    lavender: "#e6e6fa",
    magenta: "#ff00ff",
    hotpink: "#ff69b4",
    rose: "#ff007f",
    fuchsia: "#ff00ff",
    chocolate: "#d2691e",
    tan: "#d2b48c",
    beige: "#f5f5dc",
    charcoal: "#36454f",
    jetblack: "#0a0a0a",
    ivory: "#fffff0",
    offwhite: "#faf9f6",
    silver: "#c0c0c0",
    slate: "#708090",
  };
  if (shades[str]) return shades[str];
  for (const [key, hex] of Object.entries(shades)) {
    if (str.includes(key)) return hex;
  }
  return "#808080";
};

export default function ProductDetail() {
  useCurrency();
  const { getDiscountedPrice, getProductFlashSale } = useOffers();
  const { slug } = useParams();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { setCartItems } = useCart();

  const rawId = searchParams.get("id");
  const extractedId = slug ? extractIdFromSlug(slug) : null;
  const productId = extractedId || (rawId ? rawId.split("|")[0] : null);
  const preselectedColor =
    rawId && rawId.includes("|") ? rawId.split("|")[1] : null;

  // States
  const [product, setProduct] = useState(null);
  const [relatedProducts, setRelatedProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Selection States
  const [activeColor, setActiveColor] = useState(null);
  const [activeSize, setActiveSize] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [mainImage, setMainImage] = useState("");
  const [allImages, setAllImages] = useState([]);
  const [imgOpacity, setImgOpacity] = useState(1);

  // Derived / Global States
  const [isWished, setIsWished] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  // Lightbox Zoom & Pan States
  const [zoomScale, setZoomScale] = useState(1);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });

  const overlayRef = useRef(null);
  const touchStartDistRef = useRef(null);
  const touchStartScaleRef = useRef(1);

  // Computed Rating
  let reviewCount = 0;
  let avgRating = 0;
  if (product && product.reviews && product.reviews.length > 0) {
    reviewCount = product.reviews.length;
    const totalRating = product.reviews.reduce(
      (sum, rev) => sum + rev.rating,
      0,
    );
    avgRating = Math.round(totalRating / reviewCount);
  }

  const handleCloseLightbox = () => {
    setIsLightboxOpen(false);
    setZoomScale(1);
    setDragOffset({ x: 0, y: 0 });
    setIsDragging(false);
  };

  // Close Modals / Lightbox on Escape key press
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        handleCloseLightbox();
        setIsModalOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Coordinate body scroll lock when Size Guide modal or Lightbox is open
  useEffect(() => {
    setBodyScrollLock("pdp-overlay", isModalOpen || isLightboxOpen);
    return () => setBodyScrollLock("pdp-overlay", false);
  }, [isModalOpen, isLightboxOpen]);

  // Canonical Slug Redirection for legacy ?id= URLs (preserving hash e.g. #reviews)
  useEffect(() => {
    if (product && rawId && !slug) {
      const canonicalSlug = createProductSlug(product);
      const hash = location.hash || window.location.hash || "";
      navigate(`/products/${canonicalSlug}${hash}`, { replace: true });
    }
  }, [product, rawId, slug, location.hash, navigate]);

  // Passive wheel zoom listener on Lightbox Overlay
  useEffect(() => {
    const overlay = overlayRef.current;
    if (!overlay) return;

    const handleWheel = (e) => {
      e.preventDefault();
      const delta = e.deltaY;
      setZoomScale((prev) => {
        const next = Math.max(1, Math.min(4, prev + (delta < 0 ? 0.15 : -0.15)));
        if (next === 1) setDragOffset({ x: 0, y: 0 });
        return next;
      });
    };

    overlay.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      overlay.removeEventListener("wheel", handleWheel);
    };
  }, [isLightboxOpen]);

  // Panning & dragging handlers
  const handleMouseDown = (e) => {
    if (zoomScale <= 1) return;
    setIsDragging(true);
    setDragStart({ x: e.clientX - dragOffset.x, y: e.clientY - dragOffset.y });
  };

  const handleMouseMove = (e) => {
    if (!isDragging) return;
    setDragOffset({
      x: e.clientX - dragStart.x,
      y: e.clientY - dragStart.y,
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  // Touch Panning & pinching gestures
  const handleTouchStart = (e) => {
    if (e.touches.length === 2) {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      touchStartDistRef.current = dist;
      touchStartScaleRef.current = zoomScale;
      setIsDragging(false);
    } else if (e.touches.length === 1 && zoomScale > 1) {
      setIsDragging(true);
      setDragStart({
        x: e.touches[0].clientX - dragOffset.x,
        y: e.touches[0].clientY - dragOffset.y,
      });
    }
  };

  const handleTouchMove = (e) => {
    if (e.touches.length === 2 && touchStartDistRef.current) {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      const ratio = dist / touchStartDistRef.current;
      setZoomScale(() => {
        const next = Math.max(1, Math.min(4, touchStartScaleRef.current * ratio));
        if (next === 1) setDragOffset({ x: 0, y: 0 });
        return next;
      });
    } else if (e.touches.length === 1 && isDragging) {
      setDragOffset({
        x: e.touches[0].clientX - dragStart.x,
        y: e.touches[0].clientY - dragStart.y,
      });
    }
  };

  const handleTouchEnd = () => {
    setIsDragging(false);
    touchStartDistRef.current = null;
  };

  // 1. Initial Fetch
  useEffect(() => {
    if (!productId) {
      const t = setTimeout(() => setLoading(false), 0);
      return () => clearTimeout(t);
    }

    const fetchProductData = async () => {
      try {
        if (!window.supabase) throw new Error("Database not connected.");

        const [mainRes, relatedRes] = await Promise.all([
          window.supabase
            .from("products")
            .select("id, brand, name, description, price, tags, main_image_url, created_at, product_colors (*), product_sizes (*), reviews (rating)")
            .eq("id", productId)
            .single(),
          window.supabase
            .from("products")
            .select("id, brand, name, price, tags, main_image_url, created_at, reviews(rating)")
            .neq("id", productId)
            .limit(30),
        ]);

        const { data, error: fetchError } = mainRes;
        if (fetchError) throw fetchError;

        setProduct(data);

        // Setup Images and Colors
        let initialImage = data.main_image_url;
        let imagesArray = [data.main_image_url];
        let initialColor = {
          name: "Default",
          code: null,
          image: data.main_image_url,
        };

        if (data.product_colors && data.product_colors.length > 0) {
          const defaultColor = data.product_colors[0];
          initialColor = {
            name: defaultColor.color_name,
            code: defaultColor.color_code,
            image: defaultColor.image_url,
          };

          if (preselectedColor) {
            const found = data.product_colors.find(
              (c) => c.color_name === preselectedColor,
            );
            if (found)
              initialColor = {
                name: found.color_name,
                code: found.color_code,
                image: found.image_url,
              };
          }

          initialImage = initialColor.image;
          data.product_colors.forEach((c) => {
            if (c.image_url !== data.main_image_url)
              imagesArray.push(c.image_url);
          });
        }

        setMainImage(initialImage);
        setAllImages(imagesArray);
        setActiveColor(initialColor);

        // Setup Sizes
        if (data.product_sizes && data.product_sizes.length > 0) {
          const sorted = data.product_sizes.toSorted(
            (a, b) => parseFloat(a.size) - parseFloat(b.size),
          );
          const firstAvailable = sorted.find((s) => s.stock_quantity > 0);
          if (firstAvailable) setActiveSize(firstAvailable.size);
        }

        // Use concurrently fetched related products pool
        const relatedPool = relatedRes?.data;

        if (relatedPool && relatedPool.length > 0) {
          try {
            let history = [];
            try {
              const existing = localStorage.getItem("stride_view_history");
              const parsed = existing ? JSON.parse(existing) : [];
              if (Array.isArray(parsed)) history = parsed;
            } catch {
              history = [];
            }

            const parseTags = (tags) =>
              typeof tags === "string"
                ? tags.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean)
                : [];
            const currentTags = new Set(parseTags(data.tags));

            // 1. Build User Preferences Profile from history
            const brandCounts = {};
            const tagCounts = {};
            history.forEach((p) => {
              if (p.brand) brandCounts[p.brand] = (brandCounts[p.brand] || 0) + 1;
              parseTags(p.tags).forEach((t) => {
                tagCounts[t] = (tagCounts[t] || 0) + 1;
              });
            });
            const historyIds = new Set(history.map((p) => p.id));

            // 2. Score each candidate product in the pool
            const scoredRelated = relatedPool.map((product) => {
              let score = 0;
              const pTags = parseTags(product.tags);

              // Context Match: Shared tags or Same Brand as CURRENT product (primary weight)
              let currentTagMatches = 0;
              pTags.forEach((t) => {
                if (currentTags.has(t)) currentTagMatches++;
                if (tagCounts[t]) score += tagCounts[t] * 1.2;
              });
              score += Math.min(6, currentTagMatches * 3);
              if (product.brand && product.brand === data.brand) score += 6;

              // History Match: User's general brand interest (+1.5 points per past view)
              if (product.brand && brandCounts[product.brand]) {
                score += brandCounts[product.brand] * 1.5;
              }

              // Price proximity to CURRENT product (max +4 points)
              if (product.price && data.price > 0) {
                const priceDiffRatio = Math.abs(product.price - data.price) / data.price;
                score += Math.max(0, 4 - priceDiffRatio * 4);
              }

              // Penalty for items already in history to encourage discovery
              if (historyIds.has(product.id)) {
                score -= 3;
              }

              // Exploration noise factor
              score += Math.random() * 0.2;

              return { product, score };
            });

            // 3. Sort by score descending and take top 4 items
            scoredRelated.sort((a, b) => b.score - a.score);
            const recommendedRelated = scoredRelated.map((sr) => sr.product).slice(0, 4);
            setRelatedProducts(recommendedRelated);
          } catch (err) {
            console.error("AI Related Products scoring failed, fallback to brand/category match:", err);
            const fallback = relatedPool
              .filter((p) => p.brand === data.brand || p.category === data.category)
              .slice(0, 4);
            setRelatedProducts(fallback.length > 0 ? fallback : relatedPool.slice(0, 4));
          }
        } else {
          setRelatedProducts([]);
        }

        // Update Document Title
        document.title = `${data.name} | Stride`;
      } catch (err) {
        console.error("Fetch Error:", err);
        setError(true);
      } finally {
        setLoading(false);
      }
    };

    if (window.supabase) fetchProductData();
    else {
      window.addEventListener("supabaseInitialized", fetchProductData);
      return () =>
        window.removeEventListener("supabaseInitialized", fetchProductData);
    }
  }, [productId, preselectedColor]);

  // 1.1. Scroll to top when product ID changes
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [productId]);

  // 1.2. Track viewed product in local storage
  useEffect(() => {
    if (product && product.id) {
      try {
        const historyKey = "stride_view_history";
        const existing = localStorage.getItem(historyKey);
        let history = existing ? JSON.parse(existing) : [];
        history = history.filter((p) => p.id !== product.id);
        history.unshift({
          id: product.id,
          brand: product.brand || "",
          category: product.category || "",
          price: product.price || 0,
          name: product.name || "",
        });
        if (history.length > 15) {
          history = history.slice(0, 15);
        }
        localStorage.setItem(historyKey, JSON.stringify(history));
      } catch (err) {
        console.error("Error tracking product view:", err);
      }
    }
  }, [product]);

  // 1.5. Scroll to hash target (e.g. #reviews) if present once product content has rendered
  useEffect(() => {
    const activeHash = location.hash || window.location.hash;
    if (!loading && product && activeHash) {
      const targetId = activeHash.replace(/^#/, "");
      const timer = setTimeout(() => {
        const el = document.getElementById(targetId);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [loading, product, location.hash]);

  // 2. Wishlist Sync
  const checkWishlistStatus = useCallback(() => {
    if (!product || !activeColor) return;
    setIsWished(WishlistEngine.isSpecificWished(product.id, activeColor.name));
  }, [product, activeColor]);

  useEffect(() => {
    const t = setTimeout(checkWishlistStatus, 0);
    window.addEventListener("wishlistUpdated", checkWishlistStatus);

    let authUnsub = null;
    const cancelReady = whenFirebaseReady(({ auth, onAuthStateChanged }) => {
      if (!auth) return;
      authUnsub = onAuthStateChanged(auth, () => checkWishlistStatus());
    });

    return () => {
      clearTimeout(t);
      cancelReady();
      if (authUnsub) authUnsub();
      window.removeEventListener("wishlistUpdated", checkWishlistStatus);
    };
  }, [checkWishlistStatus]);

  // Handlers
  const handleColorChange = (colorObj) => {
    setActiveColor({
      name: colorObj.color_name,
      code: colorObj.color_code,
      image: colorObj.image_url,
    });
    setImgOpacity(0);
    setTimeout(() => {
      setMainImage(colorObj.image_url);
      setImgOpacity(1);
    }, 250);
  };

  const handleThumbnailClick = (imgUrl) => {
    setImgOpacity(0);
    setTimeout(() => {
      setMainImage(imgUrl);
      setImgOpacity(1);
    }, 250);
  };

  const handleWishlistClick = async (e) => {
    e.preventDefault();
    let hasUser =
      Boolean(localStorage.getItem("userRole")) ||
      Boolean(window.auth && window.auth.currentUser);
    if (!hasUser) {
      const fb = await loadFirebase().catch(() => null);
      hasUser = Boolean(fb?.auth?.currentUser);
    }
    if (!hasUser) {
      navigate("/login");
      return;
    }

    // Admin Testing Lab Restriction
    const userRole = localStorage.getItem("userRole");
    if (userRole === "admin") {
      const testConfig = getAdminTestConfig();
      if (!testConfig.allowWishlist) {
        if (window.showToast) window.showToast("Admin restricted: 'Allow Wishlist Action' is turned OFF in Testing Lab.", "warning");
        return;
      }
    }

    const isNowWished = WishlistEngine.toggleSpecific(
      product,
      activeColor.name,
      mainImage,
    );
    setIsWished(isNowWished);
  };

  const selectedSizeObj = product?.product_sizes?.find(
    (s) => String(s.size) === String(activeSize),
  );
  const selectedSizeStock = selectedSizeObj
    ? Math.max(0, Number(selectedSizeObj.stock_quantity) || 0)
    : null;

  const processAddToCart = () => {
    if (!activeSize) {
      if (window.showToast)
        window.showToast("Please select an available size", "error");
      return false;
    }

    if (selectedSizeStock !== null && selectedSizeStock <= 0) {
      if (window.showToast)
        window.showToast("Selected size is out of stock", "error");
      return false;
    }

    let cartData = [];
    try {
      const parsed = JSON.parse(localStorage.getItem("strideCart") || "[]");
      if (Array.isArray(parsed)) cartData = parsed;
    } catch {
      cartData = [];
    }

    // Check if exactly this variant exists
    const existingIndex = cartData.findIndex(
      (item) =>
        item.id === product.id &&
        item.size === activeSize &&
        item.color === activeColor.name,
    );

    const existingQty = existingIndex > -1 ? cartData[existingIndex].quantity || 0 : 0;
    if (selectedSizeStock !== null && existingQty + quantity > selectedSizeStock) {
      if (window.showToast) {
        window.showToast(
          existingQty > 0
            ? `Only ${selectedSizeStock} left in stock (${existingQty} already in cart).`
            : `Only ${selectedSizeStock} available in stock for size ${activeSize}.`,
          "warning",
        );
      }
      return false;
    }

    if (existingIndex > -1) {
      cartData[existingIndex].quantity += quantity;
      if (selectedSizeStock !== null) {
        cartData[existingIndex].maxQty = selectedSizeStock;
      }
    } else {
      cartData.push({
        id: product.id,
        name: product.name,
        brand: product.brand,
        price: getDiscountedPrice(product), // USE DISCOUNTED PRICE
        basePrice: product.price, // Store base price for reference
        img: mainImage,
        size: activeSize,
        color: activeColor.name,
        quantity: quantity,
        ...(selectedSizeStock !== null ? { maxQty: selectedSizeStock } : {}),
      });
    }

    localStorage.setItem("strideCart", JSON.stringify(cartData));
    setCartItems(cartData); // Sync Context
    window.dispatchEvent(new Event("cartUpdated")); // Sync Legacy
    return true;
  };

  const handleAddToCart = () => {
    const userRole = localStorage.getItem("userRole");
    if (userRole === "admin") {
      const testConfig = getAdminTestConfig();
      if (!testConfig.allowAddToCart) {
        if (window.showToast) window.showToast("Admin restricted: 'Allow Add to Cart' is turned OFF in Testing Lab.", "warning");
        return;
      }
    }

    if (processAddToCart()) {
      if (window.showToast)
        window.showToast(`${quantity} item(s) added to cart!`, "success");
      setQuantity(1); // Reset
    }
  };

  const handleBuyNow = () => {
    const userRole = localStorage.getItem("userRole");
    if (userRole === "admin") {
      const testConfig = getAdminTestConfig();
      if (!testConfig.allowBuyNow) {
        if (window.showToast) window.showToast("Admin restricted: 'Allow Buy Now' is turned OFF in Testing Lab.", "warning");
        return;
      }
    }

    if (processAddToCart()) {
      navigate("/checkout");
    }
  };

  // Render States
  if (!productId) {
    return (
      <main className={styles["product-page"]}>
        <div className={`container ${styles["error-state"]}`}>
          <h2>Product Not Found</h2>
          <p>Please select a valid product from the shop.</p>
          <Link
            to="/products"
            className={styles["btn-buy-now"]}
            style={{ padding: "1rem 3rem" }}
          >
            Back to Shop
          </Link>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className={styles["product-page"]}>
        <div className={`container ${styles["error-state"]} ${styles.fatal}`}>
          <h2>Failed to load data</h2>
          <p>There was an issue fetching the product from our servers.</p>
          <Link
            to="/products"
            className={styles["btn-buy-now"]}
            style={{ padding: "1rem 3rem" }}
          >
            Back to Shop
          </Link>
        </div>
      </main>
    );
  }

  const jsonLd = product
    ? {
        "@context": "https://schema.org/",
        "@type": "Product",
        name: product.name,
        image: mainImage || product.main_image_url,
        description: product.description,
        brand: {
          "@type": "Brand",
          name: product.brand,
        },
        offers: {
          "@type": "Offer",
          priceCurrency: "USD",
          price: product.price,
          availability: "https://schema.org/InStock",
          url: typeof window !== "undefined" ? window.location.href : "",
        },
      }
    : null;

  return (
    <main className={styles["product-page"]}>
      <SEO
        title={product ? `${product.name} - ${product.brand}` : "Product Details"}
        description={
          product?.description?.slice(0, 160) ||
          "View authentic sneakers and sportswear at Stride."
        }
        image={mainImage || product?.main_image_url}
        canonicalUrl={product ? `/products/${createProductSlug(product)}` : undefined}
        type="product"
        jsonLd={jsonLd}
      />
      <div className="container">
        <div className={styles["product-layout"]}>
          {/* LEFT: GALLERY */}
          <div className={styles["product-gallery"]}>
            <div
              className={`${styles["main-image"]} ${loading ? styles["skeleton-box"] : ""}`}
              onClick={() => !loading && setIsLightboxOpen(true)}
              style={{ cursor: "zoom-in" }}
            >
              {!loading && (
                <img
                  src={optimizeCloudinaryUrl(mainImage, 900)}
                  alt={product?.name ? `${product.name} ${product.brand}` : "Stride Footwear"}
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                  style={{ opacity: imgOpacity }}
                />
              )}
            </div>

            <div className={styles["thumbnail-grid"]}>
              {loading ? (
                <>
                  <div
                    className={`${styles.thumbnail} ${styles["skeleton-box"]}`}
                  ></div>
                  <div
                    className={`${styles.thumbnail} ${styles["skeleton-box"]}`}
                  ></div>
                  <div
                    className={`${styles.thumbnail} ${styles["skeleton-box"]}`}
                  ></div>
                  <div
                    className={`${styles.thumbnail} ${styles["skeleton-box"]}`}
                  ></div>
                </>
              ) : (
                allImages.slice(0, 4).map((imgUrl, i) => (
                  <button
                    key={i}
                    className={`${styles.thumbnail} ${mainImage === imgUrl ? styles.active : ""}`}
                    onClick={() => handleThumbnailClick(imgUrl)}
                  >
                    <img
                      src={optimizeCloudinaryUrl(imgUrl, 200)}
                      alt={`View ${i + 1}`}
                      loading="lazy"
                      decoding="async"
                    />
                  </button>
                ))
              )}
            </div>
          </div>

          {/* RIGHT: INFO */}
          <div className={styles["product-info"]}>
            <div>
              {loading ? (
                <div
                  className={`${styles["product-brand"]} ${styles["skeleton-box"]} ${styles["skeleton-text"]}`}
                  style={{ width: "80px" }}
                ></div>
              ) : (
                <p className={styles["product-brand"]}>{product.brand}</p>
              )}

              <div className={styles["title-wishlist-row"]}>
                {loading ? (
                  <h1
                    className={`${styles["product-title"]} ${styles["skeleton-box"]} ${styles["skeleton-text"]}`}
                    style={{ width: "250px", height: "32px" }}
                  ></h1>
                ) : (
                  <h1 className={styles["product-title"]}>{product.name}</h1>
                )}

                {!loading && (
                  <button
                    className={`${styles["detail-wishlist-btn"]} ${isWished ? styles.active : ""}`}
                    aria-label="Add to wishlist"
                    onClick={handleWishlistClick}
                  >
                    <i
                      className={`bi ${isWished ? "bi-heart-fill" : "bi-heart"}`}
                    ></i>
                  </button>
                )}
              </div>

              {loading ? (
                <div
                  className={`${styles["product-rating"]} ${styles["skeleton-box"]} ${styles["skeleton-text"]}`}
                  style={{ width: "120px", height: "20px" }}
                ></div>
              ) : (
                <div className={styles["product-rating"]}>
                  <div className={styles.stars}>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <i
                        key={star}
                        className={`bi ${star <= avgRating ? "bi-star-fill" : "bi-star"}`}
                      ></i>
                    ))}
                  </div>
                  <span className={styles["review-count"]}>
                    ({reviewCount} reviews)
                  </span>
                </div>
              )}

              {loading ? (
                <p
                  className={`${styles["product-price-large"]} ${styles["skeleton-box"]} ${styles["skeleton-text"]}`}
                  style={{
                    width: "100px",
                    height: "32px",
                    marginTop: "0.5rem",
                  }}
                ></p>
              ) : getProductFlashSale(product) ? (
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
                <p className={styles["product-price-large"]}>
                  {typeof window.formatPrice === "function"
                    ? window.formatPrice(product.price)
                    : `$${product.price.toFixed(2)}`}
                </p>
              )}

              {loading ? (
                <p
                  className={`${styles["product-description"]} ${styles["skeleton-box"]} ${styles["skeleton-text"]}`}
                  style={{ width: "100%", height: "80px", marginTop: "1rem" }}
                ></p>
              ) : (
                <p className={styles["product-description"]}>
                  {product.description}
                </p>
              )}
            </div>

            {!loading && (
              <>
                {/* COLORS */}
                <div className={styles["selection-section"]}>
                  <h3>Select Color</h3>
                  <div className={styles["color-grid"]}>
                    {product.product_colors &&
                    product.product_colors.length > 0 ? (
                      product.product_colors.map((c, i) => {
                        const isDefault =
                          c.color_name.toLowerCase() === "default";
                        return (
                          <button
                            key={i}
                            className={`${styles["color-btn"]} ${isDefault ? styles["color-default"] : ""} ${activeColor?.name === c.color_name ? styles.active : ""}`}
                            style={{
                              backgroundColor: isDefault
                                ? ""
                                : c.color_code ||
                                  getColorHexFallback(c.color_name),
                            }}
                            title={c.color_name}
                            onClick={() => handleColorChange(c)}
                          >
                            {isDefault && (
                              <span className={styles["def-text"]}>
                                DEFAULT
                              </span>
                            )}
                          </button>
                        );
                      })
                    ) : (
                      <p style={{ color: "var(--color-muted-fg)" }}>
                        Default Edition
                      </p>
                    )}
                  </div>
                  <p className={styles["selected-label"]}>
                    Color: <span>{activeColor?.name}</span>
                  </p>
                </div>

                {/* SIZES */}
                <div className={styles["size-section"]}>
                  <div className={styles["size-header"]}>
                    <h3>Select Size</h3>
                    <button
                      className={styles["size-guide-btn"]}
                      onClick={() => setIsModalOpen(true)}
                    >
                      Size Guide
                    </button>
                  </div>
                  <div className={styles["size-grid"]}>
                    {(() => {
                      const allAvailableSizes = ["7", "8", "9", "10", "11", "12"];
                      if (product.product_sizes) {
                        product.product_sizes.forEach(s => {
                          if (!allAvailableSizes.includes(String(s.size))) {
                            allAvailableSizes.push(String(s.size));
                          }
                        });
                      }
                      allAvailableSizes.sort((a, b) => parseFloat(a) - parseFloat(b));

                      return allAvailableSizes.map((sz, i) => {
                        const sizeObj = product.product_sizes?.find(s => String(s.size) === sz);
                        const isAvailable = sizeObj && sizeObj.stock_quantity > 0;
                        return (
                          <button
                            key={i}
                            className={`${styles["size-btn"]} ${activeSize === sz ? styles.active : ""} ${!isAvailable ? styles["size-unavailable"] : ""}`}
                            disabled={!isAvailable}
                            title={!isAvailable ? "Out of Stock" : ""}
                            onClick={() => {
                              if (!isAvailable) return;
                              setActiveSize(sz);
                              setQuantity((prev) =>
                                Math.min(prev, Math.max(1, sizeObj?.stock_quantity || 1)),
                              );
                            }}
                          >
                            {sz}
                          </button>
                        );
                      });
                    })()}
                  </div>
                </div>

                {/* QUANTITY */}
                <div className={styles["quantity-section"]}>
                  <h3>Quantity</h3>
                  <div className={styles["quantity-controls"]}>
                    <button
                      className={styles["quantity-btn"]}
                      onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    >
                      -
                    </button>
                    <span className={styles["quantity-value"]}>{quantity}</span>
                    <button
                      className={styles["quantity-btn"]}
                      onClick={() => {
                        if (selectedSizeStock !== null && quantity >= selectedSizeStock) {
                          if (window.showToast) {
                            window.showToast(
                              `Only ${selectedSizeStock} left in stock for size ${activeSize}.`,
                              "warning",
                            );
                          }
                          return;
                        }
                        setQuantity(quantity + 1);
                      }}
                    >
                      +
                    </button>
                  </div>
                </div>

                {/* ACTIONS */}
                <div className={styles["action-buttons"]}>
                  <button
                    className={styles["btn-buy-now"]}
                    onClick={handleBuyNow}
                  >
                    Buy Now
                  </button>
                  <button
                    className={styles["btn-add-to-cart"]}
                    onClick={handleAddToCart}
                  >
                    Add to Cart
                  </button>
                </div>

                <div className={styles["product-features"]}>
                  <div className={styles["feature-item"]}>
                    <i className="bi bi-truck"></i>
                    <p>Free Shipping</p>
                  </div>
                  <div className={styles["feature-item"]}>
                    <i className="bi bi-arrow-counterclockwise"></i>
                    <p>Free Returns</p>
                  </div>
                  <div className={styles["feature-item"]}>
                    <i className="bi bi-shield-check"></i>
                    <p>2 Year Warranty</p>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* RELATED PRODUCTS */}
      <section className={styles["related-products-section"]}>
        <div className="container">
          <div className={styles["section-header"]}>
            <h2 className={styles["section-title"]}>You May Also Like</h2>
          </div>
          <div className={styles["featured-products-override"]}>
            {loading ? (
              <SkeletonAnimation count={4} />
            ) : relatedProducts.length > 0 ? (
              relatedProducts.map((rp, i) => (
                <ProductCards key={rp.id} product={rp} index={i} />
              ))
            ) : (
              <div
                style={{
                  gridColumn: "1/-1",
                  textAlign: "center",
                  color: "var(--color-muted-fg)",
                }}
              >
                No related products found.
              </div>
            )}
          </div>
        </div>
      </section>

      {/* REVIEWS COMPONENT */}
      {!loading && productId && <Reviews productId={productId} />}

      {/* SIZE CHART MODAL */}
      <div
        className={`${styles["modal-overlay"]} ${isModalOpen ? styles.active : ""}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) setIsModalOpen(false);
        }}
      >
        <div className={styles["modal-content"]}>
          <div className={styles["modal-header"]}>
            <h3>Size Guide</h3>
            <button
              className={styles["close-modal"]}
              onClick={() => setIsModalOpen(false)}
            >
              <i className="bi bi-x-lg"></i>
            </button>
          </div>
          <div className={styles["modal-body"]}>
            <div className={styles["size-table-container"]}>
              <h4>Men's Shoe Size Chart</h4>
              <table className={styles["size-table"]}>
                <thead>
                  <tr>
                    <th>US</th>
                    <th>UK</th>
                    <th>EU</th>
                    <th>Length (CM)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>7</td>
                    <td>6</td>
                    <td>40</td>
                    <td>25.0 cm</td>
                  </tr>
                  <tr>
                    <td>8</td>
                    <td>7</td>
                    <td>41</td>
                    <td>26.0 cm</td>
                  </tr>
                  <tr>
                    <td>9</td>
                    <td>8</td>
                    <td>42</td>
                    <td>27.0 cm</td>
                  </tr>
                  <tr>
                    <td>10</td>
                    <td>9</td>
                    <td>43</td>
                    <td>28.0 cm</td>
                  </tr>
                  <tr>
                    <td>11</td>
                    <td>10</td>
                    <td>44</td>
                    <td>29.0 cm</td>
                  </tr>
                  <tr>
                    <td>12</td>
                    <td>11</td>
                    <td>45 – 46</td>
                    <td>30.0 cm</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className={styles["size-table-container"]}>
              <h4>Women's Shoe Size Chart</h4>
              <table className={styles["size-table"]}>
                <thead>
                  <tr>
                    <th>US</th>
                    <th>UK</th>
                    <th>EU</th>
                    <th>Length (CM)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>7</td>
                    <td>5</td>
                    <td>37 – 38</td>
                    <td>24.0 cm</td>
                  </tr>
                  <tr>
                    <td>8</td>
                    <td>6</td>
                    <td>38 – 39</td>
                    <td>25.0 cm</td>
                  </tr>
                  <tr>
                    <td>9</td>
                    <td>7</td>
                    <td>40</td>
                    <td>26.0 cm</td>
                  </tr>
                  <tr>
                    <td>10</td>
                    <td>8</td>
                    <td>41</td>
                    <td>27.0 cm</td>
                  </tr>
                  <tr>
                    <td>11</td>
                    <td>9</td>
                    <td>42</td>
                    <td>28.0 cm</td>
                  </tr>
                  <tr>
                    <td>12</td>
                    <td>10</td>
                    <td>43</td>
                    <td>29.0 cm</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className={styles["size-table-container"]}>
              <h4>Universal Shoe Size Chart</h4>
              <table className={styles["size-table"]}>
                <thead>
                  <tr>
                    <th>US</th>
                    <th>UK</th>
                    <th>EU</th>
                    <th>Length (CM)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>7</td>
                    <td>6</td>
                    <td>40</td>
                    <td>25.0 cm</td>
                  </tr>
                  <tr>
                    <td>8</td>
                    <td>7</td>
                    <td>41</td>
                    <td>26.0 cm</td>
                  </tr>
                  <tr>
                    <td>9</td>
                    <td>8</td>
                    <td>42</td>
                    <td>27.0 cm</td>
                  </tr>
                  <tr>
                    <td>10</td>
                    <td>9</td>
                    <td>43</td>
                    <td>28.0 cm</td>
                  </tr>
                  <tr>
                    <td>11</td>
                    <td>10</td>
                    <td>44</td>
                    <td>29.0 cm</td>
                  </tr>
                  <tr>
                    <td>12</td>
                    <td>11</td>
                    <td>45 – 46</td>
                    <td>30.0 cm</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* FULLSCREEN IMAGE LIGHTBOX */}
      {isLightboxOpen && (
        <div
          ref={overlayRef}
          className={styles["lightbox-overlay"]}
          onClick={(e) => {
            if (e.target === e.currentTarget) handleCloseLightbox();
          }}
        >
          <div className={styles["lightbox-controls"]}>
            <button
              className={styles["control-btn"]}
              onClick={() => setZoomScale((prev) => Math.min(4, prev + 0.25))}
              aria-label="Zoom in"
            >
              <i className="bi bi-plus-lg"></i>
            </button>
            <button
              className={styles["control-btn"]}
              onClick={() => {
                setZoomScale((prev) => {
                  const next = Math.max(1, prev - 0.25);
                  if (next === 1) setDragOffset({ x: 0, y: 0 });
                  return next;
                });
              }}
              aria-label="Zoom out"
            >
              <i className="bi bi-dash-lg"></i>
            </button>
            <button
              className={styles["control-btn"]}
              onClick={() => handleCloseLightbox()}
              aria-label="Close image viewer"
            >
              <i className="bi bi-x-lg"></i>
            </button>
          </div>

          <div className={styles["lightbox-content"]}>
            <img
              src={mainImage}
              alt={product?.name || "Product image fullscreen"}
              className={styles["lightbox-image"]}
              style={{
                transform: `translate(${dragOffset.x}px, ${dragOffset.y}px) scale(${zoomScale})`,
                cursor: zoomScale > 1 ? (isDragging ? "grabbing" : "grab") : "zoom-in",
                transition: isDragging ? "none" : "transform 0.15s ease-out",
              }}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
            />
          </div>
        </div>
      )}
    </main>
  );
}
