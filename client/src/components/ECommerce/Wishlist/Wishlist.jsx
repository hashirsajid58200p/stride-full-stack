import { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import { ref, get } from "firebase/database";
import { optimizeCloudinaryUrl } from "../../../utils/imageOptimizer";
import { WishlistEngine } from "../../../utils/wishlistEngine";
import { whenFirebaseReady } from "../../../utils/firebaseLoader";
import styles from "./Wishlist.module.css";

export default function Wishlist() {
  const [wishlistItems, setWishlistItems] = useState([]);
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  const loadWishlist = useCallback(() => {
    const userRole = localStorage.getItem("userRole");
    const hasAuth = userRole || (window.auth && window.auth.currentUser);

    setIsLoggedIn(!!hasAuth);

    if (hasAuth) {
      setWishlistItems(WishlistEngine.get());
    } else {
      setWishlistItems([]);
    }
  }, []);

  useEffect(() => {
    const initTimer = setTimeout(loadWishlist, 0);
    const handleUpdate = () => loadWishlist();
    window.addEventListener("wishlistUpdated", handleUpdate);

    let authUnsub = null;
    const authListener = async (currentUser, dbInstance = null) => {
      const activeUser = currentUser || window.auth?.currentUser;
      const targetDb = dbInstance || window.firebaseDb;
      if (activeUser && targetDb) {
        try {
          const snap = await get(ref(targetDb, `users/${activeUser.uid}/wishlist`));
          if (snap.exists()) {
            const remoteList = snap.val();
            if (Array.isArray(remoteList) && remoteList.length > 0) {
              localStorage.setItem(
                `strideWishlist_${activeUser.uid}`,
                JSON.stringify(remoteList),
              );
            }
          }
        } catch {
          // Ignore RTDB sync read failure
        }
      }
      loadWishlist();
    };

    const cancelReady = whenFirebaseReady(({ auth, db, onAuthStateChanged }) => {
      if (!auth) return;
      authUnsub = onAuthStateChanged(auth, (user) => authListener(user, db));
    });

    return () => {
      clearTimeout(initTimer);
      cancelReady();
      if (authUnsub) authUnsub();
      window.removeEventListener("wishlistUpdated", handleUpdate);
    };
  }, [loadWishlist]);

  const handleRemove = (idToRemove) => {
    const currentList = WishlistEngine.get().filter(
      (item) => item.id !== idToRemove,
    );
    WishlistEngine.save(currentList);
    if (window.showToast) window.showToast("Item removed from wishlist");
  };

  return (
    <div className={styles["wishlist-component"]}>
      <div className={styles["wishlist-header"]}>
        <h2 className={styles["wishlist-title"]}>My Wishlist</h2>
        <p className={styles["wishlist-subtitle"]}>
          Items you've saved for later.
        </p>
      </div>

      <div className={styles["wishlist-grid"]}>
        {!isLoggedIn ? (
          <div className={styles["empty-wishlist-state"]}>
            <i className="bi bi-lock-fill"></i>
            <h3>Login to view Wishlist</h3>
            <p>Please sign in to see your saved items.</p>
            <Link
              to="/login"
              className={styles["btn-primary"]}
              style={{ width: "auto", padding: "0.8rem 2rem" }}
            >
              Sign In
            </Link>
          </div>
        ) : wishlistItems.length === 0 ? (
          <div className={styles["empty-wishlist-state"]}>
            <i className="bi bi-heartbreak"></i>
            <h3>Your Wishlist is Empty</h3>
            <p>Looks like you haven't saved any favorites yet.</p>
            <Link
              to="/products"
              className={styles["btn-primary"]}
              style={{ width: "auto", padding: "0.8rem 2rem" }}
            >
              Explore Products
            </Link>
          </div>
        ) : (
          wishlistItems.map((item) => (
            <div key={item.id} className={styles["wish-card"]}>
              <button
                className={styles["wishlist-remove-icon"]}
                title="Remove"
                onClick={() => handleRemove(item.id)}
              >
                <i className="bi bi-trash"></i>
              </button>
              <div className={styles["card-img-wrapper"]}>
                <img src={optimizeCloudinaryUrl(item.img, 400)} alt={item.name} loading="lazy" decoding="async" />
              </div>
              <div className={styles["card-main-info"]}>
                <span
                  style={{
                    fontSize: "0.7rem",
                    color: "var(--color-accent)",
                    textTransform: "uppercase",
                    fontWeight: 700,
                  }}
                >
                  {item.brand}
                </span>
                <h4>
                  {item.name}{" "}
                  {item.color !== "Default" && (
                    <span style={{ fontWeight: 400, fontSize: "0.8rem" }}>
                      ({item.color})
                    </span>
                  )}
                </h4>
                <span className={styles["card-price"]}>
                  {typeof window.formatPrice === "function"
                    ? window.formatPrice(item.price)
                    : `$${item.price.toFixed(2)}`}
                </span>
              </div>
              <div className={styles["wish-actions"]}>
                {/* Note: Extracted original productId from the composite ID for the URL */}
                <Link
                  to={`/product-detail?id=${item.id.split("|")[0]}`}
                  className={styles["btn-primary"]}
                >
                  View Details
                </Link>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
