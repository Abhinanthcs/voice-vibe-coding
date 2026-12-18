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

const API_KEY_STORAGE = "gemini_api_key";
const SESSION_STORAGE = "voice_site_builder_session_v1";
const VOICE_BATCH_DELAY_MS = 950;
const MAX_HISTORY_ITEMS = 25;

let isListening = false;
let isGenerating = false;
let hasServerKey = false;
let activeAbortController = null;
let requestQueue = Promise.resolve();

let voiceBuffer = [];
let voiceBatchTimer = null;

let currentState = loadSavedSession();
const history = [];
const redoStack = [];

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
  const li = document.createElement("li");
  li.textContent = msg;
  if (isError) li.classList.add("log-error");
  logEl.prepend(li);
  while (logEl.children.length > 40) {
    logEl.removeChild(logEl.lastElementChild);
  }
}

function setStatus(text, mode = "default") {
  statusEl.textContent = text;
  statusEl.classList.toggle("listening", mode === "listening" || (mode === "default" && isListening));
  statusEl.classList.toggle("error", mode === "error");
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
  setStatus(isListening ? "Listening..." : "Reverted", isListening ? "listening" : "default");
  return true;
}

function performRedo() {
  if (redoStack.length === 0) return false;
  pushHistory(currentState);
  currentState = redoStack.pop();
  renderOutput();
  logMessage("Restored next version.");
  setStatus(isListening ? "Listening..." : "Restored", isListening ? "listening" : "default");
  return true;
}

function performClear() {
  if (currentState.html || currentState.output || currentState.interactionId) {
    pushHistory(currentState);
    redoStack.length = 0;
  }
  currentState = { html: "", output: "", interactionId: null };
  manualInput.value = "";
  renderOutput();
  logMessage("Cleared output & started a fresh session.");
  setStatus(isListening ? "Listening..." : "Cleared", isListening ? "listening" : "default");
}

function performExport() {
  if (!currentState.html) {
    logMessage("Nothing to export yet.", true);
    return false;
  }
  downloadHtmlFile(currentState.html, "exported-page.html");
  logMessage("Exported exported-page.html");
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
    if (data.model) {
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
    const errMsg = "Enter a Gemini API key in the sidebar or set GEMINI_API_KEY.";
    setStatus(errMsg, "error");
    logMessage(errMsg, true);
    return;
  }

  activeAbortController = new AbortController();
  setGeneratingState(true);
  setStatus(`Conjuring: "${message}"...`);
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

    setStatus(isListening ? "Listening..." : "Ready", isListening ? "listening" : "default");
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      setStatus(isListening ? "Listening... (request cancelled)" : "Request cancelled");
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
  setStatus(`Heard: "${voiceBuffer.join(" ")}"...`, "listening");

  if (voiceBatchTimer !== null) {
    clearTimeout(voiceBatchTimer);
  }
  voiceBatchTimer = setTimeout(flushVoiceBuffer, VOICE_BATCH_DELAY_MS);
}

const speech = createSpeechController({
  lang: langSelect?.value || "en-US",
  onStatus: (text) => {
    if (!isGenerating) {
      const mode = isListening ? "listening" : statusEl.classList.contains("error") ? "error" : "default";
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
    startBtn.disabled = listening;
    stopBtn.disabled = !listening;
    if (!listening) {
      flushVoiceBuffer();
    }
    if (!isGenerating && !hasError) {
      setStatus(
        listening ? "Listening..." : "Idle — click Start Mic",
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
clearBtn.addEventListener("click", () => performClear());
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
    setTimeout(() => {
      copyCodeBtn.textContent = prev;
    }, 1500);
  } catch {
    logMessage("Clipboard copy failed — copy manually from the Code pane.", true);
  }
});

tabButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    const view = btn.dataset.view || "split";
    tabButtons.forEach((other) => {
      const active = other === btn;
      other.classList.toggle("active", active);
      other.setAttribute("aria-selected", String(active));
    });
    outputWorkspace.className = `output-workspace view-${view}`;
  });
});

viewportButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    const viewport = btn.dataset.viewport || "desktop";
    viewportButtons.forEach((other) => other.classList.toggle("active", other === btn));
    previewPane.dataset.viewport = viewport;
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

renderOutput();
checkServerHealth();
