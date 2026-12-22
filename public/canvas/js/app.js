import { createSpeechController } from "./buttons/speech.js";
import { downloadHtmlFile } from "./preview/exporter.js";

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
const heroCanvas = document.getElementById("heroCanvas");
const heroStage1 = document.getElementById("heroStage1");
const heroStage2 = document.getElementById("heroStage2");
const heroStage3 = document.getElementById("heroStage3");
const heroScrollCue = document.getElementById("heroScrollCue");
const startBuildingBtn = document.getElementById("startBuildingBtn");
const workspace = document.getElementById("workspace");
const workspaceHeader = document.getElementById("workspaceHeader");
const commandDockWrapper = document.getElementById("commandDockWrapper");
const codePane = document.getElementById("codePane");
const toggleCodeBtn = document.getElementById("toggleCodeBtn");
const closeCodeBtn = document.getElementById("closeCodeBtn");
const promptChips = document.querySelectorAll(".prompt-chip");

const API_KEY_STORAGE = "gemini_api_key";
const SESSION_STORAGE = "voice_site_builder_session_v1";
const VOICE_BATCH_DELAY_MS = 950;
const MAX_HISTORY_ITEMS = 25;
const TOAST_AUTO_HIDE_MS = 3200;
const CLEAR_CONFIRM_MS = 3000;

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

let currentState = loadSavedSession();
const history = [];
const redoStack = [];

/* =========================================================
   1. FULL-SCREEN SCROLL-SCRUBBING HERO CANVAS
   ========================================================= */
function initHeroScrollAnimation() {
  if (!heroCanvas || !heroSection) return;
  const ctx = heroCanvas.getContext("2d");
  if (!ctx) return;

  const FRAME_COUNT = 50;
  const frames = new Array(FRAME_COUNT);
  let currentFrameIndex = 0;
  let rafId = null;
  let lastDrawnIndex = -1;

  const framePath = (index) =>
    `canvas/herosection/ezgif-frame-${String(index + 1).padStart(3, "0")}.png`;

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    heroCanvas.width = Math.round(width * dpr);
    heroCanvas.height = Math.round(height * dpr);
    heroCanvas.style.width = `${width}px`;
    heroCanvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    lastDrawnIndex = -1;
    drawFrame(currentFrameIndex);
  }

  function findBestAvailableFrame(targetIdx) {
    if (frames[targetIdx]?.complete && frames[targetIdx].naturalWidth > 0) {
      return frames[targetIdx];
    }
    for (let offset = 1; offset < FRAME_COUNT; offset++) {
      const back = targetIdx - offset;
      if (back >= 0 && frames[back]?.complete && frames[back].naturalWidth > 0) {
        return frames[back];
      }
      const fwd = targetIdx + offset;
      if (fwd < FRAME_COUNT && frames[fwd]?.complete && frames[fwd].naturalWidth > 0) {
        return frames[fwd];
      }
    }
    return null;
  }

  function drawFrame(targetIdx) {
    const img = findBestAvailableFrame(targetIdx);
    if (!img) return;
    const cw = window.innerWidth;
    const ch = window.innerHeight;
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;

    // object-fit: cover scaling math (zero black bars, zero stretch)
    const scale = Math.max(cw / iw, ch / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = (cw - dw) / 2;
    const dy = (ch - dh) / 2;

    ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = "#07070B";
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(img, dx, dy, dw, dh);
    lastDrawnIndex = targetIdx;
  }

  function updateKineticTypography(progress) {
    // Scroll cue fades out quickly
    if (heroScrollCue) {
      heroScrollCue.style.opacity = String(Math.max(0, 1 - progress * 6));
    }

    // Stage 1: 0.0 -> 0.28 visible, fades out by 0.36
    if (heroStage1) {
      const o = progress < 0.22 ? 1 : Math.max(0, 1 - (progress - 0.22) / 0.14);
      const y = Math.min(1, progress / 0.36) * -28;
      heroStage1.style.opacity = String(o);
      heroStage1.style.transform = `translate3d(0, ${y}px, 0)`;
    }

    // Stage 2: fades in 0.36 -> 0.48, holds -> 0.68, fades out -> 0.78
    if (heroStage2) {
      let o = 0;
      if (progress >= 0.36 && progress < 0.48) {
        o = (progress - 0.36) / 0.12;
      } else if (progress >= 0.48 && progress <= 0.68) {
        o = 1;
      } else if (progress > 0.68 && progress <= 0.78) {
        o = 1 - (progress - 0.68) / 0.1;
      }
      const y = progress < 0.48 ? (1 - o) * 22 : (1 - o) * -22;
      heroStage2.style.opacity = String(Math.max(0, Math.min(1, o)));
      heroStage2.style.transform = `translate3d(0, ${y}px, 0)`;
    }

    // Stage 3 CTA: fades in near frame 045-050 (progress >= 0.80)
    if (heroStage3) {
      const o = progress < 0.8 ? 0 : Math.min(1, (progress - 0.8) / 0.12);
      const y = (1 - o) * 24;
      heroStage3.style.opacity = String(o);
      heroStage3.style.transform = `translate3d(0, ${y}px, 0)`;
      heroStage3.style.pointerEvents = o > 0.35 ? "auto" : "none";
    }
  }

  function onScroll() {
    if (rafId !== null) return;
    rafId = requestAnimationFrame(() => {
      rafId = null;
      const rect = heroSection.getBoundingClientRect();
      const maxScroll = Math.max(1, heroSection.offsetHeight - window.innerHeight);
      const scrolled = Math.max(0, Math.min(maxScroll, -rect.top));
      const progress = scrolled / maxScroll;

      const targetFrame = Math.min(
        FRAME_COUNT - 1,
        Math.max(0, Math.floor(progress * (FRAME_COUNT - 1)))
      );
      currentFrameIndex = targetFrame;
      if (targetFrame !== lastDrawnIndex) {
        drawFrame(targetFrame);
      }
      updateKineticTypography(progress);
    });
  }

  // Preload all 50 PNG frames
  for (let i = 0; i < FRAME_COUNT; i++) {
    const img = new Image();
    img.decoding = "async";
    img.src = framePath(i);
    img.onload = () => {
      if (i === 0 && lastDrawnIndex === -1) {
        drawFrame(0);
      } else if (i === currentFrameIndex) {
        drawFrame(currentFrameIndex);
      }
    };
    frames[i] = img;
  }

  resizeCanvas();
  onScroll();
  window.addEventListener("resize", resizeCanvas, { passive: true });
  window.addEventListener("scroll", onScroll, { passive: true });

  startBuildingBtn?.addEventListener("click", () => {
    workspace?.scrollIntoView({ behavior: "smooth", block: "start" });
    setTimeout(() => manualInput?.focus({ preventScroll: true }), 650);
  });
}

/* =========================================================
   2. WORKSPACE CHROME VISIBILITY & CODE DRAWER
   ========================================================= */
function initWorkspaceChrome() {
  if (!workspace || !workspaceHeader || !commandDockWrapper) return;

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        const visible = entry.isIntersecting;
        workspaceHeader.classList.toggle("chrome-visible", visible);
        commandDockWrapper.classList.toggle("chrome-visible", visible);
      });
    },
    { threshold: 0.25 }
  );

  observer.observe(workspace);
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
  if (event.key === "Escape" && codePane?.classList.contains("open")) {
    setCodeDrawerOpen(false);
  }
});

/* =========================================================
   3. EXISTING APP LOGIC (ALL IDS & HOOKS PRESERVED)
   ========================================================= */
function loadSavedSession() {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE);
    if (!raw) return { html: "", output: "", interactionId: null };
    const parsed = JSON.parse(raw);
    return {
      html: typeof parsed.html === "string" ? parsed.html : "",
      output: typeof parsed.output === "string" ? parsed.output : "",
      interactionId: typeof parsed.interactionId === "string" ? parsed.interactionId : null
    };
  } catch {
    return { html: "", output: "", interactionId: null };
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
  history.push({ ...snapshot });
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

function renderOutput() {
  const hasHtml = Boolean(currentState.html && currentState.html.trim());
  const codeText = hasHtml ? currentState.html : currentState.output;
  const hasCode = Boolean(codeText && codeText.trim());

  if (hasHtml) {
    previewFrame.srcdoc = currentState.html;
    previewFrame.hidden = false;
    emptyState.hidden = true;
  } else {
    previewFrame.removeAttribute("srcdoc");
    previewFrame.hidden = true;
    emptyState.hidden = false;
  }

  outputCode.textContent = hasCode
    ? codeText
    : "<!-- Generated HTML will appear here... -->";

  undoBtn.disabled = history.length === 0;
  redoBtn.disabled = redoStack.length === 0;
  exportBtn.disabled = !hasHtml;
  if (copyCodeBtn) copyCodeBtn.disabled = !hasCode;
  persistSession();
}

function performUndo() {
  if (history.length === 0) return false;
  redoStack.push({ ...currentState });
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
  currentState = { html: "", output: "", interactionId: null };
  manualInput.value = "";
  renderOutput();
  logMessage("Cleared output & started a fresh session.");
  setStatus(isListening ? "Listening…" : "Cleared session", isListening ? "listening" : "default");
}

function performExport() {
  if (!currentState.html) {
    logMessage("Nothing to export yet.", true);
    setStatus("Nothing to export yet", "error");
    return false;
  }
  downloadHtmlFile(currentState.html, "exported-page.html");
  logMessage("Exported exported-page.html");
  setStatus("Exported exported-page.html");
  return true;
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

async function sendPromptToGemini(rawText, { clearInputOnSuccess = false } = {}) {
  const message = String(rawText || "").trim();
  if (!message) return;

  if (!hasServerKey && !getClientApiKey()) {
    const errMsg = "Set GEMINI_API_KEY in the server environment (.env) to generate.";
    setStatus(errMsg, "error");
    logMessage(errMsg, true);
    return;
  }

  activeAbortController = new AbortController();
  setGeneratingState(true);
  setStatus(`Building: "${message}"…`, "default", { persist: true });
  logMessage(`Prompt: "${message}"`);

  try {
    const headers = { "Content-Type": "application/json" };
    const clientKey = getClientApiKey();
    if (clientKey) {
      headers["X-Gemini-Api-Key"] = clientKey;
    }

    const res = await fetch("/api/chat", {
      method: "POST",
      headers,
      signal: activeAbortController.signal,
      body: JSON.stringify({
        message,
        previousInteractionId: currentState.interactionId
      })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }

    pushHistory(currentState);
    redoStack.length = 0;

    const nextHtml = typeof data.html === "string" && data.html.trim() ? data.html : "";
    const preservedHtml = nextHtml || currentState.html;

    currentState = {
      html: preservedHtml,
      output: data.output || "",
      interactionId: data.interactionId || currentState.interactionId
    };

    renderOutput();
    if (clearInputOnSuccess) {
      manualInput.value = "";
    }

    if (nextHtml) {
      logMessage("Updated webpage preview & HTML code.");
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

function enqueuePrompt(rawText, options = {}) {
  const text = String(rawText || "").trim();
  if (!text) return;
  requestQueue = requestQueue.then(() => sendPromptToGemini(text, options));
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
  const codeToCopy = currentState.html || currentState.output;
  if (!codeToCopy) return;
  try {
    await navigator.clipboard.writeText(codeToCopy);
    const prev = copyCodeBtn.textContent;
    copyCodeBtn.textContent = "Copied!";
    setStatus("Copied HTML to clipboard");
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

// Empty-state quick-start prompt chips
promptChips.forEach((chip) => {
  chip.addEventListener("click", () => {
    const promptText = chip.getAttribute("data-prompt") || chip.textContent?.trim();
    if (!promptText) return;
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

// Initialize
initHeroScrollAnimation();
initWorkspaceChrome();
renderOutput();
setStatus("Idle — tap mic or describe a UI");
checkServerHealth();
