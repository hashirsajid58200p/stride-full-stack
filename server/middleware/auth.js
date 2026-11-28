// server/middleware/auth.js
const admin = require("../config/firebaseAdmin");

/**
 * Middleware: Requires a valid Firebase ID Token in Authorization: Bearer <token>
 */
async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: "Authentication token is required" });
  }

  try {
    if (!admin || !admin.apps || admin.apps.length === 0) {
      throw new Error("Firebase Admin SDK is not initialized.");
    }
    const decodedToken = await admin.auth().verifyIdToken(token);
    req.user = decodedToken;
    next();
  } catch (err) {
    console.error("[Auth Middleware Error]:", err.message);
    return res.status(401).json({ error: "Invalid or expired authentication token" });
  }
}

/**
 * Middleware: Requires the authenticated user to possess role === 'admin' in Custom Claims
 */
async function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: "Authentication required" });
  }

  if (req.user.role === "admin") {
    return next();
  }

  // Fallback: If token claim hasn't refreshed yet, check Firebase Auth custom claims or verified ADMIN_EMAILS
  try {
    if (admin && admin.apps && admin.apps.length > 0) {
      const userRecord = await admin.auth().getUser(req.user.uid);
      if (userRecord.customClaims && userRecord.customClaims.role === "admin") {
        req.user.role = "admin";
        return next();
      }

      // Check ADMIN_EMAILS only when the Firebase account email is verified
      if (process.env.ADMIN_EMAILS && req.user.email && req.user.email_verified === true) {
        const adminList = process.env.ADMIN_EMAILS.split(",").map((e) => e.trim().toLowerCase());
        if (adminList.includes(req.user.email.toLowerCase())) {
          await admin.auth().setCustomUserClaims(req.user.uid, { role: "admin" });
          req.user.role = "admin";
          return next();
        }
      }
    }
  } catch (err) {
    console.error("[requireAdmin check error]:", err.message);
  }

  return res.status(403).json({ error: "Admin authorization required for this action" });
}

/**
 * Optional Auth Middleware: Attaches req.user if a valid token is sent, but allows guests to proceed
 */
async function optionalAuth(req, res, next) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;

  if (token) {
    try {
      if (admin && admin.apps && admin.apps.length > 0) {
        req.user = await admin.auth().verifyIdToken(token);
      }
    } catch (err) {
      // Ignore token verification error for guest sessions
      req.user = null;
    }
  }
  next();
}

module.exports = { requireAuth, requireAdmin, optionalAuth };
