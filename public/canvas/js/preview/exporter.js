/**
 * Export helpers for Vocal Canvas.
 * Packages the user's actual generated website (index.html + extracted styles.css
 * and script.js when present) without injecting Vocal Canvas's own theme files.
 */

/**
 * Trigger a client-side download for a single HTML document.
 * @param {string} htmlContent
 * @param {string} [filename="index.html"]
 */
export function downloadHtmlFile(htmlContent, filename = "index.html") {
  const blob = new Blob([htmlContent], { type: "text/html;charset=utf-8" });
  triggerBlobDownload(blob, filename);
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Remove any preview-only inspector markup or attributes if ever present.
 * @param {string} html
 * @returns {string}
 */
function stripInspectorArtifacts(html) {
  return String(html || "")
    .replace(/<style[^>]*\bdata-vc-inspector\b[^>]*>[\s\S]*?<\/style>\s*/gi, "")
    .replace(/<script[^>]*\bdata-vc-inspector\b[^>]*>[\s\S]*?<\/script>\s*/gi, "")
    .replace(/\s*__vc_inspect_active\b/g, "");
}

/**
 * Ensure the HTML document includes a responsive viewport meta tag.
 * @param {string} html
 * @returns {string}
 */
function ensureViewportMeta(html) {
  if (/<meta[^>]+name=["']viewport["']/i.test(html)) {
    return html;
  }
  const metaTag = '<meta name="viewport" content="width=device-width, initial-scale=1.0" />';
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, (m) => `${m}\n  ${metaTag}`);
  }
  return `<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8" />\n  ${metaTag}\n</head>\n<body>\n${html}\n</body>\n</html>`;
}

function hasSrcAttribute(attrString) {
  return /\bsrc\s*=/i.test(attrString);
}

function getTypeAttribute(attrString) {
  const match = attrString.match(/\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
  return (match?.[1] ?? match?.[2] ?? match?.[3] ?? "").trim().toLowerCase();
}

/**
 * Extract inline CSS and body JavaScript from a generated HTML document while
 * keeping external CDN tags, Tailwind <style type="text/tailwindcss"> blocks,
 * JSON/module scripts, and <head> inline config scripts (like tailwind.config)
 * untouched in index.html.
 *
 * @param {string} rawHtml
 * @returns {{ html: string, css: string, js: string }}
 */
function splitGeneratedDocument(rawHtml) {
  let html = ensureViewportMeta(stripInspectorArtifacts(rawHtml).trim());
  const cssParts = [];
  const jsParts = [];

  // 1. Extract standard inline <style> blocks into styles.css
  html = html.replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi, (fullMatch, attrs, content) => {
    const type = getTypeAttribute(attrs);
    if (type && type !== "text/css") {
      return fullMatch;
    }
    const trimmed = content.trim();
    if (trimmed) {
      cssParts.push(trimmed);
    }
    return "";
  });

  // 2. Extract inline classic <script> blocks inside <body> into script.js
  // (Leaving <head> scripts intact so e.g. tailwind.config runs in exact order.)
  const headEndMatch = html.match(/<\/head>/i);
  if (headEndMatch && headEndMatch.index !== undefined) {
    const splitIndex = headEndMatch.index + headEndMatch[0].length;
    const headSection = html.slice(0, splitIndex);
    let bodySection = html.slice(splitIndex);

    bodySection = bodySection.replace(
      /<script\b([^>]*)>([\s\S]*?)<\/script>/gi,
      (fullMatch, attrs, content) => {
        if (hasSrcAttribute(attrs)) return fullMatch;
        const type = getTypeAttribute(attrs);
        if (type && type !== "text/javascript" && type !== "application/javascript") {
          return fullMatch;
        }
        const trimmed = content.trim();
        if (trimmed) {
          jsParts.push(trimmed);
        }
        return "";
      }
    );

    html = headSection + bodySection;
  }

  // Collapse excessive blank lines left after extraction
  html = html.replace(/\n{3,}/g, "\n\n");

  const css = cssParts.join("\n\n").trim();
  const js = jsParts.join("\n\n").trim();

  if (css) {
    const linkTag = '  <link rel="stylesheet" href="styles.css" />';
    if (/<\/head>/i.test(html)) {
      html = html.replace(/<\/head>/i, `${linkTag}\n</head>`);
    } else {
      html = `${linkTag}\n${html}`;
    }
  }

  if (js) {
    const scriptTag = '  <script src="script.js"></script>';
    if (/<\/body>/i.test(html)) {
      html = html.replace(/<\/body>/i, `${scriptTag}\n</body>`);
    } else {
      html = `${html}\n${scriptTag}`;
    }
  }

  return { html: `${html.trim()}\n`, css: css ? `${css}\n` : "", js: js ? `${js}\n` : "" };
}

/**
 * Build the exported project file map containing the user's actual generated website.
 * Accepts either a single HTML string or a multi-page map ({ "index.html": "...", "about.html": "..." }).
 * @param {string | Record<string, string>} [generatedInput=""]
 * @returns {Record<string, string>}
 */
export function buildProjectFiles(generatedInput = "") {
  if (generatedInput && typeof generatedInput === "object") {
    const pageEntries = Object.entries(generatedInput).filter(
      ([name, content]) => typeof name === "string" && name.trim() && typeof content === "string" && content.trim()
    );
    if (pageEntries.length === 0) {
      return {};
    }
    if (pageEntries.length === 1 && pageEntries[0][0].toLowerCase() === "index.html") {
      return buildProjectFiles(pageEntries[0][1]);
    }

    const files = {};
    for (const [pageName, pageHtml] of pageEntries) {
      files[pageName] = `${ensureViewportMeta(stripInspectorArtifacts(pageHtml).trim())}\n`;
    }

    const primaryHtml = generatedInput["index.html"] || pageEntries[0][1];
    const siteTitle = deriveSiteSlug(primaryHtml);
    const fileList = Object.keys(files)
      .map((f) => `- \`${f}\``)
      .join("\n");
    files["README.md"] = `# ${siteTitle}\n\nGenerated with Vocal Canvas.\n\n## Pages & Files\n${fileList}\n\n## Run Locally\nOpen \`index.html\` in your browser or serve this folder with any static web server.\n`;
    return files;
  }

  const raw = String(generatedInput || "").trim();
  if (!raw) {
    return {};
  }

  const { html, css, js } = splitGeneratedDocument(raw);
  const files = {
    "index.html": html
  };

  if (css) {
    files["styles.css"] = css;
  }
  if (js) {
    files["script.js"] = js;
  }

  const siteTitle = deriveSiteSlug(raw);
  const fileList = Object.keys(files)
    .map((f) => `- \`${f}\``)
    .join("\n");
  files["README.md"] = `# ${siteTitle}\n\nGenerated with Vocal Canvas.\n\n## Files\n${fileList}\n\n## Run Locally\nOpen \`index.html\` in your browser or serve this folder with any static web server.\n`;

  return files;
}

/**
 * Derive a clean slug filename from the generated HTML's <title> or first <h1>.
 * Falls back to "vocal-canvas-site" when no meaningful name is found.
 * @param {string} [htmlContent=""]
 * @returns {string}
 */
export function deriveSiteSlug(htmlContent = "") {
  const html = String(htmlContent || "");
  if (!html.trim()) return "vocal-canvas-site";

  let rawName = "";
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch) {
    rawName = titleMatch[1].replace(/<[^>]+>/g, "").trim();
  }

  // Ignore generic default titles and try the first <h1>
  if (!rawName || /^(generated page|document|untitled|index)$/i.test(rawName)) {
    const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    if (h1Match) {
      rawName = h1Match[1].replace(/<[^>]+>/g, "").trim();
    }
  }

  const slug = rawName
    .toLowerCase()
    .replace(/&[a-z0-9#]+;/gi, " ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);

  return slug || "vocal-canvas-site";
}

/**
 * Package the generated website files into <website-name>.zip using JSZip.
 * @param {string | Record<string, string>} [generatedInput=""]
 * @param {string} [zipName]
 * @returns {Promise<{ fileCount: number, zipName: string }>}
 */
export async function exportProjectZip(generatedInput = "", zipName) {
  const files = buildProjectFiles(generatedInput);
  const paths = Object.keys(files);
  if (paths.length === 0) {
    throw new Error("Generate a website first before exporting.");
  }

  const JSZipLib = window.JSZip;
  if (!JSZipLib) {
    throw new Error("JSZip library not loaded. Check internet connection for jsDelivr CDN.");
  }

  const primaryHtml =
    generatedInput && typeof generatedInput === "object"
      ? generatedInput["index.html"] || Object.values(generatedInput)[0] || ""
      : String(generatedInput || "");
  const resolvedZipName = zipName || `${deriveSiteSlug(primaryHtml)}.zip`;
  const zip = new JSZipLib();

  for (const filePath of paths) {
    zip.file(filePath, files[filePath]);
  }

  const blob = await zip.generateAsync({ type: "blob" });
  triggerBlobDownload(blob, resolvedZipName);
  return { fileCount: paths.length, zipName: resolvedZipName };
}
