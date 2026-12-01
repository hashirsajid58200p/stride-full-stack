import { ref, set } from "firebase/database";

function safeParseList(raw) {
  try {
    const parsed = JSON.parse(raw || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function normalizeWishlistColor(color) {
  if (
    color === undefined ||
    color === null ||
    String(color).trim() === "" ||
    String(color).trim().toLowerCase() === "standard"
  ) {
    return "Default";
  }
  const c = String(color).trim();
  return c.toLowerCase() === "default" ? "Default" : c;
}

export function getWishlistStorageKey(user = null) {
  const activeUser = user || (typeof window !== "undefined" ? window.auth?.currentUser : null);
  return activeUser ? `strideWishlist_${activeUser.uid}` : "strideWishlist_guest";
}

export function getWishlistItems(user = null) {
  const activeUser = user || (typeof window !== "undefined" ? window.auth?.currentUser : null);
  const key = getWishlistStorageKey(activeUser);
  let localItems = safeParseList(localStorage.getItem(key));

  if (localItems.length === 0 && activeUser?.email) {
    const emailKey = `strideWishlist_${activeUser.email.toLowerCase().replace(/[^a-z0-9]/g, "_")}`;
    localItems = safeParseList(localStorage.getItem(emailKey));
    if (localItems.length > 0) {
      localStorage.setItem(key, JSON.stringify(localItems));
    }
  }
  return localItems;
}

export function saveWishlistItems(list, triggerEvent = true, dbInstance = null, user = null) {
  const activeUser = user || (typeof window !== "undefined" ? window.auth?.currentUser : null);
  const key = getWishlistStorageKey(activeUser);
  localStorage.setItem(key, JSON.stringify(list));

  if (activeUser) {
    if (activeUser.email) {
      const emailKey = `strideWishlist_${activeUser.email.toLowerCase().replace(/[^a-z0-9]/g, "_")}`;
      localStorage.setItem(emailKey, JSON.stringify(list));
    }
    const targetDb = dbInstance || (typeof window !== "undefined" ? window.firebaseDb : null);
    if (targetDb) {
      try {
        set(ref(targetDb, `users/${activeUser.uid}/wishlist`), list).catch(() => {});
      } catch {
        /* ignore RTDB sync errors */
      }
    }
  }

  if (triggerEvent) {
    window.dispatchEvent(new Event("wishlistUpdated"));
  }
}

export function buildWishlistEngine(dbInstance = null) {
  return {
    getKey: () => getWishlistStorageKey(),
    get: () => getWishlistItems(),
    save: (list, triggerEvent = true) => saveWishlistItems(list, triggerEvent, dbInstance),
    normalizeColor: normalizeWishlistColor,
    generateId: (productId, color) => `${productId}|${normalizeWishlistColor(color)}`,
    isSpecificWished(productId, color) {
      const compId = this.generateId(productId, color);
      return this.get().some(
        (item) => String(item.id).toLowerCase() === String(compId).toLowerCase(),
      );
    },
    toggleFromCard(product) {
      return this.toggleSpecific(product, "Default", product.main_image_url || product.img);
    },
    toggleSpecific(product, color, img) {
      const user = typeof window !== "undefined" ? window.auth?.currentUser : null;
      if (!user) {
        if (window.showToast) {
          window.showToast("Please sign in to save items to your wishlist", "info");
        }
        const currentPath = window.location.pathname + window.location.search;
        window.location.href = `/login?redirect=${encodeURIComponent(currentPath)}`;
        return false;
      }

      const list = this.get();
      const safeColor = this.normalizeColor(color);
      const compId = this.generateId(product.id, safeColor);
      const index = list.findIndex(
        (item) => String(item.id).toLowerCase() === String(compId).toLowerCase(),
      );

      let isNowWished = false;
      if (index > -1) {
        list.splice(index, 1);
        if (window.showToast) window.showToast("Removed from wishlist");
      } else {
        list.push({
          id: compId,
          productId: product.id,
          name: product.name,
          brand: product.brand,
          price: product.price,
          img: img || product.main_image_url || product.img,
          color: safeColor,
        });
        isNowWished = true;
        const suffix = safeColor !== "Default" ? ` (${safeColor})` : "";
        if (window.showToast) {
          window.showToast(`${product.name}${suffix} added to wishlist!`, "success");
        }
      }
      this.save(list);
      return isNowWished;
    },
  };
}

export const WishlistEngine = buildWishlistEngine();

if (typeof window !== "undefined" && !window.WishlistEngine) {
  window.WishlistEngine = WishlistEngine;
}
