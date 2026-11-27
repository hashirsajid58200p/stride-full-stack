import React from 'react';

const TestingLabSection = ({ styles, testConfig, setTestConfig }) => {
  const toggleFlag = (key, checked) => {
    setTestConfig((prev) => ({ ...prev, [key]: checked }));
  };

  return (
    <div className={styles["data-table-card"]}>
      <div className={styles["card-header"]}>
        <div>
          <h3 className={styles["card-title"]}>Site Behavior Testing Lab</h3>
          <p className={styles["card-subtitle"]}>
            Control global application features and UI behavior in real-time.
          </p>
        </div>
      </div>
      <div className={styles["testing-grid"]}>
        <div className={styles["testing-item"]}>
          <div className={styles["testing-info"]}>
            <strong className={styles["testing-title"]}>Allow Add to Cart</strong>
            <p className={styles["testing-desc"]}>When disabled, admin Add to Cart testing action is restricted.</p>
          </div>
          <label className={styles["switch"]}>
            <input 
              type="checkbox" 
              checked={Boolean(testConfig.allowAddToCart)}
              onChange={(e) => toggleFlag("allowAddToCart", e.target.checked)}
            />
            <span className={styles["slider"]}></span>
          </label>
        </div>

        <div className={styles["testing-item"]}>
          <div className={styles["testing-info"]}>
            <strong className={styles["testing-title"]}>Allow Buy Now</strong>
            <p className={styles["testing-desc"]}>Toggle direct 'Buy Now' checkout button behavior in Testing Lab.</p>
          </div>
          <label className={styles["switch"]}>
            <input 
              type="checkbox" 
              checked={Boolean(testConfig.allowBuyNow)}
              onChange={(e) => toggleFlag("allowBuyNow", e.target.checked)}
            />
            <span className={styles["slider"]}></span>
          </label>
        </div>

        <div className={styles["testing-item"]}>
          <div className={styles["testing-info"]}>
            <strong className={styles["testing-title"]}>Allow Product Reviews</strong>
            <p className={styles["testing-desc"]}>Control if admin review posting is allowed in Testing Lab.</p>
          </div>
          <label className={styles["switch"]}>
            <input 
              type="checkbox" 
              checked={Boolean(testConfig.allowReviews)}
              onChange={(e) => toggleFlag("allowReviews", e.target.checked)}
            />
            <span className={styles["slider"]}></span>
          </label>
        </div>

        <div className={styles["testing-item"]}>
          <div className={styles["testing-info"]}>
            <strong className={styles["testing-title"]}>Allow Wishlist Action</strong>
            <p className={styles["testing-desc"]}>When disabled, admin cannot add products to the wishlist.</p>
          </div>
          <label className={styles["switch"]}>
            <input 
              type="checkbox" 
              checked={Boolean(testConfig.allowWishlist)}
              onChange={(e) => toggleFlag("allowWishlist", e.target.checked)}
            />
            <span className={styles["slider"]}></span>
          </label>
        </div>

        <div className={styles["testing-item"]}>
          <div className={styles["testing-info"]}>
            <strong className={styles["testing-title"]}>Enable Support Chat</strong>
            <p className={styles["testing-desc"]}>Toggle the floating AI Support widget on/off.</p>
          </div>
          <label className={styles["switch"]}>
            <input 
              type="checkbox" 
              checked={Boolean(testConfig.enableChatbot)}
              onChange={(e) => toggleFlag("enableChatbot", e.target.checked)}
            />
            <span className={styles["slider"]}></span>
          </label>
        </div>

        <div className={styles["testing-item"]}>
          <div className={styles["testing-info"]}>
            <strong className={styles["testing-title"]}>Enable Stripe Checkout</strong>
            <p className={styles["testing-desc"]}>Allow redirection to Stripe for payments.</p>
          </div>
          <label className={styles["switch"]}>
            <input 
              type="checkbox" 
              checked={Boolean(testConfig.enableStripeCheckout)}
              onChange={(e) => toggleFlag("enableStripeCheckout", e.target.checked)}
            />
            <span className={styles["slider"]}></span>
          </label>
        </div>

        <div className={styles["testing-item"]}>
          <div className={styles["testing-info"]}>
            <strong className={styles["testing-title"]}>Admin Content Bypass</strong>
            <p className={styles["testing-desc"]}>When enabled, Admin can right-click and download images/videos.</p>
          </div>
          <label className={styles["switch"]}>
            <input 
              type="checkbox" 
              checked={Boolean(testConfig.allowContentDownload)}
              onChange={(e) => toggleFlag("allowContentDownload", e.target.checked)}
            />
            <span className={styles["slider"]}></span>
          </label>
        </div>
      </div>
    </div>
  );
};

export default TestingLabSection;
