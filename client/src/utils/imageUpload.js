import { getApiUrl } from "./apiConfig";

const ALLOWED_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
]);

export const MAX_IMAGE_UPLOAD_BYTES = 2 * 1024 * 1024;

export function validateImageFile(file) {
  if (!file) return "No file selected.";
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return "Only PNG, JPEG, WEBP, or GIF images are allowed.";
  }
  if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
    return "Image size must be 2MB or less.";
  }
  return null;
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Failed to read image file"));
    reader.readAsDataURL(file);
  });
}

/**
 * Uploads an image file through the authenticated backend API to Cloudinary.
 */
export async function uploadImageFile(file, { folder, customName, idToken }) {
  const validationError = validateImageFile(file);
  if (validationError) {
    throw new Error(validationError);
  }
  if (!idToken) {
    throw new Error("Authentication required to upload images.");
  }

  const imageData = await readFileAsDataUrl(file);
  const response = await fetch(getApiUrl("/api/uploads/image"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      imageData,
      folder,
      customName,
    }),
  });

  const data = await response.json();
  if (!response.ok || !data.secure_url) {
    throw new Error(data.error || "Image upload failed");
  }
  return data.secure_url;
}
