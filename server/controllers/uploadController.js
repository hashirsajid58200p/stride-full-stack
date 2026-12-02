// server/controllers/uploadController.js
const cloudinary = require("cloudinary").v2;
const { isSafeImageInput, validateImageDataUri } = require("../utils/imageSafety");
const { sendError } = require("../utils/safeError");

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

function sanitizeSlug(value, fallback = "image") {
  const cleaned = String(value || fallback)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return cleaned || fallback;
}

/**
 * Authenticated server-side image upload to Cloudinary.
 * - Regular users may only upload into stride/avatars/<uid>.
 * - Admins may also upload into stride/products.
 */
exports.uploadImage = async (req, res) => {
  try {
    if (!req.user?.uid) {
      return res.status(401).json({ error: "Authentication required" });
    }

    const { imageData, folder, customName } = req.body || {};
    if (!isSafeImageInput(imageData)) {
      return res.status(400).json({ error: "Valid image payload is required" });
    }

    const dataCheck = validateImageDataUri(imageData, MAX_UPLOAD_BYTES);
    if (!dataCheck.valid) {
      return res.status(400).json({ error: dataCheck.error });
    }

    const isAdmin = req.user.role === "admin";
    const userAvatarFolder = `stride/avatars/${req.user.uid}`;
    let targetFolder = userAvatarFolder;

    if (folder === "stride/products") {
      if (!isAdmin) {
        return res.status(403).json({ error: "Admin authorization required for product uploads" });
      }
      targetFolder = "stride/products";
    } else if (folder && folder !== userAvatarFolder && folder !== "stride/avatars") {
      return res.status(403).json({ error: "Invalid upload folder for your role" });
    }

    const uploadOptions = {
      folder: targetFolder,
      asset_folder: targetFolder,
      resource_type: "image",
      overwrite: true,
    };

    if (customName) {
      uploadOptions.public_id = `${sanitizeSlug(customName)}-${Date.now()}`;
    } else if (targetFolder === userAvatarFolder) {
      uploadOptions.public_id = `avatar-${Date.now()}`;
    }

    const result = await cloudinary.uploader.upload(imageData.trim(), uploadOptions);
    return res.status(200).json({
      success: true,
      secure_url: result.secure_url,
      public_id: result.public_id,
    });
  } catch (error) {
    return sendError(res, 500, "Failed to upload image", error);
  }
};
