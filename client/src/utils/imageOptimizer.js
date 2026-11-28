/**
 * Inserts Cloudinary automatic format & quality transformations (`f_auto,q_auto`)
 * plus responsive width resizing without mutating non-Cloudinary or data URLs.
 */
export function optimizeCloudinaryUrl(url, width = 800) {
  if (!url || typeof url !== "string") return url || "";
  if (!url.includes("res.cloudinary.com") || !url.includes("/image/upload/")) {
    return url;
  }
  if (url.includes("/image/upload/f_auto")) {
    return url;
  }
  const transform = width ? `f_auto,q_auto,w_${width},c_limit` : "f_auto,q_auto";
  return url.replace("/image/upload/", `/image/upload/${transform}/`);
}
