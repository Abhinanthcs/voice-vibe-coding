import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { firebaseConfig } from "./firebaseConfig.js?v=1";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

const gateOverlay = document.getElementById("authGateOverlay");
const logoutButtons = document.querySelectorAll("[data-auth-logout]");
const userEmailBadges = document.querySelectorAll("[data-auth-user-email]");

onAuthStateChanged(auth, (user) => {
  if (!user) {
    window.location.replace("/login.html");
    return;
  }

  userEmailBadges.forEach((el) => {
    el.textContent = user.email || "";
    el.title = user.email ? `Signed in as ${user.email}` : "";
  });

  if (gateOverlay) {
    gateOverlay.remove();
  }
  document.documentElement.classList.remove("auth-pending");
});

logoutButtons.forEach((btn) => {
  btn.addEventListener("click", async () => {
    try {
      btn.disabled = true;
      await signOut(auth);
    } finally {
      window.location.replace("/login.html");
    }
  });
});
