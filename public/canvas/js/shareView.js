import { decodeHtmlEntities, fetchSnapshot } from "./shareService.js?v=3";

const snapshotTitleEl = document.getElementById("snapshotTitle");
const snapshotMetaEl = document.getElementById("snapshotMeta");
const pageSwitcher = document.getElementById("pageSwitcher");
const mobilePageSwitcher = document.getElementById("mobilePageSwitcher");
const copyLinkBtn = document.getElementById("copyLinkBtn");
const copyLinkLabel = document.getElementById("copyLinkLabel");
const vpDesktopBtn = document.getElementById("vpDesktopBtn");
const vpMobileBtn = document.getElementById("vpMobileBtn");
const loadingState = document.getElementById("loadingState");
const errorState = document.getElementById("errorState");
const errorTitle = document.getElementById("errorTitle");
const errorMessage = document.getElementById("errorMessage");
const frameWrap = document.getElementById("frameWrap");
const shareFrame = document.getElementById("shareFrame");

let currentSnapshot = null;
let currentPage = "index.html";

function extractShareId() {
  const pathMatch = window.location.pathname.match(/^\/s\/([A-Za-z0-9_-]{4,64})\/?$/);
  if (pathMatch) return pathMatch[1];
  const params = new URLSearchParams(window.location.search);
  return (params.get("id") || "").trim();
}

function showError(title, message) {
  if (loadingState) loadingState.hidden = true;
  if (frameWrap) frameWrap.hidden = true;
  if (errorState) errorState.hidden = false;
  if (errorTitle) errorTitle.textContent = title;
  if (errorMessage) errorMessage.textContent = message;
  if (snapshotTitleEl) snapshotTitleEl.textContent = title;
  if (snapshotMetaEl) snapshotMetaEl.textContent = "Vocal Canvas Snapshot";
}

function formatDate(date) {
  if (!date) return "";
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric"
    }).format(date);
  } catch {
    return "";
  }
}

function injectNavInterceptor(html, availablePages) {
  const pageSetJson = JSON.stringify(availablePages);
  const script = `<script>
(function () {
  var PAGES = new Set(${pageSetJson});
  document.addEventListener("click", function (ev) {
    var link = ev.target && ev.target.closest ? ev.target.closest("a[href]") : null;
    if (!link) return;
    var href = (link.getAttribute("href") || "").trim();
    if (!href || href.startsWith("#") || /^(https?:|mailto:|tel:|javascript:)/i.test(href)) return;
    var cleaned = href.split("?")[0].split("#")[0].replace(/^\\.\\//, "").replace(/^\\/+/, "").toLowerCase();
    var target = cleaned.endsWith(".htm") ? cleaned.slice(0, -4) + ".html" : cleaned;
    if (PAGES.has(target)) {
      ev.preventDefault();
      window.parent.postMessage({ type: "vc-share-nav", page: target }, "*");
    }
  }, true);
})();
</script>`;

  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, `${script}\n</body>`);
  }
  return `${html}\n${script}`;
}

function renderPage(pageName) {
  if (!currentSnapshot || !shareFrame) return;
  const target = currentSnapshot.pages[pageName]
    ? pageName
    : currentSnapshot.pageNames[0];
  if (!target) return;

  currentPage = target;
  const rawHtml = currentSnapshot.pages[target] || "";
  shareFrame.srcdoc = injectNavInterceptor(rawHtml, currentSnapshot.pageNames);

  document.querySelectorAll("[data-page-tab]").forEach((btn) => {
    const active = btn.getAttribute("data-page-tab") === target;
    btn.setAttribute("aria-current", active ? "page" : "false");
    btn.classList.toggle("bg-[#D9FF00]", active);
    btn.classList.toggle("text-[#07070B]", active);
    btn.classList.toggle("text-[#F6F3EA]/70", !active);
    btn.classList.toggle("hover:text-[#F6F3EA]", !active);
  });
}

function buildPageTabs(container, pageNames) {
  if (!container) return;
  container.innerHTML = "";
  if (pageNames.length <= 1) {
    container.hidden = true;
    return;
  }
  container.hidden = false;
  for (const name of pageNames) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.setAttribute("data-page-tab", name);
    btn.textContent = name;
    btn.className =
      "shrink-0 rounded-lg px-2.5 py-1 font-mono text-[11px] font-medium transition-colors whitespace-nowrap";
    btn.addEventListener("click", () => renderPage(name));
    container.appendChild(btn);
  }
}

function setViewport(mode) {
  const isMobile = mode === "mobile";
  if (frameWrap) {
    frameWrap.classList.toggle("viewport-mobile", isMobile);
    frameWrap.classList.toggle("viewport-desktop", !isMobile);
  }
  [
    [vpDesktopBtn, !isMobile],
    [vpMobileBtn, isMobile]
  ].forEach(([btn, active]) => {
    if (!btn) return;
    btn.setAttribute("aria-pressed", String(active));
    btn.classList.toggle("bg-[#D9FF00]/15", active);
    btn.classList.toggle("text-[#D9FF00]", active);
    btn.classList.toggle("text-[#F6F3EA]/55", !active);
  });
}

vpDesktopBtn?.addEventListener("click", () => setViewport("desktop"));
vpMobileBtn?.addEventListener("click", () => setViewport("mobile"));

copyLinkBtn?.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(window.location.href);
    if (copyLinkLabel) {
      const prev = copyLinkLabel.textContent;
      copyLinkLabel.textContent = "Copied!";
      window.setTimeout(() => {
        copyLinkLabel.textContent = prev || "Copy Link";
      }, 1800);
    }
  } catch {
    window.prompt("Copy share link:", window.location.href);
  }
});

window.addEventListener("message", (event) => {
  if (!currentSnapshot) return;
  if (event.source !== shareFrame?.contentWindow) return;
  const data = event.data;
  if (data && data.type === "vc-share-nav" && typeof data.page === "string") {
    if (currentSnapshot.pages[data.page]) {
      renderPage(data.page);
    }
  }
});

async function init() {
  const shareId = extractShareId();
  if (!shareId) {
    showError("Missing share ID", "This URL doesn't include a snapshot ID. Open Vocal Canvas to publish a link.");
    return;
  }

  try {
    const snapshot = await fetchSnapshot(shareId);
    if (!snapshot || !snapshot.pageNames.length) {
      showError(
        "Snapshot not found",
        "This read-only share link may have been deleted by its owner or the URL is incorrect."
      );
      return;
    }

    const displayTitle = decodeHtmlEntities(snapshot.title);
    currentSnapshot = { ...snapshot, title: displayTitle };
    document.title = `${displayTitle} — Vocal Canvas Snapshot`;
    if (snapshotTitleEl) snapshotTitleEl.textContent = displayTitle;

    const metaParts = [];
    metaParts.push(`${snapshot.pageNames.length} ${snapshot.pageNames.length === 1 ? "page" : "pages"}`);
    const dateStr = formatDate(snapshot.createdAt);
    if (dateStr) metaParts.push(`Published ${dateStr}`);
    if (snapshotMetaEl) snapshotMetaEl.textContent = metaParts.join(" • ");

    buildPageTabs(pageSwitcher, snapshot.pageNames);
    buildPageTabs(mobilePageSwitcher, snapshot.pageNames);

    if (loadingState) loadingState.hidden = true;
    if (errorState) errorState.hidden = true;
    if (frameWrap) frameWrap.hidden = false;
    if (copyLinkBtn) copyLinkBtn.disabled = false;

    renderPage(snapshot.activePage || snapshot.pageNames[0]);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    showError("Unable to load snapshot", msg);
  }
}

init();
