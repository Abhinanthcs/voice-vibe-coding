import { createSpeechController } from "./buttons/speech.js?v=7";
import { buildProjectFiles, exportProjectZip } from "./preview/exporter.js?v=10";
import {
  applyPatchToHtmlString,
  formatElementLabel,
  injectInspectorIntoHtml
} from "./preview/elementEditor.js?v=9";

const statusEl = document.getElementById("status");
const logEl = document.getElementById("log");
const manualInput = document.getElementById("manualInput");
const sendBtn = document.getElementById("sendBtn");
const cancelBtn = document.getElementById("cancelBtn");
const startBtn = document.getElementById("startBtn");
const stopBtn = document.getElementById("stopBtn");
const undoBtn = document.getElementById("undoBtn");
const redoBtn = document.getElementById("redoBtn");
const clearBtn = document.getElementById("clearBtn");
const clearTooltip = document.getElementById("clearTooltip");
const exportBtn = document.getElementById("exportBtn");
const langSelect = document.getElementById("langSelect");
const apiKeyInput = document.getElementById("apiKeyInput");
const keyStatusEl = document.getElementById("keyStatus");
const modelBadgeEl = document.getElementById("modelBadge");
const outputWorkspace = document.getElementById("outputWorkspace");
const previewPane = document.getElementById("previewPane");
const previewFrame = document.getElementById("previewFrame");
const previewLoading = document.getElementById("previewLoading");
const emptyState = document.getElementById("emptyState");
const outputCode = document.getElementById("outputCode");
const copyCodeBtn = document.getElementById("copyCodeBtn");
const tabButtons = document.querySelectorAll(".tab-btn");
const viewportButtons = document.querySelectorAll(".viewport-btn");

// Redesign UI elements
const heroSection = document.getElementById("heroSection");
const startBuildingBtn = document.getElementById("startBuildingBtn");
const tryVoicePromptBtn = document.getElementById("tryVoicePromptBtn");
const workspace = document.getElementById("vocal-workspace") || document.getElementById("workspace");
const workspaceHeader = document.getElementById("workspaceHeader");
const commandDockWrapper = document.getElementById("commandDockWrapper");
const codePane = document.getElementById("codePane");
const toggleCodeBtn = document.getElementById("toggleCodeBtn");
const closeCodeBtn = document.getElementById("closeCodeBtn");
const fileTreeEl = document.getElementById("fileTree");
const activeFileLabel = document.getElementById("activeFileLabel");
const promptChips = document.querySelectorAll(".prompt-chip");

// Click-to-edit element selector controls
const selectElementBtn = document.getElementById("selectElementBtn");
const selectElementTooltip = document.getElementById("selectElementTooltip");
const selectedElementBar = document.getElementById("selectedElementBar");
const selectedElementLabel = document.getElementById("selectedElementLabel");
const selectedElementPreview = document.getElementById("selectedElementPreview");
const clearSelectionBtn = document.getElementById("clearSelectionBtn");
const fullscreenBtn = document.getElementById("fullscreenBtn");
const fullscreenEnterIcon = document.getElementById("fullscreenEnterIcon");
const fullscreenExitIcon = document.getElementById("fullscreenExitIcon");
const fullscreenTooltip = document.getElementById("fullscreenTooltip");
const exitFullscreenBtn = document.getElementById("exitFullscreenBtn");
const pageSwitcherBar = document.getElementById("pageSwitcherBar");
const attachImageBtn = document.getElementById("attachImageBtn");
const imageFileInput = document.getElementById("imageFileInput");
const attachedImageBar = document.getElementById("attachedImageBar");
const attachedImageThumb = document.getElementById("attachedImageThumb");
const attachedImageName = document.getElementById("attachedImageName");
const removeImageBtn = document.getElementById("removeImageBtn");
const dropZoneOverlay = document.getElementById("dropZoneOverlay");
const DEFAULT_INPUT_PLACEHOLDER =
  manualInput?.getAttribute("placeholder") || "Speak or describe a UI… (Enter to build)";

let activeFilePath = "index.html";
let currentProjectFiles = {};

const API_KEY_STORAGE = "gemini_api_key";
const SESSION_STORAGE = "voice_site_builder_session_v1";
const VOICE_BATCH_DELAY_MS = 950;
const MAX_HISTORY_ITEMS = 25;
const TOAST_AUTO_HIDE_MS = 3200;
const CLEAR_CONFIRM_MS = 3000;
const MAX_RAW_IMAGE_BYTES = 12 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 1600;
const TARGET_IMAGE_BASE64_BYTES = 2_400_000;
const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

let isListening = false;
let isGenerating = false;
let hasServerKey = false;
let activeAbortController = null;
let requestQueue = Promise.resolve();
let toastHideTimer = null;
let clearConfirmTimer = null;
let clearArmed = false;

let voiceBuffer = [];
let voiceBatchTimer = null;

let isInspectMode = false;
let selectedElement = null;
let isPreviewFullscreenFallback = false;
let pendingImage = null;
let dragDepth = 0;

let currentState = loadSavedSession();
const history = [];
const redoStack = [];

/* =========================================================
   1. HERO CTA ACTIONS (NO IMAGE PRELOADER OR CANVAS SCRUBBER)
   ========================================================= */
function initHeroActions() {
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const scrollBehavior = prefersReducedMotion ? "auto" : "smooth";

  startBuildingBtn?.addEventListener("click", () => {
    workspace?.scrollIntoView({ behavior: scrollBehavior, block: "start" });
    setTimeout(() => manualInput?.focus({ preventScroll: true }), prefersReducedMotion ? 50 : 600);
  });

  tryVoicePromptBtn?.addEventListener("click", () => {
    workspace?.scrollIntoView({ behavior: scrollBehavior, block: "start" });
    setTimeout(() => {
      manualInput?.focus({ preventScroll: true });
      if (speech && !isListening) {
        speech.start();
      }
    }, prefersReducedMotion ? 50 : 650);
  });
}

/* =========================================================
   2. WORKSPACE CHROME VISIBILITY & CODE DRAWER
   ========================================================= */
function initWorkspaceChrome() {
  // Header, code drawer, and bottom mic dock are positioned absolutely inside
  // #vocal-workspace, so they are always visible inside the workspace without
  // depending on scroll/opacity toggles.
}

function setCodeDrawerOpen(open) {
  if (!codePane || !toggleCodeBtn) return;
  codePane.classList.toggle("open", open);
  codePane.setAttribute("aria-hidden", String(!open));
  toggleCodeBtn.classList.toggle("active", open);
  toggleCodeBtn.setAttribute("aria-expanded", String(open));
}

toggleCodeBtn?.addEventListener("click", () => {
  const isOpen = codePane?.classList.contains("open");
  setCodeDrawerOpen(!isOpen);
});

closeCodeBtn?.addEventListener("click", () => {
  setCodeDrawerOpen(false);
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (isPreviewFullscreenFallback) {
    exitPreviewFullscreen();
    return;
  }
  if (codePane?.classList.contains("open")) {
    setCodeDrawerOpen(false);
    return;
  }
  if (selectedElement || isInspectMode) {
    clearElementSelection({ exitInspect: true });
    setStatus(isListening ? "Listening…" : "Exited element edit", isListening ? "listening" : "default");
    return;
  }
  if (pendingImage) {
    clearPendingImage();
    setStatus(isListening ? "Listening…" : "Removed attached image", isListening ? "listening" : "default");
  }
});

/* =========================================================
   2B. SCREENSHOT / SKETCH-TO-SITE IMAGE ATTACHMENTS
   ========================================================= */
function updateAttachedImageUi() {
  if (!attachedImageBar) return;
  if (pendingImage) {
    attachedImageBar.hidden = false;
    if (attachedImageThumb) {
      attachedImageThumb.src = pendingImage.dataUrl;
    }
    if (attachedImageName) {
      const dims =
        pendingImage.width && pendingImage.height
          ? ` (${pendingImage.width}×${pendingImage.height})`
          : "";
      attachedImageName.textContent = `${pendingImage.name}${dims}`;
    }
    attachImageBtn?.classList.add("active");
    if (manualInput && !selectedElement) {
      manualInput.setAttribute(
        "placeholder",
        "Optional: describe tweaks for this image… (Enter to build)"
      );
    }
    return;
  }

  attachedImageBar.hidden = true;
  if (attachedImageThumb) {
    attachedImageThumb.src = "";
  }
  attachImageBtn?.classList.remove("active");
  if (manualInput && !selectedElement) {
    manualInput.setAttribute("placeholder", DEFAULT_INPUT_PLACEHOLDER);
  }
}

function clearPendingImage() {
  pendingImage = null;
  if (imageFileInput) {
    imageFileInput.value = "";
  }
  updateAttachedImageUi();
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode image."));
    img.src = src;
  });
}

function splitDataUrl(dataUrl, fallbackMime) {
  const match = String(dataUrl || "").match(/^data:([^;,]+);base64,([\s\S]+)$/i);
  if (!match) {
    throw new Error("Invalid image encoding.");
  }
  return {
    mimeType: (match[1] || fallbackMime || "image/png").toLowerCase(),
    data: match[2]
  };
}

async function prepareImageAttachment(file) {
  const rawMime = String(file.type || "").toLowerCase();
  const normalizedMime = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
  if (!ALLOWED_IMAGE_TYPES.has(normalizedMime)) {
    throw new Error("Use a PNG, JPG, WebP, or GIF image.");
  }
  if (file.size > MAX_RAW_IMAGE_BYTES) {
    throw new Error("Image is too large (max 12 MB).");
  }

  const originalDataUrl = await readFileAsDataUrl(file);
  let img = null;
  try {
    img = await loadImageElement(originalDataUrl);
  } catch {
    img = null;
  }

  const origW = img?.naturalWidth || 0;
  const origH = img?.naturalHeight || 0;
  let finalDataUrl = originalDataUrl;
  let outW = origW;
  let outH = origH;

  const needsResize =
    img &&
    normalizedMime !== "image/gif" &&
    (origW > MAX_IMAGE_DIMENSION ||
      origH > MAX_IMAGE_DIMENSION ||
      originalDataUrl.length > TARGET_IMAGE_BASE64_BYTES);

  if (needsResize) {
    const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(origW, origH));
    outW = Math.max(1, Math.round(origW * scale));
    outH = Math.max(1, Math.round(origH * scale));
    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.drawImage(img, 0, 0, outW, outH);
      const targetMime = normalizedMime === "image/png" ? "image/webp" : "image/jpeg";
      const candidate = canvas.toDataURL(targetMime, 0.86);
      if (candidate.startsWith("data:image/")) {
        finalDataUrl = candidate;
      }
    }
  }

  const { mimeType, data } = splitDataUrl(finalDataUrl, normalizedMime);
  if (data.length > 6_000_000) {
    throw new Error("Image is still too large after compression.");
  }

  return {
    dataUrl: finalDataUrl,
    data,
    mimeType,
    name: file.name || `pasted-image.${mimeType.split("/")[1] || "png"}`,
    width: outW,
    height: outH
  };
}

async function handleImageFile(file) {
  if (!file) return;
  try {
    setStatus("Loading image…", "default", { persist: true });
    pendingImage = await prepareImageAttachment(file);
    updateAttachedImageUi();
    setStatus("Image ready — press Send or add instructions", "default");
    logMessage(`Attached image: ${pendingImage.name}`);
    workspace?.scrollIntoView({ behavior: "smooth", block: "start" });
    manualInput?.focus();
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Could not attach image.";
    setStatus(msg, "error");
    logMessage(msg, true);
  }
}

function hasDraggedFiles(event) {
  const types = Array.from(event.dataTransfer?.types || []);
  return types.includes("Files");
}

function setDropOverlayVisible(visible) {
  if (!dropZoneOverlay) return;
  dropZoneOverlay.hidden = !visible;
}

/* =========================================================
   2A. FULL-SCREEN PREVIEW
   ========================================================= */
function isPreviewFullscreen() {
  return document.fullscreenElement === previewPane || isPreviewFullscreenFallback;
}

function updateFullscreenUi() {
  const hasHtml = Boolean(currentState.html && currentState.html.trim());
  const active = isPreviewFullscreen();
  if (fullscreenBtn) {
    fullscreenBtn.disabled = !hasHtml;
    fullscreenBtn.classList.toggle("active", active);
    fullscreenBtn.setAttribute("aria-pressed", String(active));
    fullscreenBtn.setAttribute("aria-label", active ? "Exit full screen preview" : "Full screen preview");
  }
  if (fullscreenEnterIcon) fullscreenEnterIcon.classList.toggle("hidden", active);
  if (fullscreenExitIcon) fullscreenExitIcon.classList.toggle("hidden", !active);
  if (fullscreenTooltip) fullscreenTooltip.textContent = active ? "Exit full screen" : "Full screen";
  if (exitFullscreenBtn) exitFullscreenBtn.hidden = !active;
}

async function enterPreviewFullscreen() {
  if (!previewPane || !currentState.html || !currentState.html.trim()) return;
  if (codePane?.classList.contains("open")) setCodeDrawerOpen(false);
  try {
    if (previewPane.requestFullscreen) {
      await previewPane.requestFullscreen();
    } else {
      isPreviewFullscreenFallback = true;
      previewPane.classList.add("fullscreen-fallback");
    }
  } catch {
    isPreviewFullscreenFallback = true;
    previewPane.classList.add("fullscreen-fallback");
  }
  updateFullscreenUi();
}

async function exitPreviewFullscreen() {
  if (document.fullscreenElement === previewPane && document.exitFullscreen) {
    try {
      await document.exitFullscreen();
    } catch {
      // Ignore if already exited
    }
  }
  if (isPreviewFullscreenFallback) {
    isPreviewFullscreenFallback = false;
    previewPane?.classList.remove("fullscreen-fallback");
  }
  updateFullscreenUi();
}

fullscreenBtn?.addEventListener("click", () => {
  if (isPreviewFullscreen()) {
    exitPreviewFullscreen();
  } else {
    enterPreviewFullscreen();
  }
});

exitFullscreenBtn?.addEventListener("click", () => {
  exitPreviewFullscreen();
});

document.addEventListener("fullscreenchange", () => {
  updateFullscreenUi();
});

/* =========================================================
   2B. CLICK-TO-EDIT ELEMENT INSPECTOR
   ========================================================= */
function postToPreview(message) {
  if (!previewFrame || previewFrame.hidden || !previewFrame.contentWindow) return;
  previewFrame.contentWindow.postMessage(message, "*");
}

function updateElementEditorUi() {
  const hasHtml = Boolean(currentState.html && currentState.html.trim());
  if (selectElementBtn) {
    selectElementBtn.disabled = !hasHtml;
    selectElementBtn.classList.toggle("active", isInspectMode && hasHtml);
    selectElementBtn.setAttribute("aria-pressed", String(isInspectMode && hasHtml));
  }
  if (selectElementTooltip) {
    selectElementTooltip.textContent = isInspectMode ? "Exit select mode" : "Select element";
  }

  const showChip = Boolean(selectedElement && hasHtml);
  if (selectedElementBar) {
    selectedElementBar.hidden = !showChip;
  }
  if (showChip && selectedElement) {
    const label = formatElementLabel(selectedElement);
    if (selectedElementLabel) selectedElementLabel.textContent = label;
    if (selectedElementPreview) {
      selectedElementPreview.textContent = selectedElement.textPreview
        ? `"${selectedElement.textPreview}"`
        : "";
    }
    if (manualInput) {
      manualInput.placeholder = `Speak edit for ${label}… (e.g. "change font and color")`;
    }
  } else if (manualInput) {
    manualInput.placeholder = isInspectMode && hasHtml
      ? "Click any element in the preview to edit…"
      : DEFAULT_INPUT_PLACEHOLDER;
  }
}

function setInspectMode(enabled, { announce = true } = {}) {
  const hasHtml = Boolean(currentState.html && currentState.html.trim());
  isInspectMode = Boolean(enabled) && hasHtml;
  postToPreview({ type: "vc:set-inspect", enabled: isInspectMode });
  updateElementEditorUi();
  if (announce && hasHtml) {
    setStatus(
      isInspectMode
        ? "Select mode — click an element in preview"
        : isListening
          ? "Listening…"
          : "Select mode off",
      isListening ? "listening" : "default"
    );
  }
}

function clearElementSelection({ exitInspect = false } = {}) {
  selectedElement = null;
  postToPreview({ type: "vc:clear-selection" });
  if (exitInspect) {
    isInspectMode = false;
    postToPreview({ type: "vc:set-inspect", enabled: false });
  }
  updateElementEditorUi();
}

selectElementBtn?.addEventListener("click", () => {
  if (isInspectMode) {
    clearElementSelection({ exitInspect: true });
    setStatus(isListening ? "Listening…" : "Select mode off", isListening ? "listening" : "default");
  } else {
    setInspectMode(true);
  }
});

clearSelectionBtn?.addEventListener("click", () => {
  clearElementSelection({ exitInspect: true });
  setStatus(isListening ? "Listening…" : "Exited element edit", isListening ? "listening" : "default");
});

previewFrame?.addEventListener("load", () => {
  if (isInspectMode && currentState.html && currentState.html.trim()) {
    postToPreview({ type: "vc:set-inspect", enabled: true });
  }
});

window.addEventListener("message", (event) => {
  if (!previewFrame?.contentWindow || event.source !== previewFrame.contentWindow) return;
  const data = event.data;
  if (!data || typeof data !== "object") return;

  if (data.type === "vc:element-selected" && data.payload) {
    selectedElement = data.payload;
    updateElementEditorUi();
    const label = formatElementLabel(selectedElement);
    setStatus(
      isListening ? `Listening — editing ${label}` : `Selected ${label} — speak or type an edit`,
      isListening ? "listening" : "default"
    );
    logMessage(`Selected ${label} (${selectedElement.selector || selectedElement.tag}) for targeted edit.`);
  } else if (data.type === "vc:inspect-exit") {
    clearElementSelection({ exitInspect: true });
    setStatus(isListening ? "Listening…" : "Exited element edit", isListening ? "listening" : "default");
  } else if (data.type === "vc:navigate-page") {
    const requested = String(data.href || "index.html").trim().toLowerCase();
    const matchedKey = findPageKey(currentState.pages, requested);
    if (matchedKey) {
      switchActivePage(matchedKey);
    } else {
      setStatus(`Page "${requested}" not generated yet — ask me to add it`);
      logMessage(`Navigation link clicked for missing page: ${requested}`);
    }
  }
});

/* =========================================================
   3. EXISTING APP LOGIC (ALL IDS & HOOKS PRESERVED)
   ========================================================= */
function normalizePagesMap(rawPages, fallbackHtml = "") {
  const map = {};
  if (rawPages && typeof rawPages === "object") {
    Object.entries(rawPages).forEach(([key, value]) => {
      if (typeof key === "string" && key.trim() && typeof value === "string" && value.trim()) {
        map[key.trim().toLowerCase()] = value;
      }
    });
  }
  if (Object.keys(map).length === 0 && typeof fallbackHtml === "string" && fallbackHtml.trim()) {
    map["index.html"] = fallbackHtml;
  }
  return map;
}

function findPageKey(pages, target) {
  if (!pages || typeof pages !== "object") return null;
  const clean = String(target || "").trim().toLowerCase().replace(/^\.\//, "").replace(/^\/+/, "");
  if (!clean) return pages["index.html"] ? "index.html" : Object.keys(pages)[0] || null;
  if (pages[clean]) return clean;
  if (!clean.endsWith(".html") && pages[`${clean}.html`]) return `${clean}.html`;
  return null;
}

function formatPageLabel(filename) {
  const stem = String(filename || "index.html").replace(/\.html?$/i, "");
  if (!stem || stem === "index") return "Home";
  return stem
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function switchActivePage(pageName) {
  const pages = normalizePagesMap(currentState.pages, currentState.html);
  const key = findPageKey(pages, pageName);
  if (!key) return false;
  currentState = {
    ...currentState,
    pages,
    activePage: key,
    html: pages[key]
  };
  activeFilePath = key;
  clearElementSelection({ exitInspect: false });
  renderOutput();
  setStatus(isListening ? `Listening… (${formatPageLabel(key)})` : `Viewing ${key}`);
  return true;
}

function renderPageSwitcher() {
  if (!pageSwitcherBar) return;
  const pages = normalizePagesMap(currentState.pages, currentState.html);
  const pageKeys = Object.keys(pages);
  if (pageKeys.length <= 1) {
    pageSwitcherBar.hidden = true;
    pageSwitcherBar.innerHTML = "";
    return;
  }

  pageSwitcherBar.hidden = false;
  pageSwitcherBar.innerHTML = "";
  pageKeys.forEach((key) => {
    const isActive = key === currentState.activePage;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = formatPageLabel(key);
    btn.title = key;
    btn.setAttribute("aria-current", isActive ? "page" : "false");
    btn.className = isActive
      ? "shrink-0 whitespace-nowrap rounded-full bg-[#D9FF00] px-3 py-1 font-mono text-[11px] font-bold text-[#07070B] transition-all"
      : "shrink-0 whitespace-nowrap rounded-full px-3 py-1 font-mono text-[11px] font-medium text-[#F6F3EA]/75 transition-all hover:bg-[#F6F3EA]/10 hover:text-[#F6F3EA]";
    btn.addEventListener("click", () => switchActivePage(key));
    pageSwitcherBar.appendChild(btn);
  });
}

function loadSavedSession() {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE);
    if (!raw) return { html: "", pages: {}, activePage: "index.html", output: "", interactionId: null };
    const parsed = JSON.parse(raw);
    const fallbackHtml = typeof parsed.html === "string" ? parsed.html : "";
    const pages = normalizePagesMap(parsed.pages, fallbackHtml);
    const pageKeys = Object.keys(pages);
    const activePage = findPageKey(pages, parsed.activePage) || pageKeys[0] || "index.html";
    return {
      html: pages[activePage] || fallbackHtml,
      pages,
      activePage,
      output: typeof parsed.output === "string" ? parsed.output : "",
      interactionId: typeof parsed.interactionId === "string" ? parsed.interactionId : null
    };
  } catch {
    return { html: "", pages: {}, activePage: "index.html", output: "", interactionId: null };
  }
}

function persistSession() {
  try {
    localStorage.setItem(SESSION_STORAGE, JSON.stringify(currentState));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function pushHistory(snapshot) {
  history.push({
    ...snapshot,
    pages: { ...(snapshot.pages || {}) }
  });
  if (history.length > MAX_HISTORY_ITEMS) {
    history.shift();
  }
}

function logMessage(msg, isError = false) {
  if (!logEl) return;
  const li = document.createElement("li");
  li.textContent = msg;
  if (isError) li.classList.add("log-error");
  logEl.prepend(li);
  while (logEl.children.length > 40) {
    logEl.removeChild(logEl.lastElementChild);
  }
}

function setStatus(text, mode = "default", { persist = false } = {}) {
  if (!statusEl) return;
  if (toastHideTimer !== null) {
    clearTimeout(toastHideTimer);
    toastHideTimer = null;
  }

  const listeningState = mode === "listening" || (mode === "default" && isListening);
  statusEl.textContent = text;
  statusEl.classList.toggle("listening", listeningState);
  statusEl.classList.toggle("error", mode === "error");
  statusEl.classList.remove("toast-hidden");

  // Auto-fade transient default notifications while keeping active states visible
  if (!persist && !listeningState && !isGenerating && mode === "default") {
    toastHideTimer = setTimeout(() => {
      if (!isListening && !isGenerating && !statusEl.classList.contains("error")) {
        statusEl.classList.add("toast-hidden");
      }
      toastHideTimer = null;
    }, TOAST_AUTO_HIDE_MS);
  }
}

function getClientApiKey() {
  return apiKeyInput?.value.trim() || "";
}

function updateKeyStatus() {
  if (!keyStatusEl) return;
  const hasClientKey = Boolean(getClientApiKey());
  if (hasServerKey) {
    keyStatusEl.textContent = hasClientKey ? "Custom key override" : "Server key active";
  } else {
    keyStatusEl.textContent = hasClientKey ? "Key entered" : "Key required";
  }
}

function extractExplanationNotes(output, html) {
  if (!output) return "";
  if (!html) return output.trim();
  const stripped = output.replace(/```[\s\S]*?```/g, "").trim();
  return stripped;
}

function setGeneratingState(generating) {
  isGenerating = generating;
  sendBtn.disabled = generating;
  cancelBtn.hidden = !generating;
  previewLoading.hidden = !generating;
}

function updateMicButtons(listening) {
  startBtn.disabled = listening || !speech;
  stopBtn.disabled = !listening || !speech;
  startBtn.hidden = listening;
  stopBtn.hidden = !listening;
}

function renderFileTree() {
  if (!fileTreeEl) return;
  const paths = Object.keys(currentProjectFiles);
  fileTreeEl.innerHTML = "";
  paths.forEach((path) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.setAttribute("role", "tab");
    const isActive = path === activeFilePath;
    btn.setAttribute("aria-selected", String(isActive));
    btn.textContent = path.replace(/^public\//, "");
    btn.title = path;
    btn.className = isActive
      ? "text-left whitespace-nowrap sm:whitespace-normal shrink-0 rounded-lg px-2.5 py-1.5 font-mono text-[11px] bg-[#D9FF00]/15 border border-[#D9FF00]/50 text-[#D9FF00]"
      : "text-left whitespace-nowrap sm:whitespace-normal shrink-0 rounded-lg px-2.5 py-1.5 font-mono text-[11px] border border-transparent text-[#F6F3EA]/65 hover:text-[#F6F3EA] hover:bg-[#F6F3EA]/5";
    btn.addEventListener("click", () => {
      activeFilePath = path;
      renderFileTree();
      if (activeFileLabel) activeFileLabel.textContent = activeFilePath;
      outputCode.textContent = currentProjectFiles[activeFilePath] || "";
    });
    fileTreeEl.appendChild(btn);
  });
}

function renderOutput({ preserveIframe = false } = {}) {
  const pages = normalizePagesMap(currentState.pages, currentState.html);
  const pageKeys = Object.keys(pages);
  const activeKey = findPageKey(pages, currentState.activePage) || pageKeys[0] || "index.html";
  const activeHtml = pages[activeKey] || "";
  currentState.pages = pages;
  currentState.activePage = activeKey;
  currentState.html = activeHtml;

  const hasHtml = Boolean(activeHtml && activeHtml.trim());
  currentProjectFiles = buildProjectFiles(pageKeys.length > 1 ? pages : hasHtml ? activeHtml : "");

  if (hasHtml) {
    if (!preserveIframe) {
      previewFrame.srcdoc = injectInspectorIntoHtml(activeHtml);
    }
    previewFrame.hidden = false;
    emptyState.hidden = true;
  } else {
    previewFrame.removeAttribute("srcdoc");
    previewFrame.hidden = true;
    emptyState.hidden = false;
    if (selectedElement || isInspectMode) {
      clearElementSelection({ exitInspect: true });
    }
    if (isPreviewFullscreen()) {
      exitPreviewFullscreen();
    }
  }

  renderPageSwitcher();

  if (!currentProjectFiles[activeFilePath]) {
    activeFilePath = hasHtml ? activeKey : "index.html";
  }
  renderFileTree();
  if (activeFileLabel) activeFileLabel.textContent = activeFilePath;
  outputCode.textContent = hasHtml
    ? currentProjectFiles[activeFilePath] || ""
    : "<!-- Generated HTML will appear here... -->";

  undoBtn.disabled = history.length === 0;
  redoBtn.disabled = redoStack.length === 0;
  exportBtn.disabled = !hasHtml;
  if (copyCodeBtn) copyCodeBtn.disabled = !hasHtml;
  updateElementEditorUi();
  updateFullscreenUi();
  persistSession();
}

function performUndo() {
  if (history.length === 0) return false;
  redoStack.push({ ...currentState, pages: { ...(currentState.pages || {}) } });
  currentState = history.pop();
  renderOutput();
  logMessage("Reverted to previous version.");
  setStatus(isListening ? "Listening…" : "Reverted", isListening ? "listening" : "default");
  return true;
}

function performRedo() {
  if (redoStack.length === 0) return false;
  pushHistory(currentState);
  currentState = redoStack.pop();
  renderOutput();
  logMessage("Restored next version.");
  setStatus(isListening ? "Listening…" : "Restored", isListening ? "listening" : "default");
  return true;
}

function resetClearConfirmation() {
  clearArmed = false;
  if (clearConfirmTimer !== null) {
    clearTimeout(clearConfirmTimer);
    clearConfirmTimer = null;
  }
  clearBtn?.classList.remove("confirm-armed");
  if (clearTooltip) clearTooltip.textContent = "Clear";
}

function performClear() {
  resetClearConfirmation();
  if (currentState.html || currentState.output || currentState.interactionId) {
    pushHistory(currentState);
    redoStack.length = 0;
  }
  currentState = { html: "", pages: {}, activePage: "index.html", output: "", interactionId: null };
  manualInput.value = "";
  renderOutput();
  logMessage("Cleared output & started a fresh session.");
  setStatus(isListening ? "Listening…" : "Cleared session", isListening ? "listening" : "default");
}

async function performExport() {
  const pages = normalizePagesMap(currentState.pages, currentState.html);
  const pageKeys = Object.keys(pages);
  if (pageKeys.length === 0) {
    setStatus("Generate a website first before exporting");
    return false;
  }
  try {
    setStatus("Packaging site .zip…", "default", { persist: true });
    const exportInput = pageKeys.length > 1 ? pages : pages[pageKeys[0]];
    const { fileCount, zipName } = await exportProjectZip(exportInput);
    logMessage(`Exported ${zipName} (${fileCount} files)`);
    setStatus(`Exported ${zipName} (${fileCount} files)`);
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logMessage(`ZIP export failed: ${msg}`, true);
    setStatus(`Export failed: ${msg}`, "error");
    return false;
  }
}

function handleLocalVoiceCommand(rawTranscript) {
  const normalized = rawTranscript
    .trim()
    .toLowerCase()
    .replace(/[.,!?]+$/g, "")
    .trim();

  if (normalized === "undo" || normalized === "undo last") {
    if (!performUndo()) logMessage("Nothing to undo.");
    return true;
  }
  if (normalized === "redo") {
    if (!performRedo()) logMessage("Nothing to redo.");
    return true;
  }
  if (normalized === "clear" || normalized === "clear page" || normalized === "clear canvas") {
    performClear();
    return true;
  }
  if (normalized === "export" || normalized === "export html" || normalized === "download html") {
    performExport();
    return true;
  }
  if (normalized === "stop listening" || normalized === "stop mic") {
    speech?.stop();
    return true;
  }
  if (
    normalized === "select element" ||
    normalized === "edit element" ||
    normalized === "inspect mode"
  ) {
    if (!currentState.html || !currentState.html.trim()) {
      setStatus("Generate a page first to select elements");
      return true;
    }
    setInspectMode(true);
    return true;
  }
  if (
    normalized === "stop editing" ||
    normalized === "deselect" ||
    normalized === "exit select" ||
    normalized === "clear selection"
  ) {
    clearElementSelection({ exitInspect: true });
    setStatus(isListening ? "Listening…" : "Exited element edit", isListening ? "listening" : "default");
    return true;
  }
  return false;
}

async function checkServerHealth() {
  try {
    const res = await fetch("/api/health", { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    hasServerKey = Boolean(data.hasServerKey);
    if (data.model && modelBadgeEl) {
      modelBadgeEl.textContent = data.model;
    }
    if (hasServerKey && apiKeyInput) {
      apiKeyInput.placeholder = "Using server GEMINI_API_KEY (optional override)";
    }
    updateKeyStatus();
  } catch {
    if (keyStatusEl) keyStatusEl.textContent = "Server offline";
    setStatus("Backend offline — run python server.py", "error");
    logMessage("Start the Python server: python server.py (then open http://127.0.0.1:8000)", true);
  }
}

async function sendPromptToGemini(rawText, { clearInputOnSuccess = false, image = null } = {}) {
  const message = String(rawText || "").trim();
  const attachedImage = image && image.data ? image : null;
  if (!message && !attachedImage) return;

  if (!hasServerKey && !getClientApiKey()) {
    const errMsg = "Set GEMINI_API_KEY in the server environment (.env) to generate.";
    setStatus(errMsg, "error");
    logMessage(errMsg, true);
    return;
  }

  activeAbortController = new AbortController();
  setGeneratingState(true);
  const statusLabel = attachedImage
    ? message
      ? `Rebuilding from image: "${message}"…`
      : "Rebuilding webpage from attached image…"
    : `Building: "${message}"…`;
  setStatus(statusLabel, "default", { persist: true });
  logMessage(
    attachedImage
      ? `Prompt (with image ${attachedImage.name || "upload"}): "${message || "Rebuild layout"}"`
      : `Prompt: "${message}"`
  );

  try {
    const headers = { "Content-Type": "application/json" };
    const clientKey = getClientApiKey();
    if (clientKey) {
      headers["X-Gemini-Api-Key"] = clientKey;
    }

    const payload = {
      message,
      previousInteractionId: currentState.interactionId
    };
    if (attachedImage) {
      payload.image = {
        data: attachedImage.data,
        mimeType: attachedImage.mimeType
      };
    }

    const res = await fetch("/api/chat", {
      method: "POST",
      headers,
      signal: activeAbortController.signal,
      body: JSON.stringify(payload)
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }

    pushHistory(currentState);
    redoStack.length = 0;

    const returnedPages = normalizePagesMap(
      data.pages,
      typeof data.html === "string" ? data.html : ""
    );
    const returnedKeys = Object.keys(returnedPages);
    const existingPages = normalizePagesMap(currentState.pages, currentState.html);
    let nextPages = existingPages;
    let nextActivePage = currentState.activePage || "index.html";

    if (returnedKeys.length > 1) {
      nextPages = returnedPages;
      nextActivePage = findPageKey(nextPages, nextActivePage) || Object.keys(nextPages)[0] || "index.html";
    } else if (returnedKeys.length === 1) {
      const onlyKey = returnedKeys[0];
      if (onlyKey !== "index.html" && Object.keys(existingPages).length > 0) {
        nextPages = { ...existingPages, [onlyKey]: returnedPages[onlyKey] };
        nextActivePage = onlyKey;
      } else {
        nextPages = returnedPages;
        nextActivePage = onlyKey;
      }
    }

    const nextHtml = returnedKeys.length > 0 ? nextPages[nextActivePage] || "" : "";
    const preservedHtml = nextHtml || currentState.html;

    currentState = {
      html: preservedHtml,
      pages: nextPages,
      activePage: nextActivePage,
      output: data.output || "",
      interactionId: data.interactionId || currentState.interactionId
    };

    renderOutput();
    if (clearInputOnSuccess) {
      manualInput.value = "";
    }
    if (attachedImage && pendingImage && pendingImage.data === attachedImage.data) {
      clearPendingImage();
    }

    if (nextHtml) {
      const pageCount = Object.keys(nextPages).length;
      logMessage(
        pageCount > 1
          ? `Updated webpage preview (${pageCount} pages: ${Object.keys(nextPages).join(", ")}).`
          : "Updated webpage preview & HTML code."
      );
      const notes = extractExplanationNotes(data.output || "", nextHtml);
      if (notes) {
        logMessage(`Note: ${notes}`);
      }
    } else {
      logMessage("Gemini replied with text (existing preview preserved).");
    }

    setStatus(isListening ? "Listening…" : "Generated", isListening ? "listening" : "default");
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      setStatus(isListening ? "Listening… (cancelled)" : "Request cancelled");
      logMessage("Generation cancelled by user.");
    } else {
      const msg = err instanceof Error ? err.message : String(err);
      setStatus(`Error: ${msg}`, "error");
      logMessage(msg, true);
    }
  } finally {
    activeAbortController = null;
    setGeneratingState(false);
  }
}

async function sendTargetedEditToGemini(rawInstruction, { clearInputOnSuccess = false } = {}) {
  const instruction = String(rawInstruction || "").trim();
  const target = selectedElement ? { ...selectedElement } : null;
  if (!instruction || !target || !currentState.html) return;

  if (!hasServerKey && !getClientApiKey()) {
    const errMsg = "Set GEMINI_API_KEY in the server environment (.env) to edit elements.";
    setStatus(errMsg, "error");
    logMessage(errMsg, true);
    return;
  }

  const label = formatElementLabel(target);
  activeAbortController = new AbortController();
  setGeneratingState(true);
  setStatus(`Editing ${label}: "${instruction}"…`, "default", { persist: true });
  logMessage(`Targeted edit (${label}): "${instruction}"`);

  try {
    const headers = { "Content-Type": "application/json" };
    const clientKey = getClientApiKey();
    if (clientKey) {
      headers["X-Gemini-Api-Key"] = clientKey;
    }

    const res = await fetch("/api/edit", {
      method: "POST",
      headers,
      signal: activeAbortController.signal,
      body: JSON.stringify({
        instruction,
        element: {
          tag: target.tag,
          selector: target.selector,
          outerHTML: target.outerHTML,
          computedStyle: target.computedStyle
        }
      })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Edit request failed (${res.status})`);
    }

    const patch = data.patch;
    if (!patch || typeof patch !== "object") {
      throw new Error("Server returned an empty edit patch.");
    }

    const nextHtml = applyPatchToHtmlString(currentState.html, target, patch);
    pushHistory(currentState);
    redoStack.length = 0;

    const updatedPages = normalizePagesMap(currentState.pages, currentState.html);
    const activeKey = findPageKey(updatedPages, currentState.activePage) || "index.html";
    updatedPages[activeKey] = nextHtml;

    currentState = {
      ...currentState,
      html: nextHtml,
      pages: updatedPages,
      activePage: activeKey
    };

    postToPreview({
      type: "vc:apply-patch",
      target: { path: target.path, selector: target.selector },
      patch
    });
    renderOutput({ preserveIframe: true });
    if (clearInputOnSuccess) {
      manualInput.value = "";
    }

    const summary = patch.summary || `Updated ${label}`;
    logMessage(`Applied edit to ${label}: ${summary}`);
    setStatus(isListening ? `Listening… (${summary})` : summary, isListening ? "listening" : "default");
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      setStatus(isListening ? "Listening… (cancelled)" : "Edit cancelled");
      logMessage("Element edit cancelled by user.");
    } else {
      const msg = err instanceof Error ? err.message : String(err);
      setStatus(`Error: ${msg}`, "error");
      logMessage(msg, true);
    }
  } finally {
    activeAbortController = null;
    setGeneratingState(false);
  }
}

function enqueuePrompt(rawText, options = {}) {
  const text = String(rawText || "").trim();
  const image = options.image || pendingImage;
  if (!text && !image) return;
  if (!image && selectedElement && currentState.html && currentState.html.trim()) {
    requestQueue = requestQueue.then(() => sendTargetedEditToGemini(text, options));
    return;
  }
  const capturedImage = image ? { ...image } : null;
  requestQueue = requestQueue.then(() =>
    sendPromptToGemini(text, { ...options, image: capturedImage })
  );
}

function flushVoiceBuffer() {
  if (voiceBatchTimer !== null) {
    clearTimeout(voiceBatchTimer);
    voiceBatchTimer = null;
  }
  if (voiceBuffer.length === 0) return;
  const combined = voiceBuffer.join(" ").trim();
  voiceBuffer = [];
  if (!combined) return;
  if (!handleLocalVoiceCommand(combined)) {
    enqueuePrompt(combined, { clearInputOnSuccess: false });
  }
}

function queueVoiceTranscript(transcript) {
  const clean = String(transcript || "").trim();
  if (!clean) return;

  // Execute instant control commands immediately if buffer is empty.
  if (voiceBuffer.length === 0 && handleLocalVoiceCommand(clean)) {
    return;
  }

  voiceBuffer.push(clean);
  setStatus(`Heard: "${voiceBuffer.join(" ")}"…`, "listening");

  if (voiceBatchTimer !== null) {
    clearTimeout(voiceBatchTimer);
  }
  voiceBatchTimer = setTimeout(flushVoiceBuffer, VOICE_BATCH_DELAY_MS);
}

const speech = createSpeechController({
  lang: langSelect?.value || "en-US",
  onStatus: (text) => {
    if (!isGenerating) {
      const mode = isListening ? "listening" : statusEl?.classList.contains("error") ? "error" : "default";
      setStatus(text, mode);
    }
  },
  onInterim: (transcript) => {
    if (!isGenerating) {
      const pending = voiceBuffer.length ? `${voiceBuffer.join(" ")} ` : "";
      setStatus(`Hearing: "${pending}${transcript}"`, "listening");
    }
  },
  onFinal: (transcript) => {
    queueVoiceTranscript(transcript);
  },
  onListeningChange: (listening, { hasError = false } = {}) => {
    isListening = listening;
    updateMicButtons(listening);
    if (!listening) {
      flushVoiceBuffer();
    }
    if (!isGenerating && !hasError) {
      setStatus(
        listening ? "Listening…" : "Mic stopped",
        listening ? "listening" : "default"
      );
    }
  },
  onError: (msg) => {
    logMessage(msg, true);
    setStatus(msg, "error");
  }
});

if (!speech) {
  startBtn.disabled = true;
  stopBtn.disabled = true;
  if (langSelect) langSelect.disabled = true;
}

if (apiKeyInput) {
  const savedKey = sessionStorage.getItem(API_KEY_STORAGE);
  if (savedKey) {
    apiKeyInput.value = savedKey;
  }

  apiKeyInput.addEventListener("input", () => {
    const val = apiKeyInput.value.trim();
    if (val) {
      sessionStorage.setItem(API_KEY_STORAGE, val);
    } else {
      sessionStorage.removeItem(API_KEY_STORAGE);
    }
    updateKeyStatus();
  });
}

langSelect?.addEventListener("change", () => {
  speech?.setLang(langSelect.value);
});

startBtn.addEventListener("click", () => speech?.start());
stopBtn.addEventListener("click", () => speech?.stop());
undoBtn.addEventListener("click", () => performUndo());
redoBtn.addEventListener("click", () => performRedo());

// Clear with subtle two-click confirmation (no native confirm dialog)
clearBtn.addEventListener("click", () => {
  const hasAnything = Boolean(currentState.html || currentState.output || currentState.interactionId);
  if (!hasAnything) {
    setStatus("Canvas already clear");
    return;
  }
  if (!clearArmed) {
    clearArmed = true;
    clearBtn.classList.add("confirm-armed");
    if (clearTooltip) clearTooltip.textContent = "Click again to clear";
    setStatus("Click Clear again to confirm");
    clearConfirmTimer = setTimeout(resetClearConfirmation, CLEAR_CONFIRM_MS);
    return;
  }
  performClear();
});

exportBtn.addEventListener("click", () => performExport());

cancelBtn.addEventListener("click", () => {
  activeAbortController?.abort();
});

copyCodeBtn?.addEventListener("click", async () => {
  const codeToCopy = currentProjectFiles[activeFilePath] || currentState.html || currentState.output;
  if (!codeToCopy) return;
  try {
    await navigator.clipboard.writeText(codeToCopy);
    const prev = copyCodeBtn.textContent;
    copyCodeBtn.textContent = "Copied!";
    setStatus(`Copied ${activeFilePath}`);
    setTimeout(() => {
      copyCodeBtn.textContent = prev;
    }, 1500);
  } catch {
    logMessage("Clipboard copy failed — copy manually from the Code pane.", true);
    setStatus("Clipboard copy failed", "error");
  }
});

// Keep legacy tab/viewport button hooks working if present
tabButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    const view = btn.dataset.view || "split";
    tabButtons.forEach((other) => {
      const active = other === btn;
      other.classList.toggle("active", active);
      other.setAttribute("aria-selected", String(active));
    });
    if (outputWorkspace) outputWorkspace.className = `output-workspace view-${view}`;
  });
});

viewportButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    const viewport = btn.dataset.viewport || "desktop";
    viewportButtons.forEach((other) => other.classList.toggle("active", other === btn));
    if (previewPane) previewPane.dataset.viewport = viewport;
  });
});

// Empty-state & hero quick-start prompt chips
promptChips.forEach((chip) => {
  chip.addEventListener("click", () => {
    const promptText = chip.getAttribute("data-prompt") || chip.textContent?.trim();
    if (!promptText) return;
    workspace?.scrollIntoView({ behavior: "smooth", block: "start" });
    manualInput.value = promptText;
    flushVoiceBuffer();
    enqueuePrompt(promptText, { clearInputOnSuccess: true });
  });
});

sendBtn.addEventListener("click", () => {
  flushVoiceBuffer();
  enqueuePrompt(manualInput.value, { clearInputOnSuccess: true });
});

manualInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    flushVoiceBuffer();
    enqueuePrompt(manualInput.value, { clearInputOnSuccess: true });
  }
});

// Screenshot / Sketch-to-Site: file picker, drag & drop, and clipboard paste
attachImageBtn?.addEventListener("click", () => {
  imageFileInput?.click();
});

imageFileInput?.addEventListener("change", () => {
  const file = imageFileInput.files?.[0];
  if (file) {
    handleImageFile(file);
  }
});

removeImageBtn?.addEventListener("click", () => {
  clearPendingImage();
  setStatus(isListening ? "Listening…" : "Removed attached image");
});

workspace?.addEventListener("dragenter", (event) => {
  if (!hasDraggedFiles(event)) return;
  event.preventDefault();
  dragDepth += 1;
  setDropOverlayVisible(true);
});

workspace?.addEventListener("dragover", (event) => {
  if (!hasDraggedFiles(event)) return;
  event.preventDefault();
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = "copy";
  }
});

workspace?.addEventListener("dragleave", (event) => {
  if (!hasDraggedFiles(event)) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) {
    setDropOverlayVisible(false);
  }
});

workspace?.addEventListener("drop", (event) => {
  if (!hasDraggedFiles(event)) return;
  event.preventDefault();
  dragDepth = 0;
  setDropOverlayVisible(false);
  const files = Array.from(event.dataTransfer?.files || []);
  const imageFile = files.find((f) => String(f.type || "").startsWith("image/"));
  if (imageFile) {
    handleImageFile(imageFile);
  } else {
    setStatus("Drop a PNG, JPG, WebP, or GIF image.", "error");
  }
});

document.addEventListener("paste", (event) => {
  const items = Array.from(event.clipboardData?.items || []);
  const imageItem = items.find((item) => item.kind === "file" && item.type.startsWith("image/"));
  if (!imageItem) return;
  const file = imageItem.getAsFile();
  if (!file) return;
  event.preventDefault();
  handleImageFile(file);
});

// Initialize
initHeroActions();
initWorkspaceChrome();
renderOutput();
setStatus("Idle — tap mic or describe a UI");
checkServerHealth();
