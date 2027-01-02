import { createSpeechController } from "./buttons/speech.js?v=7";
import { buildProjectFiles, exportProjectZip } from "./preview/exporter.js?v=10";
import {
  applyPatchToHtmlString,
  applyReorderToHtmlString,
  applyTextEditToHtmlString,
  formatElementLabel,
  injectInspectorIntoHtml
} from "./preview/elementEditor.js?v=12";
import {
  applyRemixToAllPages,
  buildGoogleFontsUrl,
  detectRemixVoiceCommand,
  extractCssContext
} from "./preview/styleRemix.js?v=1";
import {
  deleteSnapshot,
  extractHtmlTitle,
  listMySnapshots,
  publishSnapshot
} from "./shareService.js?v=2";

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
const shareBtn = document.getElementById("shareBtn");
const shareModal = document.getElementById("shareModal");
const closeShareBtn = document.getElementById("closeShareBtn");
const shareTitleInput = document.getElementById("shareTitleInput");
const sharePagesSummary = document.getElementById("sharePagesSummary");
const publishSnapshotBtn = document.getElementById("publishSnapshotBtn");
const publishSnapshotLabel = document.getElementById("publishSnapshotLabel");
const shareErrorMsg = document.getElementById("shareErrorMsg");
const shareResultBox = document.getElementById("shareResultBox");
const shareUrlOutput = document.getElementById("shareUrlOutput");
const shareOpenLink = document.getElementById("shareOpenLink");
const copyShareUrlBtn = document.getElementById("copyShareUrlBtn");
const refreshSharesBtn = document.getElementById("refreshSharesBtn");
const mySharesList = document.getElementById("mySharesList");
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
const reorderBtn = document.getElementById("reorderBtn");
const reorderTooltip = document.getElementById("reorderTooltip");
const reorderHintBar = document.getElementById("reorderHintBar");
const exitReorderBtn = document.getElementById("exitReorderBtn");
const textEditBtn = document.getElementById("textEditBtn");
const textEditTooltip = document.getElementById("textEditTooltip");
const textEditHintBar = document.getElementById("textEditHintBar");
const exitTextEditBtn = document.getElementById("exitTextEditBtn");
const selectedElementBar = document.getElementById("selectedElementBar");
const selectedElementLabel = document.getElementById("selectedElementLabel");
const selectedElementPreview = document.getElementById("selectedElementPreview");
const clearSelectionBtn = document.getElementById("clearSelectionBtn");
const fullscreenBtn = document.getElementById("fullscreenBtn");
const fullscreenEnterIcon = document.getElementById("fullscreenEnterIcon");
const fullscreenExitIcon = document.getElementById("fullscreenExitIcon");
const fullscreenTooltip = document.getElementById("fullscreenTooltip");
const exitFullscreenBtn = document.getElementById("exitFullscreenBtn");
const remixStyleBtn = document.getElementById("remixStyleBtn");
const remixPanel = document.getElementById("remixPanel");
const remixVibeInput = document.getElementById("remixVibeInput");
const remixGenerateBtn = document.getElementById("remixGenerateBtn");
const remixSpinIcon = document.getElementById("remixSpinIcon");
const remixPresetsGrid = document.getElementById("remixPresetsGrid");
const remixStatusLabel = document.getElementById("remixStatusLabel");
const remixPageSyncBadge = document.getElementById("remixPageSyncBadge");
const remixCompareBtn = document.getElementById("remixCompareBtn");
const remixResetBtn = document.getElementById("remixResetBtn");
const remixKeepBtn = document.getElementById("remixKeepBtn");
const closeRemixBtn = document.getElementById("closeRemixBtn");
const remixVibeChips = document.querySelectorAll(".remix-vibe-chip");
const compareOriginalWrap = document.getElementById("compareOriginalWrap");
const previewCompareFrame = document.getElementById("previewCompareFrame");
const previewPrimaryWrap = document.getElementById("previewPrimaryWrap");
const compareActiveBadge = document.getElementById("compareActiveBadge");
const attachImageBtn = document.getElementById("attachImageBtn");
const imageFileInput = document.getElementById("imageFileInput");
const attachedImageBar = document.getElementById("attachedImageBar");
const attachedImageThumb = document.getElementById("attachedImageThumb");
const attachedImageName = document.getElementById("attachedImageName");
const removeImageBtn = document.getElementById("removeImageBtn");
const dropZoneOverlay = document.getElementById("dropZoneOverlay");
const streamingBadge = document.getElementById("streamingBadge");
const shortcutsBtn = document.getElementById("shortcutsBtn");
const shortcutsModal = document.getElementById("shortcutsModal");
const closeShortcutsBtn = document.getElementById("closeShortcutsBtn");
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
let isReorderMode = false;
let isTextEditMode = false;
let selectedElement = null;
let isPreviewFullscreenFallback = false;
let pendingImage = null;
let dragDepth = 0;

let remixPresets = [];
let activeRemixId = null;
let remixBasePages = null;
let isRemixCompareOpen = false;
let isRemixing = false;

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
  if (remixPanel && !remixPanel.hidden) {
    setRemixPanelOpen(false);
    return;
  }
  if (codePane?.classList.contains("open")) {
    setCodeDrawerOpen(false);
    return;
  }
  if (isTextEditMode) {
    setTextEditMode(false);
    return;
  }
  if (isReorderMode) {
    setReorderMode(false);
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
  if (isInspectMode && isReorderMode) {
    setReorderMode(false, { announce: false });
  }
  if (isInspectMode && isTextEditMode) {
    setTextEditMode(false, { announce: false });
  }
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

function setReorderMode(enabled, { announce = true } = {}) {
  const hasHtml = Boolean(currentState.html && currentState.html.trim());
  isReorderMode = Boolean(enabled) && hasHtml;
  if (isReorderMode) {
    if (isInspectMode || selectedElement) {
      clearElementSelection({ exitInspect: true });
    }
    if (isTextEditMode) {
      setTextEditMode(false, { announce: false });
    }
    if (remixPanel && !remixPanel.hidden) {
      setRemixPanelOpen(false);
    }
  }
  if (reorderBtn) {
    reorderBtn.classList.toggle("active", isReorderMode);
    reorderBtn.setAttribute("aria-pressed", String(isReorderMode));
  }
  if (reorderTooltip) {
    reorderTooltip.textContent = isReorderMode ? "Exit reorder mode" : "Drag to reorder";
  }
  if (reorderHintBar) {
    reorderHintBar.hidden = !isReorderMode;
  }
  postToPreview({ type: "vc:set-reorder", enabled: isReorderMode });
  if (announce) {
    setStatus(
      isReorderMode
        ? "Reorder mode active — drag any block or use ↑/↓"
        : isListening
          ? "Listening…"
          : "Reorder mode off",
      isListening ? "listening" : "default"
    );
  }
}

reorderBtn?.addEventListener("click", () => {
  setReorderMode(!isReorderMode);
});

exitReorderBtn?.addEventListener("click", () => {
  setReorderMode(false);
});

previewFrame?.addEventListener("load", () => {
  if (isReorderMode) {
    postToPreview({ type: "vc:set-reorder", enabled: true });
  }
  if (isTextEditMode) {
    postToPreview({ type: "vc:set-text-edit", enabled: true });
  }
});

function setTextEditMode(enabled, { announce = true } = {}) {
  const hasHtml = Boolean(currentState.html && currentState.html.trim());
  isTextEditMode = Boolean(enabled) && hasHtml;
  if (isTextEditMode) {
    if (isInspectMode || selectedElement) {
      clearElementSelection({ exitInspect: true });
    }
    if (isReorderMode) {
      setReorderMode(false, { announce: false });
    }
    if (remixPanel && !remixPanel.hidden) {
      setRemixPanelOpen(false);
    }
  }
  if (textEditBtn) {
    textEditBtn.classList.toggle("active", isTextEditMode);
    textEditBtn.setAttribute("aria-pressed", String(isTextEditMode));
  }
  if (textEditTooltip) {
    textEditTooltip.textContent = isTextEditMode ? "Exit text edit" : "Edit text";
  }
  if (textEditHintBar) {
    textEditHintBar.hidden = !isTextEditMode;
  }
  postToPreview({ type: "vc:set-text-edit", enabled: isTextEditMode });
  if (announce) {
    setStatus(
      isTextEditMode
        ? "Text edit mode — click any heading, button, or paragraph"
        : isListening
          ? "Listening…"
          : "Text edit mode off",
      isListening ? "listening" : "default"
    );
  }
}

textEditBtn?.addEventListener("click", () => {
  setTextEditMode(!isTextEditMode);
});

exitTextEditBtn?.addEventListener("click", () => {
  setTextEditMode(false);
});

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
  } else if (data.type === "vc:reorder-exit") {
    setReorderMode(false);
  } else if (data.type === "vc:text-edit-exit") {
    setTextEditMode(false);
  } else if (data.type === "vc:text-edited" && data.payload) {
    const nextHtml = applyTextEditToHtmlString(currentState.html, data.payload);
    if (nextHtml && nextHtml !== currentState.html) {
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
      renderOutput({ preserveIframe: true });
      const tagLabel = data.payload.tag ? `<${data.payload.tag}>` : "text";
      logMessage(`Edited text in ${tagLabel}.`);
      setStatus(
        isListening ? `Listening… (updated ${tagLabel})` : `Updated ${tagLabel} text · Undo available`,
        isListening ? "listening" : "default"
      );
    }
  } else if (data.type === "vc:reorder-element" && data.payload) {
    const nextHtml = applyReorderToHtmlString(currentState.html, data.payload);
    if (nextHtml && nextHtml !== currentState.html) {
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
      renderOutput({ preserveIframe: true });
      const tagLabel = data.payload.tag ? `<${data.payload.tag}>` : "element";
      logMessage(`Reordered ${tagLabel} (position ${data.payload.fromIndex + 1} → ${data.payload.toIndex + 1}).`);
      setStatus(
        isListening ? `Listening… (moved ${tagLabel})` : `Moved ${tagLabel} · Undo available`,
        isListening ? "listening" : "default"
      );
    }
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
    if (isTextEditMode) {
    setTextEditMode(false);
    return;
  }
  if (isReorderMode) {
    setReorderMode(false);
    return;
  }
  if (selectedElement || isInspectMode) {
      clearElementSelection({ exitInspect: true });
    }
    if (isPreviewFullscreen()) {
      exitPreviewFullscreen();
    }
  }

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
  if (shareBtn) shareBtn.disabled = !hasHtml;
  if (copyCodeBtn) copyCodeBtn.disabled = !hasHtml;
  if (remixStyleBtn) remixStyleBtn.disabled = !hasHtml;
  if (reorderBtn) reorderBtn.disabled = !hasHtml;
  if (textEditBtn) textEditBtn.disabled = !hasHtml;
  if (!hasHtml && isReorderMode) {
    setReorderMode(false, { announce: false });
  }
  if (!hasHtml && isTextEditMode) {
    setTextEditMode(false, { announce: false });
  }
  if (remixPageSyncBadge) {
    const count = pageKeys.length;
    remixPageSyncBadge.textContent = count === 1 ? "1 page synced" : `${count} pages synced`;
  }
  if (!hasHtml && remixPanel && !remixPanel.hidden) {
    setRemixPanelOpen(false);
  }
  if (isRemixCompareOpen) {
    syncRemixCompareFrame();
  }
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
  remixPresets = [];
  activeRemixId = null;
  remixBasePages = null;
  setRemixCompareMode(false);
  setRemixPanelOpen(false);
  renderRemixPresets();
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
    normalized === "edit text" ||
    normalized === "text edit" ||
    normalized === "text mode" ||
    normalized === "edit copy"
  ) {
    if (!currentState.html || !currentState.html.trim()) {
      setStatus("Generate a page first to edit text");
      return true;
    }
    setTextEditMode(true);
    return true;
  }
  if (
    normalized === "done editing text" ||
    normalized === "exit text edit" ||
    normalized === "stop editing text"
  ) {
    setTextEditMode(false);
    return true;
  }
  if (
    normalized === "reorder" ||
    normalized === "reorder mode" ||
    normalized === "reorder sections" ||
    normalized === "drag mode" ||
    normalized === "rearrange" ||
    normalized === "rearrange sections"
  ) {
    if (!currentState.html || !currentState.html.trim()) {
      setStatus("Generate a page first to reorder elements");
      return true;
    }
    setReorderMode(true);
    return true;
  }
  if (
    normalized === "done reordering" ||
    normalized === "exit reorder" ||
    normalized === "stop reordering"
  ) {
    setReorderMode(false);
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

  const remixCmd = detectRemixVoiceCommand(rawTranscript);
  if (remixCmd) {
    if (!currentState.html || !currentState.html.trim()) {
      setStatus("Generate a page first to remix its style");
      return true;
    }
    if (remixCmd.action === "reset") {
      applyRemixPresetSelection(null);
      setStatus(isListening ? "Listening… (reverted to original style)" : "Restored original style");
      return true;
    }
    if (remixVibeInput && remixCmd.vibe) {
      remixVibeInput.value = remixCmd.vibe;
    }
    requestStyleRemix(remixCmd.vibe);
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

const STREAM_PREVIEW_THROTTLE_MS = 450;
const STREAM_CODE_THROTTLE_MS = 40;

function extractStreamingHtmlPreview(rawText) {
  const text = String(rawText || "");
  if (!text) return null;

  const fenceRegex = /```html(?:[ \t]+(?:file=)?([^\r\n`]+))?[ \t]*\r?\n/gi;
  let lastMatch = null;
  let match = fenceRegex.exec(text);
  while (match !== null) {
    lastMatch = match;
    match = fenceRegex.exec(text);
  }
  if (!lastMatch) return null;

  const pageName = (lastMatch[1] || "index.html").trim().replace(/^["']|["']$/g, "");
  const startIdx = lastMatch.index + lastMatch[0].length;
  const remainder = text.slice(startIdx);
  const closeIdx = remainder.indexOf("```");
  const code = closeIdx >= 0 ? remainder.slice(0, closeIdx) : remainder;
  const trimmed = code.trim();
  if (!trimmed) return null;

  return { pageName: pageName || "index.html", html: trimmed };
}

async function readSseChatStream(res, { onChunk, onDone }) {
  const reader = res.body?.getReader?.();
  if (!reader) {
    throw new Error("Streaming response body is unavailable in this browser.");
  }

  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let finalData = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let separatorIdx = buffer.indexOf("\n\n");
    while (separatorIdx !== -1) {
      const rawEvent = buffer.slice(0, separatorIdx);
      buffer = buffer.slice(separatorIdx + 2);

      let eventName = "message";
      const dataLines = [];
      for (const line of rawEvent.split(/\r?\n/)) {
        if (line.startsWith("event:")) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trim());
        }
      }

      if (dataLines.length > 0) {
        const rawPayload = dataLines.join("\n");
        let payload = null;
        try {
          payload = JSON.parse(rawPayload);
        } catch {
          payload = null;
        }

        if (eventName === "chunk" && payload?.text) {
          onChunk?.(String(payload.text));
        } else if (eventName === "done" && payload) {
          finalData = payload;
          onDone?.(payload);
        } else if (eventName === "error") {
          throw new Error(payload?.error || "Streaming error occurred.");
        }
      }

      separatorIdx = buffer.indexOf("\n\n");
    }
  }

  if (!finalData) {
    throw new Error("Stream ended before completion.");
  }
  return finalData;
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
  if (streamingBadge) streamingBadge.hidden = false;
  const statusLabel = attachedImage
    ? message
      ? `Rebuilding from image: "${message}"…`
      : "Rebuilding webpage from attached image…"
    : `Streaming: "${message}"…`;
  setStatus(statusLabel, "default", { persist: true });
  logMessage(
    attachedImage
      ? `Prompt (with image ${attachedImage.name || "upload"}): "${message || "Rebuild layout"}"`
      : `Prompt: "${message}"`
  );

  let streamedText = "";
  let lastCodeUpdateAt = 0;
  let lastPreviewUpdateAt = 0;
  let lastPreviewLength = 0;
  let showedLivePreview = false;

  const flushStreamedUi = (force = false) => {
    const now = performance.now();
    const partial = extractStreamingHtmlPreview(streamedText);

    if (force || now - lastCodeUpdateAt >= STREAM_CODE_THROTTLE_MS) {
      lastCodeUpdateAt = now;
      if (outputCode) {
        outputCode.textContent = partial ? partial.html : streamedText;
      }
      if (activeFileLabel && partial?.pageName) {
        activeFileLabel.textContent = partial.pageName;
      }
      if (codePane?.classList.contains("open") && outputCode?.parentElement) {
        outputCode.parentElement.scrollTop = outputCode.parentElement.scrollHeight;
      }
    }

    if (
      partial &&
      partial.html.length >= 160 &&
      (force ||
        (now - lastPreviewUpdateAt >= STREAM_PREVIEW_THROTTLE_MS &&
          partial.html.length - lastPreviewLength >= 120))
    ) {
      lastPreviewUpdateAt = now;
      lastPreviewLength = partial.html.length;
      if (!showedLivePreview) {
        showedLivePreview = true;
        previewFrame.hidden = false;
        emptyState.hidden = true;
        if (previewLoading) previewLoading.hidden = true;
      }
      // Progressive live render without inspector overhead while streaming.
      const safeProgressiveHtml = /<\/body>/i.test(partial.html)
        ? partial.html
        : `${partial.html}\n</body></html>`;
      previewFrame.srcdoc = safeProgressiveHtml;
    }
  };

  try {
    const headers = {
      "Content-Type": "application/json",
      Accept: "text/event-stream, application/json"
    };
    const clientKey = getClientApiKey();
    if (clientKey) {
      headers["X-Gemini-Api-Key"] = clientKey;
    }

    const payload = {
      message,
      stream: true,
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

    const contentType = String(res.headers.get("Content-Type") || "").toLowerCase();
    let data;

    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(errBody.error || `Request failed (${res.status})`);
    }

    if (contentType.includes("text/event-stream")) {
      data = await readSseChatStream(res, {
        onChunk: (piece) => {
          streamedText += piece;
          flushStreamedUi(false);
        }
      });
      flushStreamedUi(true);
    } else {
      data = await res.json().catch(() => ({}));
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
    remixBasePages = null;
    activeRemixId = null;
    setRemixCompareMode(false);
    renderRemixPresets();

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
    if (streamingBadge) streamingBadge.hidden = true;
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

/* =========================================================
   5B. REAL-TIME A/B THEME & STYLE REMIX WHEEL
   ========================================================= */
function setRemixPanelOpen(open) {
  if (!remixPanel || !remixStyleBtn) return;
  const shouldOpen = Boolean(open) && Boolean(currentState.html && currentState.html.trim());
  remixPanel.hidden = !shouldOpen;
  remixStyleBtn.classList.toggle("active", shouldOpen);
  remixStyleBtn.setAttribute("aria-expanded", String(shouldOpen));
  if (shouldOpen) {
    renderRemixPresets();
    remixVibeInput?.focus({ preventScroll: true });
  }
}

function syncRemixCompareFrame() {
  if (!previewCompareFrame || !compareOriginalWrap || !previewPrimaryWrap) return;
  if (!isRemixCompareOpen || !currentState.html) {
    compareOriginalWrap.classList.add("hidden");
    compareActiveBadge?.classList.add("hidden");
    previewPrimaryWrap.classList.remove("w-1/2");
    previewPrimaryWrap.classList.add("w-full");
    previewCompareFrame.removeAttribute("srcdoc");
    return;
  }
  const sourcePages = remixBasePages || normalizePagesMap(currentState.pages, currentState.html);
  const activeKey = findPageKey(sourcePages, currentState.activePage) || Object.keys(sourcePages)[0];
  const originalHtml = activeKey ? sourcePages[activeKey] || "" : "";
  previewCompareFrame.srcdoc = originalHtml;
  compareOriginalWrap.classList.remove("hidden");
  previewPrimaryWrap.classList.remove("w-full");
  previewPrimaryWrap.classList.add("w-1/2");
  if (compareActiveBadge) {
    compareActiveBadge.textContent = activeRemixId ? `REMIX ${activeRemixId.toUpperCase()}` : "CURRENT";
    compareActiveBadge.classList.remove("hidden");
  }
}

function setRemixCompareMode(enabled) {
  isRemixCompareOpen = Boolean(enabled) && Boolean(currentState.html && currentState.html.trim());
  remixCompareBtn?.classList.toggle("active", isRemixCompareOpen);
  remixCompareBtn?.setAttribute("aria-pressed", String(isRemixCompareOpen));
  syncRemixCompareFrame();
}

function renderRemixPresets() {
  if (!remixPresetsGrid) return;
  remixPresetsGrid.innerHTML = "";
  if (remixKeepBtn) {
    remixKeepBtn.disabled = !activeRemixId;
  }
  if (remixResetBtn) {
    remixResetBtn.disabled = !activeRemixId && !remixBasePages;
  }

  if (remixPresets.length === 0) {
    const emptyNote = document.createElement("div");
    emptyNote.className =
      "col-span-3 rounded-xl border border-dashed border-[#F6F3EA]/15 px-3 py-4 text-center font-mono text-[10px] text-[#F6F3EA]/50";
    emptyNote.textContent =
      'Enter a vibe or click Remix to generate 3 instant A / B / C themes across all pages.';
    remixPresetsGrid.appendChild(emptyNote);
    return;
  }

  remixPresets.forEach((preset) => {
    const btn = document.createElement("button");
    btn.type = "button";
    const isActive = preset.id === activeRemixId;
    btn.className = `remix-preset-card${isActive ? " active" : ""}`;
    btn.setAttribute("aria-pressed", String(isActive));

    const header = document.createElement("div");
    header.className = "flex items-center justify-between gap-1 w-full";
    const tag = document.createElement("span");
    tag.className = "font-mono text-[10px] font-bold uppercase text-[#D9FF00]";
    tag.textContent = preset.id.toUpperCase();
    const swatches = document.createElement("span");
    swatches.className = "remix-swatch-row";
    (preset.palette || []).slice(0, 4).forEach((hex) => {
      const dot = document.createElement("span");
      dot.className = "remix-swatch-dot";
      dot.style.backgroundColor = hex;
      swatches.appendChild(dot);
    });
    header.appendChild(tag);
    header.appendChild(swatches);

    const name = document.createElement("span");
    name.className = "font-display text-[11px] font-semibold text-[#F6F3EA] leading-tight line-clamp-1";
    name.textContent = preset.name;

    const tagline = document.createElement("span");
    tagline.className = "text-[9.5px] leading-snug text-[#F6F3EA]/55 line-clamp-2";
    tagline.textContent = preset.tagline || "Live CSS token override";

    btn.appendChild(header);
    btn.appendChild(name);
    btn.appendChild(tagline);

    btn.addEventListener("click", () => {
      applyRemixPresetSelection(preset.id);
    });
    remixPresetsGrid.appendChild(btn);
  });
}

function applyRemixPresetSelection(presetId) {
  const currentPages = normalizePagesMap(currentState.pages, currentState.html);
  if (Object.keys(currentPages).length === 0) return;

  if (!presetId) {
    const basePages = remixBasePages ? { ...remixBasePages } : applyRemixToAllPages(currentPages, null);
    const activeKey = findPageKey(basePages, currentState.activePage) || Object.keys(basePages)[0] || "index.html";
    activeRemixId = null;
    currentState = {
      ...currentState,
      pages: basePages,
      activePage: activeKey,
      html: basePages[activeKey] || ""
    };
    postToPreview({ type: "vc:apply-remix", preset: null });
    renderOutput({ preserveIframe: true });
    renderRemixPresets();
    if (remixStatusLabel) remixStatusLabel.textContent = "Showing original theme";
    if (compareActiveBadge && isRemixCompareOpen) compareActiveBadge.textContent = "CURRENT";
    return;
  }

  const preset = remixPresets.find((item) => item.id === presetId);
  if (!preset) return;

  if (!remixBasePages) {
    remixBasePages = { ...currentPages };
  }

  const remixedPages = applyRemixToAllPages(remixBasePages, preset);
  const activeKey = findPageKey(remixedPages, currentState.activePage) || Object.keys(remixedPages)[0] || "index.html";
  activeRemixId = preset.id;

  currentState = {
    ...currentState,
    pages: remixedPages,
    activePage: activeKey,
    html: remixedPages[activeKey] || ""
  };

  postToPreview({
    type: "vc:apply-remix",
    preset: {
      id: preset.id,
      css: preset.css,
      fontsUrl: buildGoogleFontsUrl(preset.googleFonts || [])
    }
  });
  renderOutput({ preserveIframe: true });
  renderRemixPresets();

  const pageCount = Object.keys(remixedPages).length;
  if (remixStatusLabel) {
    remixStatusLabel.textContent = `Active: ${preset.id.toUpperCase()} · ${preset.name}`;
  }
  if (compareActiveBadge && isRemixCompareOpen) {
    compareActiveBadge.textContent = `REMIX ${preset.id.toUpperCase()}`;
  }
  setStatus(
    isListening
      ? `Listening… (Remix ${preset.id.toUpperCase()}: ${preset.name})`
      : `Style Remix ${preset.id.toUpperCase()} applied (${pageCount} ${pageCount === 1 ? "page" : "pages"})`,
    isListening ? "listening" : "default"
  );
}

function saveActiveRemix() {
  if (!activeRemixId) return;
  const preset = remixPresets.find((item) => item.id === activeRemixId);
  if (remixBasePages) {
    pushHistory({
      ...currentState,
      pages: { ...remixBasePages },
      html: remixBasePages[currentState.activePage] || currentState.html
    });
    redoStack.length = 0;
  }
  remixBasePages = { ...normalizePagesMap(currentState.pages, currentState.html) };
  activeRemixId = null;
  setRemixCompareMode(false);
  renderOutput({ preserveIframe: true });
  renderRemixPresets();
  const label = preset ? preset.name : "remixed style";
  logMessage(`Saved style remix "${label}" across all pages.`);
  setStatus(`Saved "${label}" to project`);
}

async function requestStyleRemix(rawVibe = "") {
  if (isRemixing) return;
  const pages = normalizePagesMap(currentState.pages, currentState.html);
  const pageNames = Object.keys(pages);
  if (pageNames.length === 0) {
    setStatus("Generate a page first to remix its style");
    return;
  }

  if (!hasServerKey && !getClientApiKey()) {
    const errMsg = "Set GEMINI_API_KEY in the server environment (.env) to remix styles.";
    setStatus(errMsg, "error");
    logMessage(errMsg, true);
    return;
  }

  const vibe = String(rawVibe || "").trim();
  isRemixing = true;
  if (remixGenerateBtn) remixGenerateBtn.disabled = true;
  remixSpinIcon?.classList.add("remix-spinning");
  setRemixPanelOpen(true);
  if (remixStatusLabel) {
    remixStatusLabel.textContent = vibe ? `Mixing 3 "${vibe}" styles…` : "Mixing 3 style presets…";
  }
  setStatus(vibe ? `Remixing style: "${vibe}"…` : "Remixing 3 style presets…", "default", {
    persist: true
  });

  try {
    const headers = { "Content-Type": "application/json" };
    const clientKey = getClientApiKey();
    if (clientKey) {
      headers["X-Gemini-Api-Key"] = clientKey;
    }

    const baseSource = remixBasePages || pages;
    const cssContext = extractCssContext(baseSource);
    const res = await fetch("/api/remix", {
      method: "POST",
      headers,
      body: JSON.stringify({
        vibe,
        cssContext,
        pageNames
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Remix request failed (${res.status})`);
    }
    if (!Array.isArray(data.presets) || data.presets.length === 0) {
      throw new Error("Server returned no style presets.");
    }

    remixBasePages = remixBasePages || { ...pages };
    remixPresets = data.presets;
    renderRemixPresets();
    applyRemixPresetSelection(remixPresets[0].id);
    logMessage(
      `Generated ${remixPresets.length} style remix presets (${remixPresets.map((p) => p.name).join(", ")}).`
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (remixStatusLabel) remixStatusLabel.textContent = msg;
    setStatus(`Remix failed: ${msg}`, "error");
    logMessage(msg, true);
  } finally {
    isRemixing = false;
    if (remixGenerateBtn) remixGenerateBtn.disabled = false;
    remixSpinIcon?.classList.remove("remix-spinning");
  }
}

remixStyleBtn?.addEventListener("click", () => {
  const willOpen = Boolean(remixPanel?.hidden);
  setRemixPanelOpen(willOpen);
});

closeRemixBtn?.addEventListener("click", () => {
  setRemixPanelOpen(false);
});

remixGenerateBtn?.addEventListener("click", () => {
  requestStyleRemix(remixVibeInput?.value || "");
});

remixVibeInput?.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    requestStyleRemix(remixVibeInput.value || "");
  }
});

remixVibeChips.forEach((chip) => {
  chip.addEventListener("click", () => {
    const vibe = chip.getAttribute("data-vibe") || chip.textContent?.trim() || "";
    if (remixVibeInput) remixVibeInput.value = vibe;
    requestStyleRemix(vibe);
  });
});

remixCompareBtn?.addEventListener("click", () => {
  setRemixCompareMode(!isRemixCompareOpen);
});

remixResetBtn?.addEventListener("click", () => {
  applyRemixPresetSelection(null);
});

remixKeepBtn?.addEventListener("click", () => {
  saveActiveRemix();
});

/* =========================================================
   5C. KEYBOARD SHORTCUTS & CHEAT SHEET MODAL
   ========================================================= */
function isTypingInField(target) {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

function setShortcutsModalOpen(open) {
  if (!shortcutsModal) return;
  const shouldOpen = Boolean(open);
  shortcutsModal.hidden = !shouldOpen;
  shortcutsBtn?.setAttribute("aria-expanded", String(shouldOpen));
}

function showShareError(message) {
  if (!shareErrorMsg) return;
  if (!message) {
    shareErrorMsg.hidden = true;
    shareErrorMsg.textContent = "";
    return;
  }
  shareErrorMsg.hidden = false;
  shareErrorMsg.textContent = message;
}

function formatShareDate(date) {
  if (!date) return "";
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric"
    }).format(date);
  } catch {
    return "";
  }
}

function renderMyShares(items) {
  if (!mySharesList) return;
  mySharesList.innerHTML = "";
  if (!items || items.length === 0) {
    const empty = document.createElement("p");
    empty.className = "font-mono text-[11px] text-[#F6F3EA]/40 py-2";
    empty.textContent = "No snapshots published yet.";
    mySharesList.appendChild(empty);
    return;
  }

  for (const item of items) {
    const row = document.createElement("div");
    row.className =
      "flex items-center justify-between gap-2 rounded-xl bg-[#07070B]/70 border border-[#F6F3EA]/10 px-3 py-2";

    const info = document.createElement("div");
    info.className = "min-w-0";

    const titleEl = document.createElement("p");
    titleEl.className = "text-xs font-medium text-[#F6F3EA] truncate";
    titleEl.textContent = item.title;

    const metaEl = document.createElement("p");
    metaEl.className = "font-mono text-[10px] text-[#F6F3EA]/45 truncate";
    const pageCount = Array.isArray(item.pageNames) ? item.pageNames.length : 1;
    const dateStr = formatShareDate(item.createdAt);
    metaEl.textContent = `${pageCount} ${pageCount === 1 ? "page" : "pages"}${dateStr ? ` • ${dateStr}` : ""} • /s/${item.id}`;

    info.appendChild(titleEl);
    info.appendChild(metaEl);

    const actions = document.createElement("div");
    actions.className = "shrink-0 flex items-center gap-1";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.textContent = "Copy";
    copyBtn.className =
      "rounded-md border border-[#F6F3EA]/15 px-2 py-1 font-mono text-[10px] text-[#F6F3EA]/75 hover:border-[#D9FF00]/50 hover:text-[#D9FF00] transition-colors";
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(item.url);
        copyBtn.textContent = "Copied";
        window.setTimeout(() => {
          copyBtn.textContent = "Copy";
        }, 1500);
      } catch {
        window.prompt("Copy share link:", item.url);
      }
    });

    const openLink = document.createElement("a");
    openLink.href = item.url;
    openLink.target = "_blank";
    openLink.rel = "noopener noreferrer";
    openLink.textContent = "Open";
    openLink.className =
      "rounded-md border border-[#F6F3EA]/15 px-2 py-1 font-mono text-[10px] text-[#F6F3EA]/75 hover:border-[#D9FF00]/50 hover:text-[#D9FF00] transition-colors";

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.textContent = "Delete";
    delBtn.className =
      "rounded-md border border-[#F6F3EA]/15 px-2 py-1 font-mono text-[10px] text-[#F6F3EA]/55 hover:border-[#FF3B30]/50 hover:text-[#FF8A80] transition-colors";
    delBtn.addEventListener("click", async () => {
      delBtn.disabled = true;
      delBtn.textContent = "…";
      showShareError("");
      try {
        await deleteSnapshot(item.id);
        if (shareUrlOutput && shareUrlOutput.value === item.url && shareResultBox) {
          shareResultBox.hidden = true;
        }
        await refreshMySharesList();
        setStatus("Share link deleted");
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showShareError(msg);
        delBtn.disabled = false;
        delBtn.textContent = "Delete";
      }
    });

    actions.appendChild(copyBtn);
    actions.appendChild(openLink);
    actions.appendChild(delBtn);

    row.appendChild(info);
    row.appendChild(actions);
    mySharesList.appendChild(row);
  }
}

async function refreshMySharesList() {
  if (!mySharesList) return;
  try {
    const items = await listMySnapshots();
    renderMyShares(items);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    mySharesList.innerHTML = "";
    const note = document.createElement("p");
    note.className = "font-mono text-[11px] text-[#FF8A80]/90 py-1";
    note.textContent = msg;
    mySharesList.appendChild(note);
  }
}

function setShareModalOpen(open) {
  if (!shareModal) return;
  const shouldOpen = Boolean(open);
  shareModal.hidden = !shouldOpen;
  shareBtn?.setAttribute("aria-expanded", String(shouldOpen));

  if (shouldOpen) {
    showShareError("");
    const pages = normalizePagesMap(currentState.pages, currentState.html);
    const pageKeys = Object.keys(pages);
    const activeHtml = pages[activeFilePath] || pages[pageKeys[0]] || "";
    if (shareTitleInput && !shareTitleInput.value.trim()) {
      shareTitleInput.value = extractHtmlTitle(activeHtml, "Untitled Snapshot");
    }
    if (sharePagesSummary) {
      sharePagesSummary.textContent =
        pageKeys.length > 0
          ? `Publishes ${pageKeys.length} ${pageKeys.length === 1 ? "page" : "pages"} (${pageKeys.slice(0, 3).join(", ")}${pageKeys.length > 3 ? "…" : ""}).`
          : "Generate a website first before publishing a snapshot.";
    }
    refreshMySharesList();
  }
}

shareBtn?.addEventListener("click", () => {
  setShareModalOpen(Boolean(shareModal?.hidden));
});

closeShareBtn?.addEventListener("click", () => {
  setShareModalOpen(false);
});

shareModal?.addEventListener("click", (event) => {
  if (event.target === shareModal) {
    setShareModalOpen(false);
  }
});

refreshSharesBtn?.addEventListener("click", () => {
  refreshMySharesList();
});

publishSnapshotBtn?.addEventListener("click", async () => {
  const pages = normalizePagesMap(currentState.pages, currentState.html);
  if (Object.keys(pages).length === 0) {
    showShareError("Generate a website first before publishing a snapshot.");
    return;
  }

  showShareError("");
  publishSnapshotBtn.disabled = true;
  if (publishSnapshotLabel) publishSnapshotLabel.textContent = "Publishing…";

  try {
    const result = await publishSnapshot({
      pages,
      activePage: activeFilePath,
      title: shareTitleInput?.value || ""
    });
    if (shareResultBox) shareResultBox.hidden = false;
    if (shareUrlOutput) shareUrlOutput.value = result.url;
    if (shareOpenLink) shareOpenLink.href = result.url;
    setStatus(`Published share link: /s/${result.id}`);
    logMessage(`Published read-only snapshot "${result.title}" -> ${result.url}`);
    await refreshMySharesList();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    showShareError(msg);
    logMessage(`Publish failed: ${msg}`, true);
  } finally {
    publishSnapshotBtn.disabled = false;
    if (publishSnapshotLabel) publishSnapshotLabel.textContent = "Publish Link";
  }
});

copyShareUrlBtn?.addEventListener("click", async () => {
  const url = shareUrlOutput?.value || "";
  if (!url) return;
  try {
    await navigator.clipboard.writeText(url);
    copyShareUrlBtn.textContent = "Copied!";
    window.setTimeout(() => {
      copyShareUrlBtn.textContent = "Copy";
    }, 1800);
  } catch {
    shareUrlOutput?.select();
    document.execCommand("copy");
  }
});

shortcutsBtn?.addEventListener("click", () => {
  setShortcutsModalOpen(Boolean(shortcutsModal?.hidden));
});

closeShortcutsBtn?.addEventListener("click", () => {
  setShortcutsModalOpen(false);
});

shortcutsModal?.addEventListener("click", (event) => {
  if (event.target === shortcutsModal) {
    setShortcutsModalOpen(false);
  }
});

document.addEventListener("keydown", (event) => {
  const key = String(event.key || "").toLowerCase();
  const hasModifier = event.ctrlKey || event.metaKey;

  if (key === "escape" && shareModal && !shareModal.hidden) {
    event.preventDefault();
    setShareModalOpen(false);
    return;
  }

  if (key === "escape" && shortcutsModal && !shortcutsModal.hidden) {
    event.preventDefault();
    setShortcutsModalOpen(false);
    return;
  }

  if (isTypingInField(event.target)) {
    return;
  }

  // Undo / Redo: Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y
  if (hasModifier && !event.altKey) {
    if (key === "z" && event.shiftKey) {
      event.preventDefault();
      performRedo();
      return;
    }
    if (key === "z" && !event.shiftKey) {
      event.preventDefault();
      performUndo();
      return;
    }
    if (key === "y" && !event.shiftKey) {
      event.preventDefault();
      performRedo();
      return;
    }
    return;
  }

  if (event.altKey) return;

  // ? toggles shortcuts cheat sheet
  if (event.key === "?") {
    event.preventDefault();
    setShortcutsModalOpen(Boolean(shortcutsModal?.hidden));
    return;
  }

  const hasHtml = Boolean(currentState.html && currentState.html.trim());

  // I: Toggle inspect / select element
  if (key === "i") {
    if (!hasHtml) return;
    event.preventDefault();
    setInspectMode(!isInspectMode);
    return;
  }

  // R: Toggle Style Remix Wheel
  if (key === "r") {
    if (!hasHtml) return;
    event.preventDefault();
    setRemixPanelOpen(Boolean(remixPanel?.hidden));
    return;
  }

  // F: Toggle Full-screen preview
  if (key === "f") {
    if (!hasHtml) return;
    event.preventDefault();
    if (isPreviewFullscreen()) {
      exitPreviewFullscreen();
    } else {
      enterPreviewFullscreen();
    }
    return;
  }

  // M: Toggle Microphone
  if (key === "m") {
    if (!speech) return;
    event.preventDefault();
    if (isListening) {
      speech.stop();
    } else {
      speech.start();
    }
  }
});

// Initialize
initHeroActions();
initWorkspaceChrome();
renderOutput();
setStatus("Idle — tap mic or describe a UI");
checkServerHealth();
