const activeScrollLocks = new Set();

/**
 * Coordinates body scroll locking across multiple independent overlays
 * (cart drawer, search modal, mobile menu, PDP modals/lightbox).
 */
export function setBodyScrollLock(lockKey, isLocked) {
  if (typeof document === "undefined") return;
  if (isLocked) {
    activeScrollLocks.add(lockKey);
  } else {
    activeScrollLocks.delete(lockKey);
  }
  document.body.style.overflow = activeScrollLocks.size > 0 ? "hidden" : "";
}
