import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { useUserRole } from "../../../hooks/useUserRole";
import styles from "./Footer.module.css";

export default function Footer() {
  const [currentYear] = useState(() => new Date().getFullYear());
  const [isHeartFilled, setIsHeartFilled] = useState(false);
  const { user, isAdmin, loading: authLoading } = useUserRole();

  const accountRoute =
    !authLoading && !user
      ? `/login?redirect=${encodeURIComponent("/user-dashboard?view=profile")}`
      : isAdmin || localStorage.getItem("userRole") === "admin"
        ? "/admin-dashboard?view=profile"
        : "/user-dashboard?view=profile";

  // Keep global toast helper initialized
  useEffect(() => {

    if (!window.showToast) {
      window.showToast = function (message) {
        const existingToast = document.querySelector(".toast");
        if (existingToast) existingToast.remove();

        const toast = document.createElement("div");
        toast.className = "toast";
        toast.textContent = message;
        toast.style.cssText = `
          position: fixed;
          bottom: 2rem;
          right: 2rem;
          background: var(--color-primary);
          color: var(--color-primary-fg);
          padding: 1rem 1.5rem;
          border-radius: 0.5rem;
          box-shadow: 0 10px 30px -10px rgba(0, 0, 0, 0.3);
          z-index: 10000;
          animation: slideUp 0.3s ease-out;
        `;
        document.body.appendChild(toast);

        setTimeout(() => {
          toast.style.opacity = "0";
          toast.style.transform = "translateY(20px)";
          toast.style.transition = "all 0.3s ease-out";
          setTimeout(() => toast.remove(), 300);
        }, 3000);
      };
    }

    return () => {};
  }, []);

  const toggleHeart = () => {
    setIsHeartFilled(!isHeartFilled);
  };

  return (
    <footer className={styles.footer}>
      <div className="container">
        <div className={styles["footer-top"]}>
          <div className={styles["footer-brand-section"]}>
            <Link to="/">
              <img
                src="/images/logos/stride_logo_dark.png"
                alt="Stride Logo"
                className={`${styles["footer-logo"]} ${styles["logo-for-dark-bg"]}`}
              />
              <img
                src="/images/logos/stride_logo_light.png"
                alt="Stride Logo"
                className={`${styles["footer-logo"]} ${styles["logo-for-light-bg"]}`}
              />
            </Link>
            <p className={styles["footer-description"]}>
              Your destination for authentic sneakers from the world's leading
              brands.
            </p>
          </div>

          <div className={styles["footer-links-grid"]}>
            <div className={styles["footer-column"]}>
              <h3 className={styles["footer-title"]}>Quick Links</h3>
              <ul className={styles["footer-links"]}>
                <li>
                  <Link to={accountRoute}>My Account</Link>
                </li>
                <li>
                  <Link to="/products">Products</Link>
                </li>
                <li>
                  <Link to="/about">About Us</Link>
                </li>
              </ul>
            </div>

            <div className={styles["footer-column"]}>
              <h3 className={styles["footer-title"]}>Customer Service</h3>
              <ul className={styles["footer-links"]}>
                <li>
                  <Link to="/contact">Contact Us</Link>
                </li>
                <li>
                  <Link to="/returns-exchanges">Return & Exchange</Link>
                </li>
                <li>
                  <Link to="/privacy-policy">Privacy Policy</Link>
                </li>
                <li>
                  <Link to="/faq">FAQ</Link>
                </li>
              </ul>
            </div>

            <div className={styles["footer-column"]}>
              <h3 className={styles["footer-title"]}>Menu</h3>
              <ul className={styles["footer-links"]}>
                <li>
                  <Link to="/products?category=new-arrival">New Arrivals</Link>
                </li>
                <li>
                  <Link to="/products?category=men">Men</Link>
                </li>
                <li>
                  <Link to="/products?category=women">Women</Link>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className={styles["footer-middle"]}>
          <div className={styles["footer-social"]}>
            <h3 className={styles["footer-title"]}>Follow Us</h3>
            <div className={styles["social-icons"]}>
              <a
                href="https://www.facebook.com/hashirsajid58200p/"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Facebook"
              >
                <i className="bi bi-facebook"></i>
              </a>
              <a
                href="https://www.instagram.com/hashirsajid58200p/"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Instagram"
              >
                <i className="bi bi-instagram"></i>
              </a>
              <a
                href="https://x.com/hs58200p"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="X Twitter"
              >
                <i className="bi bi-twitter-x"></i>
              </a>
              <a
                href="https://www.tiktok.com/@hashirsajid58200p"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="TikTok"
              >
                <i className="bi bi-tiktok"></i>
              </a>
              <a
                href="https://www.youtube.com/@hashirsajid58200p"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="YouTube"
              >
                <i className="bi bi-youtube"></i>
              </a>
            </div>
          </div>

          <div className={styles["footer-payments"]}>
            <img src="/images/logos/payments/jazzcash.png" alt="JazzCash" />
            <img src="/images/logos/payments/easypaisa.webp" alt="EasyPaisa" />
            <img src="/images/logos/payments/baadmay.svg" alt="Baadmay" />
            <img
              src="/images/logos/payments/mastercard.webp"
              alt="Mastercard"
            />
            <img src="/images/logos/payments/visa.webp" alt="Visa" />
            <img src="/images/logos/payments/unionpay.webp" alt="UnionPay" />
          </div>
        </div>

        <div className={styles["footer-bottom"]}>
          <p>
            &copy; <span>{currentYear}</span> - Stride - Made with{" "}
            <button
              type="button"
              onClick={toggleHeart}
              aria-label={isHeartFilled ? "Unlike Stride" : "Like Stride"}
              aria-pressed={isHeartFilled}
              style={{
                background: "none",
                border: "none",
                padding: 0,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                color: "inherit",
              }}
            >
              <i
                className={`bi ${isHeartFilled ? `bi-heart-fill ${styles.filled}` : "bi-heart"} ${styles["heart-icon"]}`}
                aria-hidden="true"
              ></i>
            </button>{" "}
            by
            <a
              href="https://github.com/hashirsajid58200p"
              target="_blank"
              rel="noopener noreferrer"
              className={styles["creator-name"]}
              data-fullname="Hashir Sajid"
            >
              HS
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
