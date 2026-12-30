/**
 * Real-Time A/B Theme & Style Remix helpers for Vocal Canvas.
 * Swaps CSS variables and <style data-vc-remix="true"> tokens across all pages
 * in currentState.pages without regenerating HTML layout.
 */

const REMIX_STYLE_ATTR = "data-vc-remix";
const REMIX_FONT_ATTR = "data-vc-remix-font";
const MAX_CSS_CONTEXT_CHARS = 14000;

/**
 * Remove any previously applied remix <style> and Google Font <link> tags from HTML.
 * @param {string} html
 * @returns {string}
 */
export function stripRemixFromHtml(html) {
  return String(html || "")
    .replace(
      new RegExp(`<style\\b[^>]*\\b${REMIX_STYLE_ATTR}\\b[^>]*>[\\s\\S]*?<\\/style>\\s*`, "gi"),
      ""
    )
    .replace(
      new RegExp(`<link\\b[^>]*\\b${REMIX_FONT_ATTR}\\b[^>]*\\/?>\\s*`, "gi"),
      ""
    );
}

/**
 * Build a Google Fonts stylesheet URL from a list of font family names.
 * @param {string[]} [googleFonts=[]]
 * @returns {string}
 */
export function buildGoogleFontsUrl(googleFonts = []) {
  if (!Array.isArray(googleFonts) || googleFonts.length === 0) return "";
  const families = googleFonts
    .map((name) => String(name || "").trim().replace(/[^a-zA-Z0-9 +\-]/g, ""))
    .filter(Boolean)
    .slice(0, 3)
    .map((name) => `family=${encodeURIComponent(name)}:wght@400;500;600;700`);
  if (families.length === 0) return "";
  return `https://fonts.googleapis.com/css2?${families.join("&")}&display=swap`;
}

/**
 * Extract existing CSS variables and stylesheet blocks across pages so the
 * backend can generate targeted token overrides without resending full HTML.
 * @param {Record<string, string> | string} pagesOrHtml
 * @returns {string}
 */
export function extractCssContext(pagesOrHtml) {
  const pages =
    pagesOrHtml && typeof pagesOrHtml === "object"
      ? pagesOrHtml
      : { "index.html": String(pagesOrHtml || "") };

  const collectedStyles = [];
  const seen = new Set();

  for (const rawHtml of Object.values(pages)) {
    const cleanHtml = stripRemixFromHtml(rawHtml);
    const matches = cleanHtml.matchAll(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi);
    for (const match of matches) {
      const attrs = match[1] || "";
      if (/data-vc-inspector/i.test(attrs)) continue;
      const css = (match[2] || "").trim();
      if (!css || seen.has(css)) continue;
      seen.add(css);
      collectedStyles.push(css);
    }
  }

  let joined = collectedStyles.join("\n\n").trim();
  if (joined.length > MAX_CSS_CONTEXT_CHARS) {
    // Prioritize :root custom property blocks if truncating.
    const rootBlocks = joined.match(/:root\s*\{[\s\S]*?\}/gi) || [];
    const header = rootBlocks.join("\n").slice(0, 4000);
    const remainingBudget = Math.max(0, MAX_CSS_CONTEXT_CHARS - header.length - 40);
    joined = header
      ? `${header}\n\n${joined.slice(0, remainingBudget)}`
      : joined.slice(0, MAX_CSS_CONTEXT_CHARS);
  }
  return joined;
}

/**
 * Inject or replace a remix preset's <style> and Google Fonts <link> in an HTML document.
 * Passing null/undefined strips any active remix block cleanly.
 * @param {string} html
 * @param {{ css?: string, googleFonts?: string[], name?: string, id?: string } | null} preset
 * @returns {string}
 */
export function applyRemixPresetToHtml(html, preset) {
  const base = stripRemixFromHtml(html);
  if (!preset || !preset.css || !String(preset.css).trim()) {
    return base;
  }

  const fontsUrl = buildGoogleFontsUrl(preset.googleFonts || []);
  const fontLinkTag = fontsUrl
    ? `<link ${REMIX_FONT_ATTR}="true" rel="stylesheet" href="${fontsUrl}" />\n`
    : "";
  const safeId = String(preset.id || "custom").replace(/[^a-z0-9_-]/gi, "");
  const styleTag = `<style id="__vc_remix_style" ${REMIX_STYLE_ATTR}="${safeId}">\n${String(preset.css).trim()}\n</style>\n`;
  const injection = `${fontLinkTag}${styleTag}`;

  if (/<\/head>/i.test(base)) {
    return base.replace(/<\/head>/i, `${injection}</head>`);
  }
  if (/<body\b[^>]*>/i.test(base)) {
    return base.replace(/<body\b[^>]*>/i, (m) => `<head>\n${injection}</head>\n${m}`);
  }
  return `${injection}${base}`;
}

/**
 * Apply (or strip) a remix preset across every page in a multi-page site map.
 * @param {Record<string, string>} pages
 * @param {{ css?: string, googleFonts?: string[], name?: string, id?: string } | null} preset
 * @returns {Record<string, string>}
 */
export function applyRemixToAllPages(pages, preset) {
  const next = {};
  if (!pages || typeof pages !== "object") return next;
  for (const [pageName, pageHtml] of Object.entries(pages)) {
    if (typeof pageHtml !== "string" || !pageHtml.trim()) continue;
    next[pageName] = applyRemixPresetToHtml(pageHtml, preset);
  }
  return next;
}

/**
 * Detect natural voice commands for the Style Remix Wheel.
 * Examples:
 * - "remix style" -> { vibe: "" }
 * - "try a cyberpunk vibe" -> { vibe: "cyberpunk" }
 * - "try brutalist style" -> { vibe: "brutalist" }
 * - "remix to apple minimal vibe" -> { vibe: "apple minimal" }
 * - "switch theme to editorial light" -> { vibe: "editorial light" }
 *
 * @param {string} rawTranscript
 * @returns {{ action: "remix", vibe: string } | { action: "reset" } | null}
 */
export function detectRemixVoiceCommand(rawTranscript) {
  const text = String(rawTranscript || "")
    .trim()
    .toLowerCase()
    .replace(/[.,!?]+$/g, "")
    .trim();
  if (!text) return null;

  if (
    text === "reset style" ||
    text === "reset theme" ||
    text === "original style" ||
    text === "original theme"
  ) {
    return { action: "reset" };
  }

  if (
    text === "remix" ||
    text === "remix style" ||
    text === "remix styles" ||
    text === "remix theme" ||
    text === "remix themes" ||
    text === "remix the style" ||
    text === "remix the theme" ||
    text === "shuffle style" ||
    text === "shuffle theme"
  ) {
    return { action: "remix", vibe: "" };
  }

  const patterns = [
    /^(?:try|use|apply|test|show)(?:\s+a|\s+an|\s+the)?\s+(.+?)\s+(?:vibe|theme|style|aesthetic|look)$/,
    /^(?:remix|restyle|shuffle)(?:\s+to|\s+into|\s+with|\s+as)?(?:\s+a|\s+an|\s+the)?\s+(.+?)(?:\s+(?:vibe|theme|style|aesthetic|look))?$/,
    /^(?:switch|change)(?:\s+the)?\s+(?:theme|style)\s+(?:to|into)(?:\s+a|\s+an|\s+the)?\s+(.+)$/,
    /^(?:give it|make it look)(?:\s+like)?(?:\s+a|\s+an|\s+the)?\s+(.+?)\s+(?:vibe|theme|style|aesthetic)$/
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[1]) {
      const vibe = match[1].trim();
      if (vibe && vibe.length <= 80) {
        return { action: "remix", vibe };
      }
    }
  }

  return null;
}
