import { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import ProductCards from "../../components/ECommerce/ProductCards";
import SkeletonAnimation from "../../components/UI/SkeletonAnimation";
import Newsletter from "../../components/UI/Newsletter";
import SEO from "../../components/SEO/SEO";
import { DEFAULT_AVATAR, resolveAvatarUrl } from "../../utils/avatars";
import { optimizeCloudinaryUrl } from "../../utils/imageOptimizer";
import { createProductSlug } from "../../utils/slugify";
import { getApiUrl } from "../../utils/apiConfig";
import styles from "./Home.module.css";

// Brand Logo Data Arrays
const brandRow1 = [
  "nike",
  "adidas",
  "puma",
  "reebok",
  "underarmour",
  "newbalance",
  "onrunning",
  "converse",
  "vans",
  "jordan",
];
const brandRow2 = [
  "fila",
  "brooks",
  "saucony",
  "asics",
  "hokaoneone",
  "columbia",
  "thenorthface",
  "salomon",
  "merrell",
  "timberland",
];
const brandRow3 = [
  "ecco",
  "kswiss",
  "champion",
  "lotto",
  "diadora",
  "mizuno",
  "altra",
  "vibram",
  "camper",
  "superga",
];

// Testimonial Data
const testimonials = [
  {
    name: "AHMAD SAEED KHAN",
    text: "Very comfortable and perfect for everyday wear. Great quality",
  },
  { name: "HAMDAAN", text: "Perfect mix of casual and formal" },
  {
    name: "ALI ZAIDI",
    text: "I wear them every day to work. Still feel like new",
  },
  { name: "ZUNAIR KHAN", text: "Great value for money" },
  {
    name: "SUBHAN",
    text: "Perfect for office and casual wear. I'm really happy with the purchase",
  },
  {
    name: "SAMEEN RUDABA",
    text: "Didn't expect this level of comfort. Really impressed",
  },
  {
    name: "SALMAN WATTO",
    text: "Stride never disappoint. This pair is my new favorite",
  },
];

const formatAuthorName = (name) => {
  if (!name) return "";
  return name
    .toLowerCase()
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
};

export default function Home() {
  const [featuredProducts, setFeaturedProducts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState(null);
  const [customerReviews, setCustomerReviews] = useState([]);
  const [isMobileHero, setIsMobileHero] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(max-width: 768px)").matches : false
  );
  const hasFetched = useRef(false);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 768px)");
    const onChange = (e) => setIsMobileHero(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []); // Ref to prevent double-shuffle in Strict Mode

  const brandRow1Ref = useRef(null);
  const brandRow2Ref = useRef(null);
  const brandRow3Ref = useRef(null);
  const testimonialTrackRef = useRef(null);

  // ==========================================
  // FETCH FEATURED PRODUCTS FROM PAGINATED API
  // ==========================================
  useEffect(() => {
    const fetchProducts = async () => {
      if (hasFetched.current) return; // Skip if already started
      hasFetched.current = true;

      try {
        const res = await fetch(getApiUrl("/api/products/featured?limit=12"));
        if (!res.ok) throw new Error("Failed to fetch featured products");
        const json = await res.json();
        const data = Array.isArray(json.products) ? json.products : [];

        if (data.length > 0) {
          try {
            let history = [];
            try {
              const existing = localStorage.getItem("stride_view_history");
              const parsed = existing ? JSON.parse(existing) : [];
              if (Array.isArray(parsed)) history = parsed;
            } catch {
              history = [];
            }

            if (history.length === 0) {
              const shuffled = [...data].sort(() => 0.5 - Math.random());
              setFeaturedProducts(shuffled.slice(0, 6));
            } else {
              const parseTags = (tags) =>
                typeof tags === "string"
                  ? tags.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean)
                  : [];

              const brandCounts = {};
              const tagCounts = {};
              let totalPrice = 0;

              history.forEach((p) => {
                if (p.brand) brandCounts[p.brand] = (brandCounts[p.brand] || 0) + 1;
                parseTags(p.tags).forEach((t) => {
                  tagCounts[t] = (tagCounts[t] || 0) + 1;
                });
                totalPrice += p.price || 0;
              });

              const avgPrice = totalPrice / history.length;
              const historyIds = new Set(history.map((p) => p.id));

              const scoredProducts = data.map((product) => {
                let score = 0;
                if (product.brand && brandCounts[product.brand]) {
                  score += brandCounts[product.brand] * 3;
                }
                parseTags(product.tags).forEach((t) => {
                  if (tagCounts[t]) score += tagCounts[t] * 2;
                });
                if (product.price && avgPrice > 0) {
                  const priceDiffRatio = Math.abs(product.price - avgPrice) / avgPrice;
                  score += Math.max(0, 4 - priceDiffRatio * 4);
                }
                if (historyIds.has(product.id)) {
                  score -= 5;
                }
                score += Math.random() * 0.3;
                return { product, score };
              });

              scoredProducts.sort((a, b) => b.score - a.score);
              setFeaturedProducts(scoredProducts.map((sp) => sp.product).slice(0, 6));
            }
          } catch (err) {
            console.error("AI recommendation engine failed, fallback to random:", err);
            const shuffled = [...data].sort(() => 0.5 - Math.random());
            setFeaturedProducts(shuffled.slice(0, 6));
          }
        }
      } catch (err) {
        console.error("Error fetching featured products:", err);
        setFetchError("Failed to load featured products.");
      } finally {
        setIsLoading(false);
      }
    };

    const t = setTimeout(fetchProducts, 0);
    return () => clearTimeout(t);
  }, []);

  // ==========================================
  // FETCH CUSTOMER REVIEWS FROM SUPABASE
  // ==========================================
  useEffect(() => {
    const fetchReviews = async () => {
      try {
        if (!window.supabase) return;
        const { data, error } = await window.supabase
          .from("reviews")
          .select("id, product_id, user_name, user_photo_url, rating, review_text, created_at, products ( name, brand, tags, price )")
          .order("created_at", { ascending: false })
          .limit(25);

        if (error) throw error;

        if (data && data.length > 0) {
          try {
            const historyKey = "stride_view_history";
            const existing = localStorage.getItem(historyKey);
            const history = existing ? JSON.parse(existing) : [];

            if (history.length === 0) {
              // First-time user: Shuffle and show exactly 10 reviews
              const shuffled = data.toSorted(() => 0.5 - Math.random());
              setCustomerReviews(shuffled.slice(0, 10));
            } else {
              // User behavior-based scoring
              const brandCounts = {};
              const categoryCounts = {};
              let totalPrice = 0;

              history.forEach((p) => {
                if (p.brand) brandCounts[p.brand] = (brandCounts[p.brand] || 0) + 1;
                if (p.category) categoryCounts[p.category] = (categoryCounts[p.category] || 0) + 1;
                totalPrice += p.price || 0;
              });

              const avgPrice = totalPrice / history.length;

              const scoredReviews = data.map((review) => {
                let score = 0;
                const product = review.products;

                if (product) {
                  // Brand match (+4 points per view)
                  if (product.brand && brandCounts[product.brand]) {
                    score += brandCounts[product.brand] * 4;
                  }
                  // Category match via tags (+4 points per view)
                  if (product.tags) {
                    Object.keys(categoryCounts).forEach((cat) => {
                      if (cat && product.tags.toLowerCase().includes(cat.toLowerCase())) {
                        score += categoryCounts[cat] * 4;
                      }
                    });
                  }
                  // Price proximity (max +5 points)
                  if (product.price && avgPrice > 0) {
                    const priceDiffRatio = Math.abs(product.price - avgPrice) / avgPrice;
                    score += Math.max(0, 5 - priceDiffRatio * 5);
                  }
                }

                // Prefer higher ratings (+3 points per star rating)
                score += (review.rating || 5) * 3;

                // Exploration noise factor to make list lively
                score += Math.random() * 0.5;

                return { review, score };
              });

              // Sort by score descending and take exactly 10 reviews
              scoredReviews.sort((a, b) => b.score - a.score);
              const recommendedReviews = scoredReviews.map((sr) => sr.review).slice(0, 10);
              setCustomerReviews(recommendedReviews);
            }
          } catch (err) {
            console.error("AI reviews ranking failed, fallback to first 10 reviews:", err);
            setCustomerReviews(data.slice(0, 10));
          }
        } else {
          setCustomerReviews([]);
        }
      } catch (err) {
        console.error("Error fetching testimonials:", err);
      }
    };

    if (window.supabase) {
      fetchReviews();
    } else {
      const initHandler = () => fetchReviews();
      window.addEventListener("supabaseInitialized", initHandler);
      return () =>
        window.removeEventListener("supabaseInitialized", initHandler);
    }
  }, []);

  // ==========================================
  // ==========================================
  // BRAND SHOWCASE: FLAWLESS JS CIRCULAR SCROLL
  // ==========================================
  useEffect(() => {
    const rows = [brandRow1Ref.current, brandRow2Ref.current, brandRow3Ref.current];
    const animationFrames = [];
    const eventCleanups = [];
    const timers = [];
    let isDisposed = false;

    rows.forEach((row, index) => {
      if (!row) return;
      const track = row.querySelector(`.${styles["marquee-track"]}`);
      if (!track) return;

      let isPaused = false;
      row.style.cursor = "default";

      // Delay ensures DOM is painted and scrollWidth is accurate
      const initTimer = setTimeout(() => {
        if (isDisposed) return;
        const halfWidth = track.scrollWidth / 2;
        const speedAmt = halfWidth / (200 * 60);
        const speeds = [-speedAmt, speedAmt, -speedAmt];
        const speed = speeds[index]; // Row 1 & 3 reverse, Row 2 normal

        let currentScroll = row.scrollLeft;
        if (speed < 0) {
          currentScroll = halfWidth;
          row.scrollLeft = currentScroll;
        }

        // Hover Pausing (Desktop)
        const handleMouseEnter = () => {
          isPaused = true;
        };
        const handleMouseLeave = () => {
          isPaused = false;
        };

        row.addEventListener("mouseenter", handleMouseEnter);
        row.addEventListener("mouseleave", handleMouseLeave);

        // Tap & Hold Pausing (Mobile)
        const handleTouchStart = () => {
          isPaused = true;
        };
        const handleTouchEnd = () => {
          isPaused = false;
        };

        row.addEventListener("touchstart", handleTouchStart, { passive: true });
        row.addEventListener("touchend", handleTouchEnd);
        row.addEventListener("touchcancel", handleTouchEnd);

        // Store event cleanups
        eventCleanups.push(() => {
          row.removeEventListener("mouseenter", handleMouseEnter);
          row.removeEventListener("mouseleave", handleMouseLeave);
          row.removeEventListener("touchstart", handleTouchStart);
          row.removeEventListener("touchend", handleTouchEnd);
          row.removeEventListener("touchcancel", handleTouchEnd);
        });

        function autoScroll() {
          if (isDisposed) return;
          if (!isPaused) {
            currentScroll += speed;
            if (speed > 0 && currentScroll >= halfWidth) {
              currentScroll -= halfWidth;
            } else if (speed < 0 && currentScroll <= 0) {
              currentScroll += halfWidth;
            }
            row.scrollLeft = currentScroll;
          }
          animationFrames[index] = requestAnimationFrame(autoScroll);
        }
        animationFrames[index] = requestAnimationFrame(autoScroll);
      }, 200);
      timers.push(initTimer);
    });

    return () => {
      isDisposed = true;
      timers.forEach((timerId) => clearTimeout(timerId));
      animationFrames.forEach((frame) => cancelAnimationFrame(frame));
      eventCleanups.forEach((cleanup) => cleanup());
    };
  }, []);

  // ==========================================
  // TESTIMONIALS CAROUSEL LOGIC
  // ==========================================
  const scrollTestimonials = (direction) => {
    if (testimonialTrackRef.current) {
      const card = testimonialTrackRef.current.querySelector(
        `.${styles["testimonial-card"]}`,
      );
      if (card) {
        const gap =
          parseInt(window.getComputedStyle(testimonialTrackRef.current).gap) ||
          0;
        const scrollAmount = card.offsetWidth + gap;
        testimonialTrackRef.current.scrollBy({
          left: direction === "next" ? scrollAmount : -scrollAmount,
          behavior: "smooth",
        });
      }
    }
  };

  return (
    <main>
      <SEO
        description="Discover authentic performance sneakers, running shoes, and streetwear footwear from Nike, Adidas, Puma, and more. Fast shipping and easy returns."
        canonicalUrl="/"
      />
      {/* HERO SECTION */}
      <section className={styles.hero}>
        {isMobileHero ? (
          <img
            src="/images/backgrounds/hero_background_mobile.webp"
            alt="Stride Hero"
            className={styles["hero-mobile-img"]}
            fetchPriority="high"
          />
        ) : (
          <video 
            className={styles["hero-video"]} 
            autoPlay 
            muted 
            loop 
            playsInline 
            poster="/images/backgrounds/hero_poster.webp"
            preload="metadata"
          >
            <source src="/videos/hero_background.mp4" type="video/mp4" />
          </video>
        )}

        <div className="container">
          <div className={styles["hero-content"]}>
            <h1 className={styles["hero-title"]}>
              Step Into{" "}
              <span className={styles["hero-accent"]}>Excellence</span>
            </h1>
            <p className={styles["hero-text"]}>
              Discover the latest collection from Nike, Adidas, and premium
              brands. Elevate your style with authentic sneakers.
            </p>
            <div className={styles["hero-buttons"]}>
              <Link
                to="/about"
                className={`${styles.btn} ${styles["btn-outline"]}`}
              >
                Our Story
              </Link>
              <Link
                to="/products"
                className={`${styles.btn} ${styles["btn-primary"]}`}
              >
                Shop Now
              </Link>
            </div>
          </div>
        </div>
        <div className={styles["hero-gradient"]}></div>
      </section>

      {/* HERO MARQUEE */}
      <div className={styles["hero-marquee"]}>
        <div className={styles["hero-marquee-track"]}>
          {/* Render 10 times to ensure CSS infinite scroll works on ultrawide monitors */}
          {[...Array(10)].map((_, i) => (
            <div
              key={i}
              className={styles["hero-marquee-content"]}
              aria-hidden={i > 0 ? "true" : "false"}
            >
              <Link to="/products?category=new-arrival">New Arrivals</Link>
              <Link to="/products?category=men">Shop Men</Link>
              <Link to="/products?category=women">Shop Women</Link>
            </div>
          ))}
        </div>
      </div>

      {/* FEATURED PRODUCTS */}
      <section className={styles["featured-products"]}>
        <div className="container">
          <div className={styles["section-header"]}>
            <h2 className={styles["section-title"]}>Featured Collection</h2>
            <p className={styles["section-text"]}>
              Handpicked selection of the season's most coveted sneakers
            </p>
          </div>

          <div className={styles["products-grid"]}>
            {isLoading ? (
              <SkeletonAnimation count={6} />
            ) : fetchError ? (
              <div
                style={{
                  gridColumn: "1/-1",
                  textAlign: "center",
                  color: "#ef4444",
                }}
              >
                {fetchError}
              </div>
            ) : featuredProducts.length > 0 ? (
              featuredProducts.map((p, i) => (
                <ProductCards key={p.id} product={p} index={i} />
              ))
            ) : (
              <div
                style={{
                  gridColumn: "1/-1",
                  textAlign: "center",
                  color: "var(--color-muted-fg)",
                }}
              >
                No products found.
              </div>
            )}
          </div>

          <div className={styles["view-all-container"]}>
            <Link to="/products" className={styles["btn-view-all"]}>
              View All Products
            </Link>
          </div>
        </div>
      </section>

      {/* TEXT MARQUEE */}
      <section className={styles["text-marquee"]}>
        <div className={styles["text-marquee-track"]}>
          {[...Array(10)].map((_, i) => (
            <div
              key={i}
              className={styles["text-marquee-content"]}
              aria-hidden={i > 0 ? "true" : "false"}
            >
              <span>BUY NOW PAY LATER</span>
              <span>FREE SHIPPING ON ALL ORDERS</span>
            </div>
          ))}
        </div>
      </section>

      {/* BRAND SHOWCASE */}
      <section className={styles["brand-showcase"]}>
        <div className="container-fluid" style={{ width: "100%", padding: 0 }}>
          <div className={styles["section-header"]}>
            <h2 className={styles["section-title"]}>Shop by Brand</h2>
            <p className={styles["section-text"]}>
              Explore collections from the world's most iconic sneaker brands
            </p>
          </div>

          <div className={styles["marquee-wrapper"]}>
            {/* ROW 1 */}
            <div
              className={`${styles["marquee-row"]} ${styles.reverse}`}
              ref={brandRow1Ref}
            >
              <div className={styles["marquee-track"]}>
                {[...Array(2)].map((_, arrayIdx) => (
                  <div
                    key={arrayIdx}
                    className={styles["marquee-content"]}
                    aria-hidden={arrayIdx > 0 ? "true" : "false"}
                  >
                    {brandRow1.map((brand) => (
                      <div key={brand} className={styles["brand-card-mini"]}>
                        <img
                          src={`/images/logos/brands/${brand}.png`}
                          alt={brand}
                          width={100}
                          height={100}
                          className={styles["brand-icon"]}
                          loading="lazy"
                        />
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>

            {/* ROW 2 */}
            <div className={styles["marquee-row"]} ref={brandRow2Ref}>
              <div className={styles["marquee-track"]}>
                {[...Array(2)].map((_, arrayIdx) => (
                  <div
                    key={arrayIdx}
                    className={styles["marquee-content"]}
                    aria-hidden={arrayIdx > 0 ? "true" : "false"}
                  >
                    {brandRow2.map((brand) => (
                      <div key={brand} className={styles["brand-card-mini"]}>
                        <img
                          src={`/images/logos/brands/${brand}.png`}
                          alt={brand}
                          width={100}
                          height={100}
                          className={styles["brand-icon"]}
                          loading="lazy"
                        />
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>

            {/* ROW 3 */}
            <div
              className={`${styles["marquee-row"]} ${styles.reverse}`}
              ref={brandRow3Ref}
            >
              <div className={styles["marquee-track"]}>
                {[...Array(2)].map((_, arrayIdx) => (
                  <div
                    key={arrayIdx}
                    className={styles["marquee-content"]}
                    aria-hidden={arrayIdx > 0 ? "true" : "false"}
                  >
                    {brandRow3.map((brand) => (
                      <div key={brand} className={styles["brand-card-mini"]}>
                        <img
                          src={`/images/logos/brands/${brand}.png`}
                          alt={brand}
                          width={100}
                          height={100}
                          className={styles["brand-icon"]}
                          loading="lazy"
                        />
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* TESTIMONIALS */}
      <section className={styles.testimonials}>
        <div className="container">
          <h2
            className={`${styles["section-title"]} ${styles["testimonials-title"]}`}
          >
            Happy Customers
          </h2>
          <div className={styles["carousel-wrapper"]}>
            <button
              className={`${styles["carousel-btn"]} ${styles.prev}`}
              onClick={() => scrollTestimonials("prev")}
              aria-label="Previous"
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M15 18l-6-6 6-6" />
              </svg>
            </button>

            <div className={styles["carousel-track"]} ref={testimonialTrackRef}>
              {(customerReviews.length > 0 ? customerReviews : testimonials).map((t, idx) => (
                <div key={t.id || idx} className={styles["testimonial-card"]}>
                  <div className={styles["avatar-container"]}>
                    {(t.user_photo_url || t.photoUrl) ? (
                      <img
                        src={optimizeCloudinaryUrl(resolveAvatarUrl(t.user_photo_url || t.photoUrl), 128)}
                        alt={t.user_name || t.name}
                        referrerPolicy="no-referrer"
                        className={styles["avatar-image"]}
                        loading="lazy"
                        decoding="async"
                        onError={(e) => {
                          e.currentTarget.onerror = null;
                          e.currentTarget.src = DEFAULT_AVATAR;
                        }}
                      />
                    ) : (
                      <div className={styles["avatar-placeholder"]}>
                        <i className="bi bi-person-fill"></i>
                      </div>
                    )}
                  </div>
                  <p className={styles["customer-name"]}>{formatAuthorName(t.user_name || t.name)}</p>
                  <p className={styles["review-text"]}>{t.review_text || t.text}</p>
                  <div className={styles.stars}>
                    {[...Array(5)].map((_, i) => (
                      <i
                        key={i}
                        className={`bi ${i < (t.rating || 5) ? "bi-star-fill" : "bi-star"}`}
                      ></i>
                    ))}
                  </div>
                  {t.products && (
                    <Link
                      to={`/products/${createProductSlug({
                        id: t.product_id,
                        brand: t.products.brand,
                        name: t.products.name,
                      })}#reviews`}
                      className={styles["product-btn"]}
                    >
                      on {t.products.name}
                    </Link>
                  )}
                </div>
              ))}
            </div>

            <button
              className={`${styles["carousel-btn"]} ${styles.next}`}
              onClick={() => scrollTestimonials("next")}
              aria-label="Next"
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M9 18l6-6-6-6" />
              </svg>
            </button>
          </div>
        </div>
      </section>

      {/* NEWSLETTER */}
      <Newsletter bgImage="/images/backgrounds/newsletter_background.webp" />

      {/* FEATURES STRIP */}
      <section className={styles["features-strip"]}>
        <div className="container">
          <div className={styles["features-grid"]}>
            <div className={styles["feature-item"]}>
              <i className="bi bi-box-seam"></i>
              <p>FREE DELIVERY PREPAID</p>
            </div>
            <div className={styles["feature-item"]}>
              <i className="bi bi-arrow-counterclockwise"></i>
              <p>SATISFIED OR REFUNDED</p>
            </div>
            <div className={styles["feature-item"]}>
              <i className="bi bi-chat-dots"></i>
              <p>BEST CHAT SUPPORT</p>
            </div>
            <div className={styles["feature-item"]}>
              <i className="bi bi-credit-card"></i>
              <p>SECURE PAYMENTS</p>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
