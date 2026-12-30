import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

// // 1. Initialize Firebase — paste YOUR config manually below
// const firebaseConfig = {
//   apiKey: "YOUR_API_KEY",
//   authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
//   projectId: "YOUR_PROJECT_ID",
//   storageBucket: "YOUR_PROJECT_ID.appspot.com",
//   messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
//   appId: "YOUR_APP_ID"
// };

// // Import the functions you need from the SDKs you need
// import { initializeApp } from "firebase/app";
// // TODO: Add SDKs for Firebase products that you want to use
// // https://firebase.google.com/docs/web/setup#available-libraries

// // Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyCiaIlJhsV0DvpaRvKPDtvK2NyR4im8amY",
  authDomain: "voice-vibe-coding.firebaseapp.com",
  projectId: "voice-vibe-coding",
  storageBucket: "voice-vibe-coding.firebasestorage.app",
  messagingSenderId: "1094168336417",
  appId: "1:1094168336417:web:0fa28698e09c7de1e4ab60"
};



const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

// UI elements
const tabLogin = document.getElementById("tabLogin");
const tabSignup = document.getElementById("tabSignup");
const authTitle = document.getElementById("authTitle");
const authSubtitle = document.getElementById("authSubtitle");
const authForm = document.getElementById("authForm");
const emailInput = document.getElementById("emailInput");
const passwordInput = document.getElementById("passwordInput");
const confirmPasswordWrap = document.getElementById("confirmPasswordWrap");
const confirmPasswordInput = document.getElementById("confirmPasswordInput");
const togglePasswordBtn = document.getElementById("togglePasswordBtn");
const submitBtn = document.getElementById("submitBtn");
const submitLabel = document.getElementById("submitLabel");
const submitSpinner = document.getElementById("submitSpinner");
const statusBanner = document.getElementById("statusBanner");
const statusText = document.getElementById("statusText");
const switchHint = document.getElementById("switchHint");
const switchModeBtn = document.getElementById("switchModeBtn");
const configWarning = document.getElementById("configWarning");
const resendWrap = document.getElementById("resendWrap");
const resendBtn = document.getElementById("resendBtn");

const params = new URLSearchParams(window.location.search);
let mode = params.get("mode") === "signup" ? "signup" : "login";
let lastUnverifiedCreds = null;

function isConfigPlaceholder() {
  return (
    !firebaseConfig.apiKey ||
    firebaseConfig.apiKey === "YOUR_API_KEY" ||
    firebaseConfig.projectId === "YOUR_PROJECT_ID"
  );
}

if (isConfigPlaceholder() && configWarning) {
  configWarning.hidden = false;
}

function showStatus(message, type = "info") {
  if (!statusBanner || !statusText) return;
  statusBanner.hidden = false;
  statusText.textContent = message;
  statusBanner.classList.remove("status-info", "status-success", "status-error");
  statusBanner.classList.add(
    type === "success" ? "status-success" : type === "error" ? "status-error" : "status-info"
  );
}

function clearStatus() {
  if (!statusBanner) return;
  statusBanner.hidden = true;
  if (resendWrap) resendWrap.hidden = true;
}

function setLoading(loading) {
  if (submitBtn) submitBtn.disabled = loading;
  if (submitSpinner) submitSpinner.hidden = !loading;
  if (submitLabel) {
    submitLabel.textContent = loading
      ? mode === "signup"
        ? "Creating account…"
        : "Signing in…"
      : mode === "signup"
        ? "Create Account"
        : "Log In";
  }
}

function setMode(nextMode) {
  mode = nextMode === "signup" ? "signup" : "login";
  const isSignup = mode === "signup";

  tabLogin?.classList.toggle("active", !isSignup);
  tabSignup?.classList.toggle("active", isSignup);
  tabLogin?.setAttribute("aria-selected", String(!isSignup));
  tabSignup?.setAttribute("aria-selected", String(isSignup));

  if (authTitle) {
    authTitle.textContent = isSignup ? "Create your account" : "Welcome back";
  }
  if (authSubtitle) {
    authSubtitle.textContent = isSignup
      ? "Sign up with email and verify your address to enter Vocal Canvas."
      : "Log in with your verified email to continue building.";
  }
  if (confirmPasswordWrap) {
    confirmPasswordWrap.hidden = !isSignup;
  }
  if (confirmPasswordInput) {
    confirmPasswordInput.required = isSignup;
  }
  if (passwordInput) {
    passwordInput.setAttribute("autocomplete", isSignup ? "new-password" : "current-password");
  }
  if (submitLabel) {
    submitLabel.textContent = isSignup ? "Create Account" : "Log In";
  }
  if (switchHint) {
    switchHint.textContent = isSignup ? "Already have an account?" : "Don't have an account?";
  }
  if (switchModeBtn) {
    switchModeBtn.textContent = isSignup ? "Log In" : "Sign Up";
  }
  clearStatus();
}

function formatAuthError(error) {
  const code = error?.code || "";
  switch (code) {
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/email-already-in-use":
      return "An account with this email already exists. Try logging in.";
    case "auth/weak-password":
      return "Password should be at least 6 characters long.";
    case "auth/invalid-credential":
    case "auth/user-not-found":
    case "auth/wrong-password":
      return "Incorrect email or password.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment and try again.";
    case "auth/network-request-failed":
      return "Network error. Check your internet connection.";
    case "auth/operation-not-allowed":
      return "Email/Password sign-in is disabled. Enable it in Firebase Console → Authentication → Sign-in method.";
    case "auth/unauthorized-domain":
      return `This domain (${window.location.hostname}) is not authorized in Firebase Console → Authentication → Settings → Authorized domains.`;
    default:
      return error?.message || "Authentication failed. Please try again.";
  }
}

// 2. Sign Up & Send Verification Email
async function signUpUser(email, password) {
  const userCredential = await createUserWithEmailAndPassword(auth, email, password);
  const user = userCredential.user;

  // Sends the free verification email via Google's servers
  await sendEmailVerification(user);
  // Sign them out until they verify
  await signOut(auth);

  showStatus(
    "Account created! Please check your email (and spam folder) to verify your account before logging in.",
    "success"
  );
  authForm?.reset();
  setMode("login");
  // Keep success banner visible after switching tab
  showStatus(
    "Account created! Verify your email via the link we sent (check spam too), then log in.",
    "success"
  );
}

// 3. Log In (Only allow if email is verified)
async function loginUser(email, password) {
  const userCredential = await signInWithEmailAndPassword(auth, email, password);
  const user = userCredential.user;

  if (!user.emailVerified) {
    lastUnverifiedCreds = { email, password };
    await signOut(auth);
    showStatus("Please verify your email address before logging in.", "error");
    if (resendWrap) resendWrap.hidden = false;
    return;
  }

  lastUnverifiedCreds = null;
  showStatus("Welcome back! Login successful. Redirecting…", "success");
  setTimeout(() => {
    window.location.href = "/index.html#vocal-workspace";
  }, 700);
}

tabLogin?.addEventListener("click", () => setMode("login"));
tabSignup?.addEventListener("click", () => setMode("signup"));
switchModeBtn?.addEventListener("click", () => setMode(mode === "signup" ? "login" : "signup"));

togglePasswordBtn?.addEventListener("click", () => {
  if (!passwordInput) return;
  const isHidden = passwordInput.type === "password";
  passwordInput.type = isHidden ? "text" : "password";
  togglePasswordBtn.setAttribute("aria-label", isHidden ? "Hide password" : "Show password");
  togglePasswordBtn.textContent = isHidden ? "Hide" : "Show";
});

resendBtn?.addEventListener("click", async () => {
  if (!lastUnverifiedCreds) return;
  try {
    resendBtn.disabled = true;
    const cred = await signInWithEmailAndPassword(
      auth,
      lastUnverifiedCreds.email,
      lastUnverifiedCreds.password
    );
    await sendEmailVerification(cred.user);
    await signOut(auth);
    showStatus("Verification email resent! Check your inbox and spam folder.", "success");
    if (resendWrap) resendWrap.hidden = true;
  } catch (error) {
    showStatus(formatAuthError(error), "error");
  } finally {
    resendBtn.disabled = false;
  }
});

authForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearStatus();

  const email = (emailInput?.value || "").trim();
  const password = passwordInput?.value || "";

  if (!email || !password) {
    showStatus("Please enter both your email and password.", "error");
    return;
  }

  if (mode === "signup") {
    const confirmPassword = confirmPasswordInput?.value || "";
    if (password.length < 6) {
      showStatus("Password must be at least 6 characters.", "error");
      return;
    }
    if (password !== confirmPassword) {
      showStatus("Passwords do not match.", "error");
      return;
    }
  }

  if (isConfigPlaceholder()) {
    showStatus(
      "Paste your Firebase config in public/canvas/js/auth.js before signing up or logging in.",
      "error"
    );
    return;
  }

  setLoading(true);
  try {
    if (mode === "signup") {
      await signUpUser(email, password);
    } else {
      await loginUser(email, password);
    }
  } catch (error) {
    showStatus(formatAuthError(error), "error");
  } finally {
    setLoading(false);
  }
});

// Initialize mode from URL (?mode=signup)
setMode(mode);
