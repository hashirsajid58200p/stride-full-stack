const DEFAULT_ADMIN_TEST_CONFIG = {
  allowAddToCart: true,
  allowBuyNow: true,
  allowReviews: true,
  allowWishlist: true,
  enableChatbot: true,
  enableStripeCheckout: true,
  allowContentDownload: false,
};

export function getAdminTestConfig() {
  try {
    if (typeof localStorage === "undefined" || localStorage.getItem("userRole") !== "admin") {
      return { ...DEFAULT_ADMIN_TEST_CONFIG };
    }
    const saved = localStorage.getItem("stride_admin_test_config");
    if (!saved) return { ...DEFAULT_ADMIN_TEST_CONFIG };
    return { ...DEFAULT_ADMIN_TEST_CONFIG, ...JSON.parse(saved) };
  } catch {
    return { ...DEFAULT_ADMIN_TEST_CONFIG };
  }
}
