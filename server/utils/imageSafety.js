// server/utils/imageSafety.js

const DATA_IMAGE_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,([a-zA-Z0-9+/=]+)$/i;

/**
 * Validates that an image input is either a safe base64 image data URI
 * or an HTTPS URL pointing to a public non-loopback/non-private host.
 */
function isSafeImageInput(url) {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();
  if (DATA_IMAGE_RE.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (!host || !host.includes(".")) return false;
    if (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host === "::" ||
      host === "::1" ||
      host.startsWith("::ffff:") ||
      /^(fc|fd|fe[89ab])/i.test(host) ||
      /^0\./.test(host) ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^(0x[0-9a-f]+|\d+)$/i.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Extracts and validates a base64 image data URI against a byte limit.
 */
function validateImageDataUri(dataUri, maxBytes = 2 * 1024 * 1024) {
  if (!dataUri || typeof dataUri !== "string") {
    return { valid: false, error: "Image payload is required" };
  }
  const trimmed = dataUri.trim();
  const match = trimmed.match(DATA_IMAGE_RE);
  if (!match) {
    return {
      valid: false,
      error: "Only PNG, JPEG, WEBP, or GIF image uploads are allowed",
    };
  }
  const decodedBytes = Buffer.byteLength(match[2], "base64");
  if (decodedBytes === 0 || decodedBytes > maxBytes) {
    return {
      valid: false,
      error: `Image size must be between 1 byte and ${Math.round(maxBytes / (1024 * 1024))}MB`,
    };
  }
  return { valid: true, mimeSubtype: match[1].toLowerCase(), bytes: decodedBytes };
}

module.exports = { isSafeImageInput, validateImageDataUri };
