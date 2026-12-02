import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { getApiUrl } from "../../utils/apiConfig";
import { loadFirebase } from "../../utils/firebaseLoader";
import { getSafeRedirectPath } from "../../utils/safeRedirect";
import styles from "./Login.module.css";
import CustomCheckbox from "../../components/UI/CustomCheckbox";
import SEO from "../../components/SEO/SEO";
import { writeCachedActiveAvatar } from "../../utils/avatars";

export default function Login() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectParam = searchParams.get("redirect");
  const safeRedirect = redirectParam
    ? getSafeRedirectPath(redirectParam, "/user-dashboard")
    : null;
  const emailParam = searchParams.get("email");
  const redirectTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    };
  }, []);

  const [formData, setFormData] = useState({
    email: emailParam || "",
    password: "",
    rememberMe: false,
  });
  const [errors, setErrors] = useState({ email: "", password: "", form: "" });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const clearErrors = () => setErrors({ email: "", password: "", form: "" });

  const handleInputChange = (e) => {
    const { id, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [id]: type === "checkbox" ? checked : value,
    }));
    clearErrors();
  };

  const processLoginResult = async (user) => {
    try {
      const idToken = await user.getIdToken(true);

      const response = await fetch(getApiUrl("/api/auth/verify"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      });

      const result = await response.json();

      if (!response.ok) {
        console.error("Server Auth Verification Failed Details:", result);
        throw new Error(result.error || "Server verification failed");
      }

      // Check role strictly from verified token claims and server verification response
      const idTokenResult = await user.getIdTokenResult(true);
      const isUserAdmin =
        idTokenResult.claims?.role === "admin" ||
        result.user?.role === "admin";

      // Cache active user's own avatar cleanly so refresh never flashes a previous user's avatar
      let cachedAvatarUrl = user.photoURL;
      let cachedName = user.displayName || "User";
      try {
        const storedProfile = JSON.parse(localStorage.getItem(`stride_profile_${user.uid}`) || "null");
        if (storedProfile?.avatarUrl) cachedAvatarUrl = storedProfile.avatarUrl;
        if (storedProfile?.fullName) cachedName = storedProfile.fullName;
      } catch {
        /* ignore invalid profile json */
      }
      writeCachedActiveAvatar(user.uid, cachedAvatarUrl, cachedName);

      if (isUserAdmin) {
        localStorage.setItem("userRole", "admin");
        if (window.showToast)
          window.showToast("Admin access verified! Opening Admin Control Center...", "success");
        redirectTimerRef.current = setTimeout(() => navigate("/admin-dashboard"), 1200);
      } else {
        localStorage.setItem("userRole", "client");
        if (window.showToast)
          window.showToast("Welcome back to Stride!", "success");
        redirectTimerRef.current = setTimeout(
          () => navigate(safeRedirect || "/user-dashboard"),
          1200,
        );
      }
    } catch (error) {
      console.error("Verification Error:", error);
      setErrors((prev) => ({
        ...prev,
        form: error.message || "Server verification failed.",
      }));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    clearErrors();

    const trimmedEmail = formData.email.trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!trimmedEmail || !emailRegex.test(trimmedEmail)) {
      setErrors((prev) => ({
        ...prev,
        email: "Please enter a valid email address.",
      }));
      return;
    }

    if (formData.password.length < 6) {
      setErrors((prev) => ({
        ...prev,
        password: "Password must be at least 6 characters.",
      }));
      return;
    }

    setIsSubmitting(true);

    try {
      const {
        auth,
        setPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
        signInWithEmailAndPassword,
      } = await loadFirebase();
      if (!auth) throw new Error("Authentication system not ready.");

      const persistenceType = formData.rememberMe
        ? browserLocalPersistence
        : browserSessionPersistence;
      await setPersistence(auth, persistenceType);

      const userCredential = await signInWithEmailAndPassword(
        auth,
        formData.email,
        formData.password,
      );
      await processLoginResult(userCredential.user);
    } catch (error) {
      console.error("Auth Error:", error);
      if (error.code === "auth/invalid-credential") {
        setErrors((prev) => ({
          ...prev,
          email: " ",
          password: "Invalid email or password. Please try again.",
        }));
      } else if (error.code === "auth/invalid-email") {
        setErrors((prev) => ({
          ...prev,
          email: "Please enter a valid email address.",
        }));
      } else if (error.code === "auth/too-many-requests") {
        setErrors((prev) => ({
          ...prev,
          form: "Too many failed attempts. Please try again later.",
        }));
      } else if (error.code === "auth/network-request-failed") {
        setErrors((prev) => ({
          ...prev,
          form: "Network error. Please check your internet connection.",
        }));
      } else {
        setErrors((prev) => ({
          ...prev,
          form: "An unexpected error occurred. Please try again.",
        }));
      }
      setIsSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    clearErrors();
    setIsSubmitting(true);
    try {
      const { auth, googleProvider, signInWithPopup } = await loadFirebase();
      if (!auth || !googleProvider)
        throw new Error("Google Auth not ready.");

      const userCredential = await signInWithPopup(
        auth,
        googleProvider,
      );
      await processLoginResult(userCredential.user);
    } catch (error) {
      console.error("Google Login Error:", error);
      if (error.code === "auth/popup-closed-by-user") {
        setErrors((prev) => ({
          ...prev,
          form: "Google sign-in was canceled.",
        }));
      } else {
        setErrors((prev) => ({
          ...prev,
          form: "Google Log-In failed. Please try again.",
        }));
      }
      setIsSubmitting(false);
    }
  };

  return (
    <main className={styles["login-page-wrapper"]}>
      <SEO
        title="Sign In"
        description="Sign in to your Stride customer or admin account."
        noindex={true}
      />
      <div className={styles["split-card"]}>
        <div className={styles["split-card-left"]}>
          <div className={styles["login-header"]}>
            <h1 className={styles.title}>Login</h1>
            <p className={styles.subtitle}>
              Hi, Welcome back
              <img
                src="/images/logos/login.png"
                alt="Robot Icon"
                className={styles["welcome-icon"]}
              />
            </p>
          </div>

          <form className={styles["login-form"]} onSubmit={handleSubmit}>
            <div className={styles["form-group"]}>
              <label htmlFor="email">Email</label>
              <input
                type="email"
                id="email"
                autoComplete="username"
                spellCheck={false}
                required
                placeholder="Email Address"
                value={formData.email}
                onChange={handleInputChange}
                className={errors.email ? styles.invalid : ""}
              />
              {errors.email && (
                <span className={`${styles["input-error"]} ${styles.show}`}>
                  {errors.email}
                </span>
              )}
            </div>

            <div className={styles["form-group"]}>
              <label htmlFor="password">Password</label>
              <input
                type="password"
                id="password"
                autoComplete="current-password"
                required
                placeholder="Password"
                value={formData.password}
                onChange={handleInputChange}
                className={errors.password ? styles.invalid : ""}
              />
              {errors.password && (
                <span className={`${styles["input-error"]} ${styles.show}`}>
                  {errors.password}
                </span>
              )}
            </div>

            <div className={styles["form-options"]}>
              <div className={styles["checkbox-group"]}>
                <CustomCheckbox
                  id="rememberMe"
                  label="Remember me"
                  checked={formData.rememberMe}
                  onChange={handleInputChange}
                />
              </div>
              <Link to="/forgot-password" className={styles["forgot-link"]}>
                Forgot Password?
              </Link>
            </div>

            {errors.form && (
              <div className={`${styles["form-error"]} ${styles.show}`}>
                {errors.form}
              </div>
            )}

            <button
              type="submit"
              className={styles["submit-btn"]}
              disabled={isSubmitting}
            >
              {isSubmitting ? "LOGGING IN..." : "LOGIN"}
            </button>

            <div className={styles.divider}>
              <span>OR</span>
            </div>

            <div className={styles["social-login"]}>
              <button
                type="button"
                className={styles["social-btn"]}
                onClick={handleGoogleLogin}
                disabled={isSubmitting}
              >
                <i className="bi bi-google"></i> Continue with Google
              </button>
            </div>

            <p className={styles["signup-link"]}>
              Don't have an account?{" "}
              <Link
                to={
                  safeRedirect
                    ? `/signup?redirect=${encodeURIComponent(safeRedirect)}${formData.email ? `&email=${encodeURIComponent(formData.email)}` : ""}`
                    : "/signup"
                }
              >
                Sign Up
              </Link>
            </p>
          </form>
        </div>

        <div className={styles["split-card-right"]}></div>
      </div>
    </main>
  );
}
