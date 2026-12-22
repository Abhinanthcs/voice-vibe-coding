/**
 * Trigger a client-side download for a single HTML document (legacy helper preserved).
 * @param {string} htmlContent
 * @param {string} [filename="exported-page.html"]
 */
export function downloadHtmlFile(htmlContent, filename = "exported-page.html") {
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

const TOKENS_CSS = `/* Vocal Canvas Design Tokens */
:root {
  --bg-void: #07070B;
  --surface-glass: rgba(7, 7, 11, 0.60);
  --surface-glass-strong: rgba(7, 7, 11, 0.85);
  --border-subtle: rgba(246, 243, 234, 0.10);
  --border-strong: rgba(246, 243, 234, 0.18);

  --accent-volt: #D9FF00;
  --accent-vermilion: #FF3B30;
  --ink-ivory: #F6F3EA;
  --ink-muted: rgba(246, 243, 234, 0.65);

  --font-sans: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
  --font-display: "Space Grotesk", "Inter", system-ui, sans-serif;
  --font-mono: "JetBrains Mono", "Cascadia Code", Consolas, monospace;

  --radius-md: 12px;
  --radius-lg: 18px;
  --radius-pill: 9999px;
}
`;

const MAIN_CSS = `/* Vocal Canvas Shared Multi-Page Styles */
*,
*::before,
*::after {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

html,
body {
  display: block;
  width: 100%;
  min-height: 100%;
  overflow-x: clip;
  background-color: var(--bg-void);
  color: var(--ink-ivory);
  font-family: var(--font-sans);
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
}

a {
  color: inherit;
  text-decoration: none;
}

.arch-grid {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 0;
  background-image:
    linear-gradient(to right, rgba(246, 243, 234, 0.04) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(246, 243, 234, 0.02) 1px, transparent 1px);
  background-size: 96px 100%, 100% 96px;
}

.ambient-glow {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 0;
  background: radial-gradient(
    ellipse 65% 48% at 50% 15%,
    rgba(217, 255, 0, 0.10) 0%,
    rgba(255, 59, 48, 0.05) 45%,
    transparent 76%
  );
}

.site-header {
  position: sticky;
  top: 0;
  z-index: 40;
  width: 100%;
  background: rgba(7, 7, 11, 0.60);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  border-bottom: 1px solid var(--border-subtle);
}

.nav-inner {
  max-width: 1152px;
  margin: 0 auto;
  padding: 0 1.25rem;
  height: 60px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: 0.6rem;
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 0.95rem;
  letter-spacing: -0.01em;
}

.brand-dot {
  width: 9px;
  height: 9px;
  border-radius: 9999px;
  background: var(--accent-volt);
  box-shadow: 0 0 12px rgba(217, 255, 0, 0.65);
}

.nav-links {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.nav-link {
  padding: 0.45rem 0.85rem;
  border-radius: var(--radius-pill);
  font-size: 0.82rem;
  font-weight: 500;
  color: var(--ink-muted);
  border: 1px solid transparent;
  transition: color 0.18s ease, border-color 0.18s ease, background 0.18s ease;
}

.nav-link:hover {
  color: var(--ink-ivory);
  border-color: var(--border-subtle);
}

.nav-link.active {
  color: var(--bg-void);
  background: var(--accent-volt);
  font-weight: 600;
}

.menu-toggle {
  display: none;
  min-width: 40px;
  min-height: 40px;
  border-radius: 10px;
  border: 1px solid var(--border-subtle);
  background: var(--surface-glass);
  color: var(--ink-ivory);
  font-family: var(--font-mono);
  font-size: 0.78rem;
  cursor: pointer;
}

.page-shell {
  position: relative;
  z-index: 1;
  max-width: 1152px;
  margin: 0 auto;
  padding: 3rem 1.25rem 5rem;
}

.eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.42rem 0.85rem;
  border-radius: var(--radius-pill);
  background: var(--surface-glass);
  backdrop-filter: blur(18px);
  border: 1px solid var(--border-subtle);
  font-family: var(--font-mono);
  font-size: 0.68rem;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: var(--ink-ivory);
}

.live-dot {
  width: 7px;
  height: 7px;
  border-radius: 9999px;
  background: var(--accent-vermilion);
  box-shadow: 0 0 10px rgba(255, 59, 48, 0.75);
}

.hero-title {
  margin-top: 1.5rem;
  font-family: var(--font-display);
  font-size: clamp(2.4rem, 6vw, 4.75rem);
  font-weight: 600;
  line-height: 1.02;
  letter-spacing: -0.03em;
}

.accent {
  color: var(--accent-volt);
}

.lead {
  margin-top: 1.15rem;
  max-width: 60ch;
  color: var(--ink-muted);
  font-size: clamp(0.95rem, 1.5vw, 1.12rem);
}

.btn-row {
  margin-top: 1.75rem;
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
}

.btn-primary,
.btn-ghost {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0.7rem 1.45rem;
  border-radius: var(--radius-pill);
  font-size: 0.88rem;
  font-weight: 600;
  transition: transform 0.16s ease, filter 0.16s ease, border-color 0.16s ease;
}

.btn-primary {
  background: var(--accent-volt);
  color: var(--bg-void);
}

.btn-primary:hover {
  filter: brightness(1.06);
  transform: translateY(-1px);
}

.btn-ghost {
  background: var(--surface-glass);
  border: 1px solid var(--border-strong);
  color: var(--ink-ivory);
}

.btn-ghost:hover {
  border-color: var(--accent-volt);
  color: var(--accent-volt);
}

.grid-3 {
  margin-top: 2.75rem;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1rem;
}

.glass-card {
  background: var(--surface-glass);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  padding: 1.35rem;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.card-kicker {
  font-family: var(--font-mono);
  font-size: 0.68rem;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: var(--accent-volt);
}

.card-title {
  font-family: var(--font-display);
  font-size: 1.1rem;
  font-weight: 600;
}

.card-copy {
  font-size: 0.88rem;
  color: var(--ink-muted);
}

.code-block {
  margin-top: 1rem;
  padding: 1.1rem;
  border-radius: var(--radius-md);
  background: rgba(7, 7, 11, 0.85);
  border: 1px solid var(--border-subtle);
  font-family: var(--font-mono);
  font-size: 0.78rem;
  overflow-x: auto;
  color: var(--ink-ivory);
}

.site-footer {
  position: relative;
  z-index: 1;
  border-top: 1px solid var(--border-subtle);
  padding: 1.5rem 1.25rem;
  text-align: center;
  font-family: var(--font-mono);
  font-size: 0.72rem;
  color: var(--ink-muted);
}

@media (max-width: 768px) {
  .grid-3 {
    grid-template-columns: 1fr;
  }

  .menu-toggle {
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .nav-links {
    display: none;
    position: absolute;
    top: 60px;
    left: 0;
    right: 0;
    padding: 0.75rem 1.25rem 1rem;
    flex-direction: column;
    align-items: stretch;
    background: rgba(7, 7, 11, 0.96);
    border-bottom: 1px solid var(--border-subtle);
  }

  .nav-links.open {
    display: flex;
  }
}

@media (prefers-reduced-motion: reduce) {
  * {
    animation: none !important;
    transition: none !important;
  }
}
`;

const SHARED_APP_JS = `/* Vocal Canvas Exported Site Navigation & Helpers */
(function () {
  const toggle = document.querySelector("[data-menu-toggle]");
  const nav = document.querySelector("[data-nav-links]");

  if (toggle && nav) {
    toggle.addEventListener("click", () => {
      const open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", String(open));
    });
  }

  // Highlight active route based on current pathname
  const currentPath = window.location.pathname.replace(/\\\\/g, "/");
  document.querySelectorAll(".nav-link").forEach((link) => {
    const route = link.getAttribute("data-route") || "";
    if (!route) return;
    const isHome =
      route === "home" &&
      (currentPath.endsWith("/public/index.html") ||
        currentPath.endsWith("/index.html") &&
          !currentPath.includes("/studio/") &&
          !currentPath.includes("/components/") &&
          !currentPath.includes("/docs/"));
    const isSub = route !== "home" && currentPath.includes("/" + route + "/");
    if (isHome || isSub) {
      link.classList.add("active");
    }
  });
})();
`;

function renderNav({ depthPrefix, activeRoute }) {
  const homeHref = depthPrefix === "" ? "index.html" : `${depthPrefix}index.html`;
  const studioHref = `${depthPrefix}studio/index.html`;
  const componentsHref = `${depthPrefix}components/index.html`;
  const docsHref = `${depthPrefix}docs/index.html`;
  const cls = (route) => (route === activeRoute ? "nav-link active" : "nav-link");

  return `<header class="site-header">
  <div class="nav-inner">
    <a class="brand" href="${homeHref}">
      <span class="brand-dot" aria-hidden="true"></span>
      <span>Vocal Canvas</span>
    </a>
    <button class="menu-toggle" type="button" data-menu-toggle aria-expanded="false" aria-label="Toggle navigation">MENU</button>
    <nav class="nav-links" data-nav-links aria-label="Primary navigation">
      <a class="${cls("home")}" data-route="home" href="${homeHref}">Home</a>
      <a class="${cls("studio")}" data-route="studio" href="${studioHref}">Studio</a>
      <a class="${cls("components")}" data-route="components" href="${componentsHref}">Components</a>
      <a class="${cls("docs")}" data-route="docs" href="${docsHref}">Docs</a>
    </nav>
  </div>
</header>`;
}

function wrapExportPage({ title, depthPrefix, activeRoute, bodyHtml }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} — Vocal Canvas</title>
  <link rel="stylesheet" href="${depthPrefix}styles/tokens.css" />
  <link rel="stylesheet" href="${depthPrefix}styles/main.css" />
</head>
<body>
  <div class="arch-grid" aria-hidden="true"></div>
  <div class="ambient-glow" aria-hidden="true"></div>
  ${renderNav({ depthPrefix, activeRoute })}
  <main class="page-shell">
    ${bodyHtml}
  </main>
  <footer class="site-footer">
    Exported from Vocal Canvas &middot; Multi-page static bundle
  </footer>
  <script src="${depthPrefix}scripts/app.js"></script>
</body>
</html>
`;
}

function ensureViewportAndRelativeLinks(rawHtml, depthPrefix = "") {
  const html = String(rawHtml || "").trim();
  if (!html) return "";

  let updated = html;
  if (!/<meta[^>]+name=["']viewport["']/i.test(updated)) {
    const metaTag = '<meta name="viewport" content="width=device-width, initial-scale=1.0" />';
    if (/<head[^>]*>/i.test(updated)) {
      updated = updated.replace(/<head[^>]*>/i, (m) => `${m}\n  ${metaTag}`);
    } else {
      updated = `<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8" />\n  ${metaTag}\n</head>\n<body>\n${updated}\n</body>\n</html>`;
    }
  }

  const assetTags =
    `<link rel="stylesheet" href="${depthPrefix}styles/tokens.css" />\n  ` +
    `<link rel="stylesheet" href="${depthPrefix}styles/main.css" />`;
  if (!updated.includes("styles/tokens.css")) {
    if (/<\/head>/i.test(updated)) {
      updated = updated.replace(/<\/head>/i, `  ${assetTags}\n</head>`);
    }
  }

  if (!updated.includes("scripts/app.js")) {
    const scriptTag = `<script src="${depthPrefix}scripts/app.js"></script>`;
    if (/<\/body>/i.test(updated)) {
      updated = updated.replace(/<\/body>/i, `  ${scriptTag}\n</body>`);
    }
  }

  return updated;
}

/**
 * Build the complete multi-page project file map under public/.../
 * @param {string} [generatedHtml=""]
 * @returns {Record<string, string>}
 */
export function buildProjectFiles(generatedHtml = "") {
  const hasGenerated = Boolean(generatedHtml && generatedHtml.trim());

  const homeHtml = wrapExportPage({
    title: "Home",
    depthPrefix: "",
    activeRoute: "home",
    bodyHtml: `
    <span class="eyebrow"><span class="live-dot" aria-hidden="true"></span> SONIC ARCHITECTURE // MULTI-PAGE</span>
    <h1 class="hero-title">Speak a layout.<br />Ship <span class="accent">the canvas.</span></h1>
    <p class="lead">
      A responsive multi-page site bundle structured under <code>public/.../</code> with shared design tokens, relative navigation, and zero build step.
    </p>
    <div class="btn-row">
      <a class="btn-primary" href="studio/index.html">Open Studio Preview &rarr;</a>
      <a class="btn-ghost" href="components/index.html">Explore Components</a>
    </div>
    <section class="grid-3" aria-label="Architecture overview">
      <article class="glass-card">
        <span class="card-kicker">01 / TOKENS</span>
        <h2 class="card-title">Shared Visual System</h2>
        <p class="card-copy">Every page links to <code>styles/tokens.css</code> and <code>styles/main.css</code> for unified #07070B, #D9FF00, #FF3B30, and #F6F3EA styling.</p>
      </article>
      <article class="glass-card">
        <span class="card-kicker">02 / ROUTING</span>
        <h2 class="card-title">Real Multi-Page Routes</h2>
        <p class="card-copy">Working sibling links connect Home, Studio, Components, and Docs via relative <code>../&lt;page&gt;/index.html</code> paths.</p>
      </article>
      <article class="glass-card">
        <span class="card-kicker">03 / EXPORT</span>
        <h2 class="card-title">Portable ZIP Bundle</h2>
        <p class="card-copy">Unzip and open any HTML file locally or deploy the <code>public/</code> folder directly to any static host.</p>
      </article>
    </section>`
  });

  const studioHtml = hasGenerated
    ? ensureViewportAndRelativeLinks(generatedHtml, "../")
    : wrapExportPage({
        title: "Studio",
        depthPrefix: "../",
        activeRoute: "studio",
        bodyHtml: `
    <span class="eyebrow"><span class="live-dot" aria-hidden="true"></span> STUDIO // GENERATED OUTPUT</span>
    <h1 class="hero-title">Live <span class="accent">Studio</span> Canvas</h1>
    <p class="lead">
      When you generate a UI inside Vocal Canvas, your full HTML/CSS/JS output is exported here inside <code>public/studio/index.html</code>.
    </p>
    <div class="btn-row">
      <a class="btn-primary" href="../index.html">&larr; Back to Home</a>
      <a class="btn-ghost" href="../docs/index.html">Read Export Docs</a>
    </div>`
      });

  const componentsHtml = wrapExportPage({
    title: "Components",
    depthPrefix: "../",
    activeRoute: "components",
    bodyHtml: `
    <span class="eyebrow"><span class="live-dot" aria-hidden="true"></span> SYSTEM // COMPONENTS</span>
    <h1 class="hero-title">Design <span class="accent">Primitives</span></h1>
    <p class="lead">Core palette tokens and glassmorphic surfaces shared across all routes.</p>
    <section class="grid-3">
      <article class="glass-card">
        <span class="card-kicker">#07070B</span>
        <h2 class="card-title">Void Black Base</h2>
        <p class="card-copy">Deep background paired with translucent <code>rgba(7,7,11,0.60)</code> frosted panels.</p>
      </article>
      <article class="glass-card">
        <span class="card-kicker">#D9FF00</span>
        <h2 class="card-title">Acid-Volt Lime</h2>
        <p class="card-copy">Primary accent for CTAs, active routes, focus rings, and highlighted typography.</p>
      </article>
      <article class="glass-card">
        <span class="card-kicker">#FF3B30</span>
        <h2 class="card-title">Vermilion Red</h2>
        <p class="card-copy">Reserved exclusively for live recording indicators and destructive states.</p>
      </article>
    </section>
    <div class="btn-row">
      <a class="btn-ghost" href="../studio/index.html">Go to Studio</a>
      <a class="btn-ghost" href="../docs/index.html">Go to Docs</a>
    </div>`
  });

  const docsHtml = wrapExportPage({
    title: "Docs",
    depthPrefix: "../",
    activeRoute: "docs",
    bodyHtml: `
    <span class="eyebrow"><span class="live-dot" aria-hidden="true"></span> GUIDE // STRUCTURE</span>
    <h1 class="hero-title">Folder <span class="accent">Architecture</span></h1>
    <p class="lead">Every exported archive preserves these exact relative paths for local viewing or static hosting.</p>
    <pre class="code-block">public/
├── index.html
├── styles/
│   ├── tokens.css
│   └── main.css
├── scripts/
│   └── app.js
├── studio/
│   └── index.html
├── components/
│   └── index.html
└── docs/
    └── index.html</pre>
    <div class="btn-row">
      <a class="btn-primary" href="../index.html">Return Home</a>
      <a class="btn-ghost" href="../components/index.html">View Components</a>
    </div>`
  });

  return {
    "public/index.html": homeHtml,
    "public/styles/tokens.css": TOKENS_CSS,
    "public/styles/main.css": MAIN_CSS,
    "public/scripts/app.js": SHARED_APP_JS,
    "public/studio/index.html": studioHtml,
    "public/components/index.html": componentsHtml,
    "public/docs/index.html": docsHtml
  };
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
 * Package the multi-page project structure into <website-name>.zip using JSZip.
 * @param {string} [generatedHtml=""]
 * @param {string} [zipName]
 * @returns {Promise<{ fileCount: number, zipName: string }>}
 */
export async function exportProjectZip(generatedHtml = "", zipName) {
  const JSZipLib = window.JSZip;
  if (!JSZipLib) {
    throw new Error("JSZip library not loaded. Check internet connection for jsDelivr CDN.");
  }

  const resolvedZipName = zipName || `${deriveSiteSlug(generatedHtml)}.zip`;
  const zip = new JSZipLib();
  const files = buildProjectFiles(generatedHtml);
  const paths = Object.keys(files);

  for (const filePath of paths) {
    zip.file(filePath, files[filePath]);
  }

  const blob = await zip.generateAsync({ type: "blob" });
  triggerBlobDownload(blob, resolvedZipName);
  return { fileCount: paths.length, zipName: resolvedZipName };
}
