import { useState, useEffect, useRef } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import styles from "./Header.module.css";
import { useCart } from "../../../context/CartContext";
import { useUserRole } from "../../../hooks/useUserRole";
import { loadFirebase } from "../../../utils/firebaseLoader";
import { loadSupabase } from "../../../utils/supabaseLoader";
import { applyTheme } from "../../../utils/theme";
import { optimizeCloudinaryUrl } from "../../../utils/imageOptimizer";
import { setBodyScrollLock } from "../../../utils/scrollLock";
import {
  DEFAULT_AVATAR,
  resolveAvatarUrl,
  readCachedActiveAvatar,
  writeCachedActiveAvatar,
  clearCachedActiveAvatar,
} from "../../../utils/avatars";

export default function Header() {
  const navigate = useNavigate();
  const location = useLocation();
  const accountDropdownRef = useRef(null);

  // --- STATE MANAGEMENT ---
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isAccountOpen, setIsAccountOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isIconsExpanded, setIsIconsExpanded] = useState(false);

  // Destructure cart controls & shared auth role from Context
  const { setIsCartOpen, cartItems } = useCart();
  const { user: currentUser, role: authRole, loading: authRoleLoading } = useUserRole();

  const [theme, setTheme] = useState(localStorage.getItem("theme") || "light");
  const [logoOpacity, setLogoOpacity] = useState(1);
  const [userAvatar, setUserAvatar] = useState(() => readCachedActiveAvatar());
  const userRole = authRoleLoading ? localStorage.getItem("userRole") || null : authRole;

  // Calculate total items in cart for the badge
  const cartCount = cartItems.reduce(
    (total, item) => total + (item.quantity || 1),
    0,
  );

  // --- SCROLL LOGIC ---
  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 50);
    };
    window.addEventListener("scroll", handleScroll);
    handleScroll(); // Check on mount
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // --- THEME TOGGLE (Zero-Lag Optimized) ---
  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const toggleTheme = () => {
    const isDark = theme === "dark";
    setLogoOpacity(0); // Fade out logo smoothly

    setTimeout(() => {
      const newTheme = isDark ? "light" : "dark";
      setTheme(newTheme);
      localStorage.setItem("theme", newTheme);

      setTimeout(() => setLogoOpacity(1), 50); // Fade logo back in
    }, 50);
  };

  // --- AUTH & AVATAR LOGIC (UID-scoped cache & shared AuthRoleContext) ---
  useEffect(() => {
    const syncAvatar = () => {
      if (currentUser) {
        let avatarUrl = currentUser.photoURL;
        let displayName = currentUser.displayName || "User";
        try {
          const localData = JSON.parse(
            localStorage.getItem(`stride_profile_${currentUser.uid}`),
          );
          if (localData && typeof localData.avatarUrl === "string" && localData.avatarUrl) {
            avatarUrl = localData.avatarUrl;
          }
          if (localData && localData.fullName) {
            displayName = localData.fullName;
          }
        } catch {
          /* ignore invalid profile json */
        }
        const resolvedUrl = resolveAvatarUrl(avatarUrl);
        const initials = displayName
          .split(" ")
          .filter(Boolean)
          .map((n) => n[0])
          .join("")
          .toUpperCase();
        setUserAvatar({ url: resolvedUrl, initials });
        writeCachedActiveAvatar(currentUser.uid, resolvedUrl, displayName);
      } else if (!authRoleLoading) {
        clearCachedActiveAvatar();
        setUserAvatar({ url: null, initials: null });
        localStorage.removeItem("userRole");
        localStorage.removeItem("stride_admin_test_config");
        window.dispatchEvent(new Event("stride_config_updated"));
      }
    };

    const t = setTimeout(syncAvatar, 0);
    if (authRole && !authRoleLoading) {
      localStorage.setItem("userRole", authRole);
    }

    const handleProfileUpdated = () => {
      setUserAvatar(readCachedActiveAvatar());
    };
    window.addEventListener("stride_profile_updated", handleProfileUpdated);

    return () => {
      clearTimeout(t);
      window.removeEventListener("stride_profile_updated", handleProfileUpdated);
    };
  }, [currentUser, authRole, authRoleLoading]);

  // --- CLICK OUTSIDE DROPDOWNS ---
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        accountDropdownRef.current &&
        !accountDropdownRef.current.contains(event.target)
      ) {
        setIsAccountOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // --- DYNAMIC SEARCH LOGIC ---
  useEffect(() => {
    const timer = setTimeout(async () => {
      const query = searchQuery.trim();
      if (query.length === 0) {
        setSearchResults([]);
        setIsSearching(false);
        return;
      }

      setIsSearching(true);

      try {
        const supabaseClient = window.supabase || (await loadSupabase().catch(() => null));
        if (!supabaseClient) {
          setSearchResults([
            { type: "error", message: "Database connecting... please wait." },
          ]);
          return;
        }
        const safeFilterQuery = query.replace(/[,()*\\"]/g, " ").trim();
        if (!safeFilterQuery) {
          setSearchResults([]);
          return;
        }
        const { data, error } = await supabaseClient
          .from("products")
          .select("id, name, brand, price, main_image_url")
          .or(`name.ilike.%${safeFilterQuery}%,brand.ilike.%${safeFilterQuery}%`)
          .limit(6);

        if (error) throw error;

        if (data.length === 0) {
          setSearchResults([
            { type: "error", message: `No products found matching "${query}"` },
          ]);
        } else {
          setSearchResults(data);
        }
      } catch (err) {
        console.error("Search error:", err);
        setSearchResults([
          {
            type: "error",
            message: "Error performing search. Please try again.",
          },
        ]);
      } finally {
        setIsSearching(false);
      }
    }, 300); // 300ms debounce

    return () => clearTimeout(timer);
  }, [searchQuery]);

  // --- HANDLERS ---
  const handleMobileMenu = () => {
    setIsMobileMenuOpen((prev) => !prev);
  };

  const handleSearchModal = (isOpen) => {
    setIsSearchOpen(isOpen);
    if (isOpen && !window.supabase) {
      loadSupabase().catch(() => {});
    }
    if (!isOpen) setSearchQuery("");
  };

  useEffect(() => {
    setBodyScrollLock("header-overlay", isMobileMenuOpen || isSearchOpen);
    return () => {
      setBodyScrollLock("header-overlay", false);
    };
  }, [isMobileMenuOpen, isSearchOpen]);

  useEffect(() => {
    if (!isSearchOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        handleSearchModal(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSearchOpen]);

  const handleWishlistClick = (e) => {
    e.preventDefault();
    const isLoggedIn = userRole || (window.auth && window.auth.currentUser);

    if (!isLoggedIn) {
      navigate("/login");
      return;
    }

    const dashboardPath =
      userRole === "admin"
        ? "/admin-dashboard"
        : "/user-dashboard?view=wishlist";
    navigate(dashboardPath);
  };

  const handleLogout = async (e) => {
    e.preventDefault();
    localStorage.removeItem("userRole");
    localStorage.removeItem("stride_admin_test_config");
    clearCachedActiveAvatar();
    window.dispatchEvent(new Event("stride_config_updated"));
    setIsAccountOpen(false);
    try {
      const { auth, signOut } = await loadFirebase();
      if (auth) await signOut(auth);
    } catch {
      /* ignore signout errors and proceed to login */
    }
    navigate("/login");
  };

  const checkActiveLink = (pathOrQuery) => {
    if (pathOrQuery.startsWith("?category=")) {
      return (
        location.pathname === "/products" && location.search === pathOrQuery
      );
    }
    return location.pathname === pathOrQuery;
  };

  return (
    <>
      <nav className={`${styles.navbar} ${isScrolled ? styles.scrolled : ""}`}>
        <div className={`container ${styles["header-container"]}`}>
          <div className={styles["nav-content"]}>
            {/* Nav Left - Logo */}
            <div className={styles["nav-left"]}>
              <Link to="/" className={`${styles["logo-link"]} ${isIconsExpanded ? styles["hide-on-expand"] : ""}`} title="Home">
                <img
                  src={
                    theme === "dark"
                      ? "/images/logos/stride_logo_dark.png"
                      : "/images/logos/stride_logo_light.png"
                  }
                  alt="Stride Logo"
                  className={styles["logo-img"]}
                  style={{ opacity: logoOpacity }}
                />
              </Link>
            </div>

            {/* Nav Links (Desktop & Mobile) */}
            <div
              className={`${styles["nav-links"]} ${isMobileMenuOpen ? styles.active : ""}`}
            >
              <button
                type="button"
                className={styles["mobile-menu-close"]}
                onClick={handleMobileMenu}
                aria-label="Close Menu"
              >
                <i className="bi bi-x-lg"></i>
              </button>

              <Link
                to="/products?category=new-arrival"
                className={
                  checkActiveLink("?category=new-arrival") ? styles.active : ""
                }
                onClick={() => isMobileMenuOpen && handleMobileMenu()}
              >
                New Arrivals
              </Link>
              <Link
                to="/products?category=men"
                className={
                  checkActiveLink("?category=men") ? styles.active : ""
                }
                onClick={() => isMobileMenuOpen && handleMobileMenu()}
              >
                Men
              </Link>
              <Link
                to="/products?category=women"
                className={
                  checkActiveLink("?category=women") ? styles.active : ""
                }
                onClick={() => isMobileMenuOpen && handleMobileMenu()}
              >
                Women
              </Link>
              <Link
                to="/about"
                className={checkActiveLink("/about") ? styles.active : ""}
                onClick={() => isMobileMenuOpen && handleMobileMenu()}
              >
                About
              </Link>
              <Link
                to="/contact"
                className={checkActiveLink("/contact") ? styles.active : ""}
                onClick={() => isMobileMenuOpen && handleMobileMenu()}
              >
                Contact
              </Link>
            </div>

            {/* Nav Right - Icons */}
            <div className={styles["nav-right"]}>
              <div className={`${styles["expandable-wrapper"]} ${isIconsExpanded ? styles.expanded : ""}`}>
                <button 
                  className={`${styles["icon-btn"]} ${styles["expand-toggle-btn"]}`}
                  onClick={() => setIsIconsExpanded(!isIconsExpanded)}
                  aria-label={isIconsExpanded ? "Collapse Icons" : "Expand Icons"}
                >
                  <i className={`bi ${isIconsExpanded ? "bi-chevron-right" : "bi-chevron-left"}`}></i>
                </button>

                <div className={styles["expandable-icons"]}>
                  <button
                    className={`${styles["icon-btn"]} ${styles["search-toggle-btn"]}`}
                    onClick={() => handleSearchModal(true)}
                    aria-label="Search"
                  >
                    <i className="bi bi-search"></i>
                  </button>

                  <button
                    className={`${styles["icon-btn"]} ${styles["theme-toggle-btn"]}`}
                    onClick={toggleTheme}
                    aria-label="Toggle Theme"
                  >
                    <i
                      className={`bi ${theme === "dark" ? "bi-moon" : "bi-sun"}`}
                    ></i>
                  </button>

                  <button
                    type="button"
                    className={`${styles["icon-btn"]} ${styles["wishlist-btn"]}`}
                    onClick={handleWishlistClick}
                    aria-label="Wishlist"
                  >
                    <i className="bi bi-heart"></i>
                  </button>

                  {/* Cart Button */}
                  <button
                    className={`${styles["icon-btn"]} ${styles["cart-btn"]}`}
                    aria-label="Shopping Cart"
                    onClick={() => setIsCartOpen(true)}
                  >
                    <i className="bi bi-cart"></i>
                    {cartCount > 0 && (
                      <span className={styles["cart-badge"]}>{cartCount}</span>
                    )}
                  </button>
                </div>
              </div>

              {/* Hamburger Menu - Outside and before Avatar */}
              <button
                className={`${styles["mobile-menu-btn"]} ${styles["icon-btn"]}`}
                onClick={handleMobileMenu}
                aria-label="Menu"
              >
                <i className="bi bi-list"></i>
              </button>

              {/* Account Dropdown - Always visible and Last */}
              <div
                className={styles["account-container"]}
                ref={accountDropdownRef}
              >
                <button
                  className={`${styles["icon-btn"]} ${styles["account-btn"]} ${(userAvatar.url || userAvatar.initials) ? styles["avatar-active"] : ""}`}
                  aria-label="Account"
                  style={{ padding: 0 }}
                  onClick={() => {
                    if (!currentUser) {
                      navigate("/login");
                    } else {
                      setIsAccountOpen(!isAccountOpen);
                    }
                  }}
                >
                  {userAvatar.url || userAvatar.initials ? (
                    <div
                      style={{
                        width: "100%",
                        height: "100%",
                        borderRadius: "50%",
                        border: "2px solid var(--color-accent)",
                        fontSize: "0.95rem",
                        fontWeight: "bold",
                        color: "var(--color-accent)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: "var(--color-secondary)",
                        overflow: "hidden",
                      }}
                    >
                      {userAvatar.url ? (
                        <img
                          src={userAvatar.url}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            e.currentTarget.onerror = null;
                            e.currentTarget.src = DEFAULT_AVATAR;
                          }}
                          style={{
                            width: "100%",
                            height: "100%",
                            objectFit: "cover",
                          }}
                          alt="Profile"
                        />
                      ) : (
                        <span>{userAvatar.initials}</span>
                      )}
                    </div>
                  ) : (
                    <i className="bi bi-person"></i>
                  )}
                </button>

                {currentUser && (
                  <div
                    className={`${styles["account-dropdown"]} ${isAccountOpen ? styles.show : ""}`}
                  >
                    <Link
                      to={
                        userRole === "admin"
                          ? "/admin-dashboard"
                          : "/user-dashboard"
                      }
                      className={styles["dropdown-item"]}
                      onClick={() => setIsAccountOpen(false)}
                    >
                      <i className="bi bi-grid-1x2"></i>
                      <span>Dashboard</span>
                    </Link>
                    {userRole === "client" && (
                      <Link
                        to="/user-dashboard?view=profile"
                        className={styles["dropdown-item"]}
                        onClick={() => setIsAccountOpen(false)}
                      >
                        <i className="bi bi-person"></i>
                        <span>My Account</span>
                      </Link>
                    )}
                    <div className={styles["dropdown-divider"]}></div>
                    <a
                      href="#"
                      className={styles["dropdown-item"]}
                      onClick={handleLogout}
                    >
                      <i className="bi bi-box-arrow-right"></i>
                      <span>Logout</span>
                    </a>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </nav>

      {/* Mobile Menu Overlay */}
      <div
        className={`${styles["mobile-menu-overlay"]} ${isMobileMenuOpen ? styles.active : ""}`}
        onClick={handleMobileMenu}
      ></div>

      {/* Search Modal Overlay */}
      <div
        className={`${styles["search-modal-overlay"]} ${isSearchOpen ? styles.active : ""}`}
        onClick={(e) =>
          e.target === e.currentTarget && handleSearchModal(false)
        }
      >
        <div className={styles["search-modal-content"]}>
          <div className={styles["search-modal-header"]}>
            <i className="bi bi-search"></i>
            <input
              type="text"
              placeholder="Search for sneakers, brands..."
              autoComplete="off"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoFocus={isSearchOpen}
            />
            <button
              type="button"
              className={styles["close-search-btn"]}
              aria-label="Close search"
              onClick={() => handleSearchModal(false)}
            >
              <i className="bi bi-x-lg"></i>
            </button>
          </div>

          <div className={styles["search-results"]}>
            {isSearching && (
              <div className={styles["no-search-results"]}>Searching...</div>
            )}

            {!isSearching &&
              searchResults.map((result, idx) => {
                if (result.type === "error") {
                  return (
                    <div key={idx} className={styles["no-search-results"]}>
                      {result.message}
                    </div>
                  );
                }

                return (
                  <Link
                    key={result.id}
                    to={`/product-detail?id=${result.id}`}
                    className={styles["search-result-item"]}
                    onClick={() => handleSearchModal(false)}
                  >
                    <img
                      src={optimizeCloudinaryUrl(result.main_image_url, 120)}
                      alt={result.name}
                      className={styles["search-result-img"]}
                      width={52}
                      height={52}
                      loading="lazy"
                      decoding="async"
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = "/images/logos/stride_logo_dark.png";
                      }}
                    />
                    <div className={styles["search-result-info"]}>
                      <span className={styles["search-result-brand"]}>
                        {result.brand}
                      </span>
                      <span className={styles["search-result-name"]}>
                        {result.name}
                      </span>
                      <span className={styles["search-result-price"]}>
                        {typeof window.formatPrice === "function"
                          ? window.formatPrice(result.price)
                          : `$${result.price.toFixed(2)}`}
                      </span>
                    </div>
                  </Link>
                );
              })}
          </div>
        </div>
      </div>
    </>
  );
}
