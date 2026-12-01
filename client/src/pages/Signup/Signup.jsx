import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ref, set, get } from "firebase/database";
import { loadFirebase } from "../../utils/firebaseLoader";
import { getSafeRedirectPath } from "../../utils/safeRedirect";
import styles from "./Signup.module.css";
import CustomCheckbox from "../../components/UI/CustomCheckbox";
import CustomSelect from "../../components/UI/CustomSelect/CustomSelect";
import SEO from "../../components/SEO/SEO";
import { MALE_AVATARS, FEMALE_AVATARS, toAuthAvatarUrl } from "../../utils/avatars";

export default function Signup() {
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
    fullName: "",
    mobile: "",
    email: emailParam || "",
    address: "",
    postalCode: "",
    password: "",
    gender: "", // Placeholder mode
    newsletter: false,
    terms: false,
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleInputChange = (e) => {
    const { id, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [id]: type === "checkbox" ? checked : value,
    }));
  };

  const handleSignup = async (e) => {
    e.preventDefault();

    if (!formData.terms) {
      if (window.showToast)
        window.showToast("Please agree to the terms and conditions", "error");
      return;
    }

    if (formData.password.length < 6) {
      if (window.showToast)
        window.showToast("Password must be at least 6 characters", "error");
      return;
    }

    setIsSubmitting(true);

    try {
      const { auth, db, createUserWithEmailAndPassword, updateProfile } =
        await loadFirebase();
      if (!auth || !db) throw new Error("Authentication system not ready.");

      // 1. Create User
      const userCredential = await createUserWithEmailAndPassword(
        auth,
        formData.email,
        formData.password,
      );
      const user = userCredential.user;

      // 2. Assign Avatar based on Gender
      let selectedAvatar = MALE_AVATARS[0];
      if (formData.gender === "male") {
        selectedAvatar =
          MALE_AVATARS[Math.floor(Math.random() * MALE_AVATARS.length)];
      } else if (formData.gender === "female") {
        selectedAvatar =
          FEMALE_AVATARS[Math.floor(Math.random() * FEMALE_AVATARS.length)];
      } else {
        // Fallback for "Prefer not to say" or empty
        selectedAvatar = MALE_AVATARS[0];
      }

      // 3. Attach Full Name & Avatar
      await updateProfile(user, {
        displayName: formData.fullName,
        photoURL: toAuthAvatarUrl(selectedAvatar),
      });

      // 3. Write default role to RTDB
      const userRef = ref(db, `users/${user.uid}`);
      await set(userRef, { role: "client" });

      // 4. Save Extra Details Locally
      const extraUserData = {
        phone: formData.mobile,
        address: formData.address,
        postalCode: formData.postalCode,
      };
      localStorage.setItem(
        `stride_profile_${user.uid}`,
        JSON.stringify(extraUserData),
      );

      if (window.showToast)
        window.showToast("Account created successfully!", "success");

      // 5. Redirect preserving login query parameters
      const targetLoginUrl = safeRedirect
        ? `/login?redirect=${encodeURIComponent(safeRedirect)}&email=${encodeURIComponent(formData.email)}`
        : "/login";
      redirectTimerRef.current = setTimeout(() => navigate(targetLoginUrl), 2000);
    } catch (error) {
      console.error("Signup Error:", error);
      let errorMessage = "Failed to create account.";
      if (error.code === "auth/email-already-in-use") {
        errorMessage = "This email is already in use.";
      } else if (error.code === "auth/invalid-email") {
        errorMessage = "Please enter a valid email address.";
      } else if (error.code === "auth/weak-password") {
        errorMessage = "The password is too weak.";
      }
      if (window.showToast) window.showToast(errorMessage, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleSignup = async () => {
    setIsSubmitting(true);

    try {
      const { auth, db, googleProvider, signInWithPopup } = await loadFirebase();
      if (!auth || !db || !googleProvider)
        throw new Error("Google Auth not ready.");

      const userCredential = await signInWithPopup(
        auth,
        googleProvider,
      );
      const user = userCredential.user;

      // Ensure we don't overwrite an existing admin
      const roleRef = ref(db, `users/${user.uid}/role`);
      const snapshot = await get(roleRef);

      if (!snapshot.exists()) {
        const userRef = ref(db, `users/${user.uid}`);
        await set(userRef, { role: "client" });

        // For Google users, we use their Google profile picture by default
        // No extra action needed here as Firebase handles photoURL automatically
        // but we ensure it's kept in sync if needed.
      }

      if (window.showToast)
        window.showToast("Google account linked successfully!", "success");
      const targetLoginUrl = safeRedirect
        ? `/login?redirect=${encodeURIComponent(safeRedirect)}&email=${encodeURIComponent(formData.email)}`
        : "/login";
      redirectTimerRef.current = setTimeout(() => navigate(targetLoginUrl), 2000);
    } catch (error) {
      console.error("Google Signup Error:", error);
      if (window.showToast) window.showToast("Google Sign-Up failed", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className={styles["signup-page-wrapper"]}>
      <SEO
        title="Create an Account"
        description="Join Stride for exclusive sneaker drops, order tracking, and member discounts."
        noindex={true}
      />
      <div className={styles["split-card"]}>
        <div className={styles["split-card-left"]}>
          <div className={styles["signup-header"]}>
            <h1 className={styles.title}>Sign Up</h1>
            <p className={styles.subtitle}>
              Enter details to create an account
              <img
                src="/images/logos/signup.png"
                alt="Signup Icon"
                className={styles["welcome-icon"]}
              />
            </p>
          </div>

          <form className={styles["signup-form"]} onSubmit={handleSignup}>
            <div className={styles["form-row"]}>
              <div className={styles["form-group"]}>
                <label htmlFor="fullName">Full Name</label>
                <input
                  type="text"
                  id="fullName"
                  autoComplete="name"
                  required
                  placeholder="Full Name"
                  value={formData.fullName}
                  onChange={handleInputChange}
                />
              </div>
              <div className={styles["form-group"]}>
                <label htmlFor="mobile">Mobile</label>
                <input
                  type="tel"
                  id="mobile"
                  autoComplete="tel"
                  required
                  placeholder="Mobile Number"
                  value={formData.mobile}
                  onChange={handleInputChange}
                />
              </div>
            </div>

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
              />
            </div>

            <div className={styles["form-group"]}>
              <label htmlFor="address">Address</label>
              <input
                type="text"
                id="address"
                autoComplete="street-address"
                required
                placeholder="Address"
                value={formData.address}
                onChange={handleInputChange}
              />
            </div>

            <div className={styles["form-row"]}>
              <div className={styles["form-group"]}>
                <label htmlFor="postalCode">Postal Code</label>
                <input
                  type="text"
                  id="postalCode"
                  autoComplete="postal-code"
                  required
                  placeholder="Postal Code"
                  value={formData.postalCode}
                  onChange={handleInputChange}
                />
              </div>
              <div className={styles["form-group"]}>
                <CustomSelect
                  id="gender"
                  label="Gender"
                  value={formData.gender}
                  onChange={handleInputChange}
                  options={[
                    { value: "male", label: "Male" },
                    { value: "female", label: "Female" },
                    { value: "prefer_not_to_say", label: "Prefer not to say" },
                  ]}
                  placeholder="Gender"
                />
              </div>
            </div>

            <div className={styles["form-group"]}>
              <label htmlFor="password">Password</label>
              <input
                type="password"
                id="password"
                autoComplete="new-password"
                required
                placeholder="Password"
                value={formData.password}
                onChange={handleInputChange}
              />
            </div>

            <div className={styles["form-options"]}>
              <div className={styles["checkbox-group"]}>
                <CustomCheckbox
                  id="newsletter"
                  label="Subscribe to newsletter"
                  checked={formData.newsletter}
                  onChange={handleInputChange}
                />
              </div>

              <div className={styles["checkbox-group"]}>
                <CustomCheckbox
                  id="terms"
                  label="I have read, understood and agree to be bound by Stride's Privacy Policy and Terms of Use"
                  checked={formData.terms}
                  onChange={handleInputChange}
                />
              </div>
            </div>

            <button
              type="submit"
              className={styles["submit-btn"]}
              disabled={isSubmitting}
            >
              {isSubmitting ? "PROCESSING..." : "SIGN UP"}
            </button>

            <p className={styles["login-link"]}>
              Already have an account?{" "}
              <Link
                to={
                  safeRedirect
                    ? `/login?redirect=${encodeURIComponent(safeRedirect)}${formData.email ? `&email=${encodeURIComponent(formData.email)}` : ""}`
                    : "/login"
                }
              >
                Sign In
              </Link>
            </p>

            <div className={styles.divider}>
              <span>OR Continue with</span>
            </div>

            <div className={styles["social-login-row"]}>
              <button
                type="button"
                className={styles["social-btn-icon"]}
                onClick={handleGoogleSignup}
                disabled={isSubmitting}
                aria-label="Sign up with Google"
              >
                <i className="bi bi-google"></i>
              </button>
            </div>
          </form>
        </div>

        <div className={styles["split-card-right"]}></div>
      </div>
    </main>
  );
}
