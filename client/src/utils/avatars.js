/**
 * Stride character avatar presets (400x400 WebP, Stride orange #ff6b00 studio backdrop).
 */
export const MALE_AVATARS = [
  "/images/avatars/male_01.webp",
  "/images/avatars/male_02.webp",
  "/images/avatars/male_03.webp",
  "/images/avatars/male_04.webp",
  "/images/avatars/male_05.webp",
];

export const FEMALE_AVATARS = [
  "/images/avatars/female_01.webp",
  "/images/avatars/female_02.webp",
  "/images/avatars/female_03.webp",
  "/images/avatars/female_04.webp",
  "/images/avatars/female_05.webp",
];

export const ALL_AVATARS = [...MALE_AVATARS, ...FEMALE_AVATARS];

export const DEFAULT_AVATAR = FEMALE_AVATARS[0];

const LEGACY_AVATAR_MAP = {
  "stride/avatars/male_04": MALE_AVATARS[0],
  "stride/profiles/FSociety_wjjqjq": MALE_AVATARS[1],
  "stride/avatars/female_01": FEMALE_AVATARS[0],
  "stride/avatars/fuwsj6czu1mgoz8svbls": FEMALE_AVATARS[1],
};

export function resolveAvatarUrl(url) {
  if (!url) return null;
  const prodPrefix = "https://stride-full-stack.vercel.app/images/avatars/";
  if (url.startsWith(prodPrefix)) {
    return url.slice("https://stride-full-stack.vercel.app".length);
  }
  for (const [legacyId, replacement] of Object.entries(LEGACY_AVATAR_MAP)) {
    if (url.includes(legacyId)) return replacement;
  }
  return url;
}

export function toAuthAvatarUrl(url) {
  if (!url) return "";
  if (url.startsWith("http://") || url.startsWith("https://")) return url;
  const origin =
    typeof window !== "undefined" && window.location?.origin?.startsWith("http")
      ? window.location.origin
      : "https://stride-full-stack.vercel.app";
  return `${origin}${url.startsWith("/") ? url : `/${url}`}`;
}

const ACTIVE_PROFILE_KEY = "stride_active_profile";

export function readCachedActiveAvatar() {
  try {
    if (!localStorage.getItem("userRole")) return { url: null, initials: null };
    const cached = JSON.parse(localStorage.getItem(ACTIVE_PROFILE_KEY) || "null");
    if (cached && (cached.url || cached.initials)) {
      return { url: resolveAvatarUrl(cached.url), initials: cached.initials || null };
    }
  } catch {
    /* ignore malformed cache */
  }
  return { url: null, initials: null };
}

export function writeCachedActiveAvatar(uid, url, displayName = "User") {
  try {
    const initials = (displayName || "User")
      .split(" ")
      .filter(Boolean)
      .map((n) => n[0])
      .join("")
      .toUpperCase();
    localStorage.setItem(
      ACTIVE_PROFILE_KEY,
      JSON.stringify({ uid, url: resolveAvatarUrl(url), initials }),
    );
    window.dispatchEvent(new Event("stride_profile_updated"));
  } catch {
    /* ignore storage errors */
  }
}

export function clearCachedActiveAvatar() {
  try {
    localStorage.removeItem(ACTIVE_PROFILE_KEY);
    window.dispatchEvent(new Event("stride_profile_updated"));
  } catch {
    /* ignore storage errors */
  }
}
