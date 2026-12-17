const FATAL_ERRORS = new Set([
  "not-allowed",
  "service-not-allowed",
  "audio-capture",
  "language-not-supported"
]);

function describeSpeechError(errorCode) {
  switch (errorCode) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone permission blocked. Allow mic access in your browser site settings and Windows Privacy > Microphone.";
    case "audio-capture":
      return "No working microphone found. Check your active input device in Windows and browser settings.";
    case "network":
      return "Speech service network error. Chrome/Edge Web Speech API needs internet access (Brave blocks this service).";
    case "language-not-supported":
      return "Selected speech language is not supported by this browser.";
    case "aborted":
      return "Microphone capture was aborted.";
    default:
      return `Mic error: ${errorCode}`;
  }
}

/**
 * Create a resilient Web Speech API controller with diagnostics and restart backoff.
 */
export function createSpeechController({
  lang = "en-US",
  onStatus,
  onInterim,
  onFinal,
  onListeningChange,
  onError
}) {
  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!SpeechRecognition) {
    const unsupportedMsg = window.isSecureContext
      ? "SpeechRecognition is not supported in this browser (use Chrome or Edge)."
      : "SpeechRecognition requires http://127.0.0.1:8000, http://localhost:8000, or HTTPS.";
    onError?.(unsupportedMsg);
    onStatus?.(unsupportedMsg);
    return null;
  }

  const recognition = new SpeechRecognition();
  recognition.lang = lang;
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  let isListening = false;
  let sessionActive = false; // true from recognition.start() until onend
  let manualStop = false;
  let restartTimer = null;
  let consecutiveErrors = 0;
  let audioStarted = false;
  let pendingInterim = "";
  let lastErrorMsg = "";
  const MAX_TRANSIENT_ERRORS = 3;
  const RESTART_DELAY_MS = 250;

  function clearRestartTimer() {
    if (restartTimer !== null) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }
  }

  function setListening(active, { hasError = false } = {}) {
    isListening = active;
    if (!active) {
      clearRestartTimer();
    }
    onListeningChange?.(active, { hasError });
  }

  function beginSession() {
    recognition.start();
    sessionActive = true;
  }

  function failStart(err) {
    const msg = `Mic start failed: ${err?.message || err}`;
    lastErrorMsg = msg;
    onError?.(msg);
    onStatus?.(msg);
    setListening(false, { hasError: true });
  }

  recognition.onstart = () => {
    // Stop was pressed while the browser was still starting up.
    if (!isListening) {
      recognition.stop();
      return;
    }
    // Do not reset consecutiveErrors here: this also runs on every automatic restart.
    audioStarted = false;
    lastErrorMsg = "";
    onStatus?.("Listening... starting microphone");
    onListeningChange?.(true, { hasError: false });
  };

  recognition.onaudiostart = () => {
    audioStarted = true;
    onStatus?.("Mic active — speak now...");
  };

  recognition.onspeechstart = () => {
    onStatus?.("Hearing speech...");
  };

  recognition.onnomatch = () => {
    onStatus?.("Could not match speech — try speaking clearly.");
  };

  recognition.onerror = (event) => {
    if (event.error === "no-speech") {
      onStatus?.(
        audioStarted
          ? "Mic active — no speech detected yet"
          : "Waiting for mic audio — check your selected input device"
      );
      return;
    }

    // Errors from a session the user already stopped are not worth reporting.
    if (!isListening) return;

    const msg = describeSpeechError(event.error);
    lastErrorMsg = msg;

    if (FATAL_ERRORS.has(event.error)) {
      onError?.(msg);
      onStatus?.(msg);
      setListening(false, { hasError: true });
      return;
    }

    consecutiveErrors += 1;
    onStatus?.(msg);

    if (consecutiveErrors >= MAX_TRANSIENT_ERRORS) {
      const stopMsg = `${msg} (stopped after ${MAX_TRANSIENT_ERRORS} attempts)`;
      lastErrorMsg = stopMsg;
      onError?.(stopMsg);
      setListening(false, { hasError: true });
    }
  };

  recognition.onend = () => {
    sessionActive = false;

    if (manualStop && pendingInterim) {
      const leftover = pendingInterim;
      pendingInterim = "";
      onFinal?.(leftover);
    }

    if (!isListening) {
      onListeningChange?.(false, { hasError: Boolean(lastErrorMsg) });
      if (!lastErrorMsg) {
        onStatus?.("Mic stopped");
      }
      return;
    }

    clearRestartTimer();
    // Wait longer after each consecutive error.
    restartTimer = setTimeout(() => {
      restartTimer = null;
      if (!isListening) return;
      try {
        beginSession();
      } catch (err) {
        failStart(err);
      }
    }, RESTART_DELAY_MS * 2 ** consecutiveErrors);
  };

  recognition.onresult = (event) => {
    consecutiveErrors = 0;
    lastErrorMsg = "";
    let interimText = "";

    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      const transcript = result[0]?.transcript || "";
      if (result.isFinal) {
        pendingInterim = "";
        onStatus?.("Mic active — speak now...");
        if (transcript.trim()) {
          onFinal?.(transcript.trim());
        }
      } else {
        interimText += transcript;
      }
    }

    pendingInterim = interimText.trim();
    if (pendingInterim) {
      onInterim?.(pendingInterim);
    }
  };

  return {
    start() {
      if (isListening) return;
      consecutiveErrors = 0;
      manualStop = false;
      pendingInterim = "";
      lastErrorMsg = "";
      setListening(true, { hasError: false });
      // If the previous session is still closing, onend will restart it.
      if (sessionActive) return;
      try {
        beginSession();
      } catch (err) {
        failStart(err);
      }
    },
    stop() {
      if (!isListening) return;
      manualStop = true;
      setListening(false, { hasError: false });
      try {
        recognition.stop();
      } catch {
        // Ignore if recognition already ended
      }
    },
    setLang(nextLang) {
      if (!nextLang || recognition.lang === nextLang) return;
      recognition.lang = nextLang;
      if (isListening) {
        try {
          recognition.stop();
        } catch {
          // Will restart cleanly via onend
        }
      }
    }
  };
}
