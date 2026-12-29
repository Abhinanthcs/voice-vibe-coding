/**
 * Click-to-edit element inspector and targeted DOM patcher for #previewFrame.
 *
 * The preview iframe is sandboxed without allow-same-origin, so we inject a
 * lightweight inspector script strictly into previewFrame.srcdoc (never saved
 * to currentState.html, never exported, and never shown in the code drawer).
 * All parent <-> iframe communication goes over window.postMessage.
 */

const INSPECTOR_ATTR = "data-vc-inspector";
const MAX_OUTER_HTML_CHARS = 12000;
const MAX_TEXT_PREVIEW_CHARS = 64;

const INSPECTOR_SCRIPT = String.raw`<style ${INSPECTOR_ATTR}="style">
  #__vc_hover_box, #__vc_select_box {
    position: fixed;
    pointer-events: none;
    z-index: 2147483647;
    box-sizing: border-box;
    display: none;
    border-radius: 3px;
    transition: top 60ms ease-out, left 60ms ease-out, width 60ms ease-out, height 60ms ease-out;
  }
  #__vc_hover_box {
    border: 1.5px dashed #D9FF00;
    background: rgba(217, 255, 0, 0.08);
  }
  #__vc_select_box {
    border: 2px solid #D9FF00;
    background: rgba(217, 255, 0, 0.05);
    box-shadow: 0 0 0 1px rgba(7, 7, 11, 0.8), 0 0 18px rgba(217, 255, 0, 0.25);
  }
  .__vc_badge {
    position: absolute;
    top: -22px;
    left: -2px;
    padding: 2px 7px;
    border-radius: 4px;
    background: #07070B;
    color: #D9FF00;
    border: 1px solid rgba(217, 255, 0, 0.65);
    font-family: "JetBrains Mono", Consolas, monospace;
    font-size: 10px;
    font-weight: 600;
    line-height: 1.3;
    white-space: nowrap;
    max-width: 240px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  html.__vc_inspect_active, html.__vc_inspect_active * {
    cursor: crosshair !important;
  }
</style>
<script ${INSPECTOR_ATTR}="script">
(function () {
  if (window.__vcInspectorLoaded) return;
  window.__vcInspectorLoaded = true;

  var ATTR = "data-vc-inspector";
  var inspectEnabled = false;
  var hoveredEl = null;
  var selectedEl = null;

  var hoverBox = document.createElement("div");
  hoverBox.id = "__vc_hover_box";
  hoverBox.setAttribute(ATTR, "overlay");
  var hoverBadge = document.createElement("span");
  hoverBadge.className = "__vc_badge";
  hoverBox.appendChild(hoverBadge);

  var selectBox = document.createElement("div");
  selectBox.id = "__vc_select_box";
  selectBox.setAttribute(ATTR, "overlay");
  var selectBadge = document.createElement("span");
  selectBadge.className = "__vc_badge";
  selectBox.appendChild(selectBadge);

  function ensureOverlays() {
    if (!document.body) return;
    if (!hoverBox.parentNode) document.body.appendChild(hoverBox);
    if (!selectBox.parentNode) document.body.appendChild(selectBox);
  }

  function isInspectorNode(node) {
    if (!node || node.nodeType !== 1) return true;
    if (node.hasAttribute(ATTR)) return true;
    if (node.closest && node.closest("[" + ATTR + "]")) return true;
    return false;
  }

  function getCleanChildren(el) {
    var result = [];
    for (var i = 0; i < el.children.length; i++) {
      var child = el.children[i];
      if (!child.hasAttribute(ATTR)) result.push(child);
    }
    return result;
  }

  function getElementPath(el) {
    var path = [];
    var curr = el;
    while (curr && curr !== document.body && curr !== document.documentElement) {
      var parent = curr.parentElement;
      if (!parent) break;
      var siblings = getCleanChildren(parent);
      var idx = siblings.indexOf(curr);
      if (idx === -1) return null;
      path.unshift(idx);
      curr = parent;
    }
    return path;
  }

  function resolveElementByPath(path) {
    if (!Array.isArray(path) || !document.body) return null;
    var curr = document.body;
    for (var i = 0; i < path.length; i++) {
      var siblings = getCleanChildren(curr);
      curr = siblings[path[i]] || null;
      if (!curr) return null;
    }
    return curr;
  }

  function cssEscape(value) {
    if (window.CSS && window.CSS.escape) return window.CSS.escape(value);
    return String(value).replace(/([^\w-])/g, "\\$1");
  }

  function buildSelector(el) {
    if (!el || el === document.body) return "body";
    if (el.id && !el.id.startsWith("__vc_")) return "#" + cssEscape(el.id);
    var parts = [];
    var curr = el;
    while (curr && curr !== document.body && curr.nodeType === 1) {
      var tag = curr.tagName.toLowerCase();
      if (curr.id && !curr.id.startsWith("__vc_")) {
        parts.unshift("#" + cssEscape(curr.id));
        break;
      }
      var parent = curr.parentElement;
      if (parent) {
        var sameTag = getCleanChildren(parent).filter(function (c) {
          return c.tagName === curr.tagName;
        });
        if (sameTag.length > 1) {
          tag += ":nth-of-type(" + (sameTag.indexOf(curr) + 1) + ")";
        }
      }
      parts.unshift(tag);
      curr = parent;
    }
    return parts.join(" > ");
  }

  function shortLabel(el) {
    var label = el.tagName.toLowerCase();
    if (el.id && !el.id.startsWith("__vc_")) {
      label += "#" + el.id;
    } else if (typeof el.className === "string" && el.className.trim()) {
      var cls = el.className.trim().split(/\s+/).slice(0, 2).join(".");
      if (cls) label += "." + cls;
    }
    return label;
  }

  function positionBox(box, badge, el) {
    if (!el || !el.isConnected) {
      box.style.display = "none";
      return;
    }
    ensureOverlays();
    var rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      box.style.display = "none";
      return;
    }
    box.style.display = "block";
    box.style.top = rect.top + "px";
    box.style.left = rect.left + "px";
    box.style.width = rect.width + "px";
    box.style.height = rect.height + "px";
    badge.textContent = "<" + shortLabel(el) + ">";
    badge.style.top = rect.top < 26 ? "4px" : "-22px";
  }

  function describeElement(el) {
    var cs = window.getComputedStyle(el);
    var outer = el.outerHTML || "";
    if (outer.length > ${MAX_OUTER_HTML_CHARS}) {
      outer = outer.slice(0, ${MAX_OUTER_HTML_CHARS});
    }
    var text = (el.textContent || "").replace(/\s+/g, " ").trim();
    if (text.length > ${MAX_TEXT_PREVIEW_CHARS}) {
      text = text.slice(0, ${MAX_TEXT_PREVIEW_CHARS}) + "…";
    }
    return {
      tag: el.tagName.toLowerCase(),
      id: el.id || "",
      className: typeof el.className === "string" ? el.className.trim() : "",
      selector: buildSelector(el),
      path: getElementPath(el),
      textPreview: text,
      outerHTML: outer,
      computedStyle: {
        color: cs.color,
        backgroundColor: cs.backgroundColor,
        fontFamily: cs.fontFamily,
        fontSize: cs.fontSize,
        fontWeight: cs.fontWeight,
        padding: cs.padding,
        margin: cs.margin,
        borderRadius: cs.borderRadius,
        textAlign: cs.textAlign
      }
    };
  }

  function sanitizeMarkup(html) {
    var tpl = document.createElement("template");
    tpl.innerHTML = html;
    tpl.content.querySelectorAll("script").forEach(function (s) { s.remove(); });
    tpl.content.querySelectorAll("*").forEach(function (node) {
      Array.prototype.slice.call(node.attributes).forEach(function (attr) {
        var name = attr.name.toLowerCase();
        if (name.indexOf("on") === 0) node.removeAttribute(attr.name);
        if ((name === "href" || name === "src") && /^\s*javascript:/i.test(attr.value)) {
          node.removeAttribute(attr.name);
        }
      });
    });
    return tpl.content;
  }

  function ensureGoogleFont(fontName) {
    if (!fontName) return;
    var clean = String(fontName).trim();
    if (!clean) return;
    var existing = document.head && document.head.querySelector('link[data-vc-font="' + clean + '"]');
    if (existing) return;
    var link = document.createElement("link");
    link.rel = "stylesheet";
    link.setAttribute("data-vc-font", clean);
    link.href = "https://fonts.googleapis.com/css2?family=" +
      encodeURIComponent(clean).replace(/%20/g, "+") +
      ":wght@300;400;500;600;700;800&display=swap";
    (document.head || document.documentElement).appendChild(link);
  }

  function applyPatchLive(target, patch) {
    var el = (target && target.path ? resolveElementByPath(target.path) : null) ||
      (target && target.selector ? document.querySelector(target.selector) : null) ||
      selectedEl;
    if (!el || !patch) return false;

    if (patch.googleFont) {
      ensureGoogleFont(patch.googleFont);
    }

    if (patch.outerHTML) {
      var frag = sanitizeMarkup(patch.outerHTML);
      var replacement = frag.firstElementChild;
      if (replacement && el.parentNode) {
        el.parentNode.replaceChild(replacement, el);
        el = replacement;
      }
    } else {
      if (patch.innerHTML) {
        var innerFrag = sanitizeMarkup(patch.innerHTML);
        el.innerHTML = "";
        el.appendChild(innerFrag);
      } else if (typeof patch.textContent === "string") {
        el.textContent = patch.textContent;
      }
    }

    if (patch.attributes && typeof patch.attributes === "object") {
      Object.keys(patch.attributes).forEach(function (name) {
        var lower = name.toLowerCase();
        var val = String(patch.attributes[name]);
        if (lower.indexOf("on") === 0) return;
        if ((lower === "href" || lower === "src") && /^\s*javascript:/i.test(val)) return;
        el.setAttribute(name, val);
      });
    }

    if (Array.isArray(patch.removeAttributes)) {
      patch.removeAttributes.forEach(function (name) {
        el.removeAttribute(String(name));
      });
    }

    if (patch.styles && typeof patch.styles === "object") {
      Object.keys(patch.styles).forEach(function (prop) {
        var val = String(patch.styles[prop]);
        if (prop.indexOf("-") !== -1) {
          el.style.setProperty(prop, val);
        } else {
          el.style[prop] = val;
        }
      });
    }

    selectedEl = el;
    positionBox(selectBox, selectBadge, selectedEl);
    window.parent.postMessage({
      type: "vc:element-selected",
      payload: describeElement(selectedEl)
    }, "*");
    return true;
  }

  function setInspect(enabled) {
    inspectEnabled = Boolean(enabled);
    document.documentElement.classList.toggle("__vc_inspect_active", inspectEnabled);
    if (!inspectEnabled) {
      hoveredEl = null;
      hoverBox.style.display = "none";
    }
  }

  function clearSelection() {
    selectedEl = null;
    selectBox.style.display = "none";
  }

  document.addEventListener("mousemove", function (e) {
    if (!inspectEnabled) return;
    var target = e.target;
    if (!target || isInspectorNode(target) || target === document.documentElement) {
      hoverBox.style.display = "none";
      hoveredEl = null;
      return;
    }
    if (target === hoveredEl) return;
    hoveredEl = target;
    positionBox(hoverBox, hoverBadge, target);
  }, true);

  document.addEventListener("click", function (e) {
    var target = e.target;
    if (!target || isInspectorNode(target) || target === document.documentElement) return;
    if (!inspectEnabled) {
      var link = target.closest ? target.closest("a[href]") : null;
      if (link) {
        var href = String(link.getAttribute("href") || "").trim();
        if (
          href &&
          !href.startsWith("#") &&
          !/^(?:https?:|mailto:|tel:|javascript:|data:|blob:|\/\/)/i.test(href)
        ) {
          var cleanHref = href.split("#")[0].split("?")[0].replace(/^\.\//, "").replace(/^\/+/, "");
          if (!cleanHref || /\.html?$/i.test(cleanHref)) {
            e.preventDefault();
            window.parent.postMessage({
              type: "vc:navigate-page",
              href: cleanHref || "index.html"
            }, "*");
          }
        }
      }
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    selectedEl = target;
    hoverBox.style.display = "none";
    positionBox(selectBox, selectBadge, selectedEl);
    window.parent.postMessage({
      type: "vc:element-selected",
      payload: describeElement(selectedEl)
    }, "*");
  }, true);

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && (inspectEnabled || selectedEl)) {
      setInspect(false);
      clearSelection();
      window.parent.postMessage({ type: "vc:inspect-exit" }, "*");
    }
  }, true);

  window.addEventListener("scroll", function () {
    if (hoveredEl && inspectEnabled) positionBox(hoverBox, hoverBadge, hoveredEl);
    if (selectedEl) positionBox(selectBox, selectBadge, selectedEl);
  }, true);

  window.addEventListener("resize", function () {
    if (hoveredEl && inspectEnabled) positionBox(hoverBox, hoverBadge, hoveredEl);
    if (selectedEl) positionBox(selectBox, selectBadge, selectedEl);
  });

  window.addEventListener("message", function (e) {
    var data = e.data;
    if (!data || typeof data !== "object") return;
    if (data.type === "vc:set-inspect") {
      setInspect(data.enabled);
    } else if (data.type === "vc:clear-selection") {
      clearSelection();
    } else if (data.type === "vc:apply-patch") {
      applyPatchLive(data.target, data.patch);
    }
  });
})();
</script>`;

/**
 * Inject the click-to-edit inspector bridge into HTML for previewFrame.srcdoc only.
 * @param {string} rawHtml
 * @returns {string}
 */
export function injectInspectorIntoHtml(rawHtml) {
  const html = String(rawHtml || "");
  if (!html.trim()) return "";
  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, () => `${INSPECTOR_SCRIPT}\n</body>`);
  }
  if (/<\/html>/i.test(html)) {
    return html.replace(/<\/html>/i, () => `${INSPECTOR_SCRIPT}\n</html>`);
  }
  return `${html}\n${INSPECTOR_SCRIPT}`;
}

function getCleanChildren(el) {
  return Array.from(el.children).filter((child) => !child.hasAttribute(INSPECTOR_ATTR));
}

function resolveElementInDoc(doc, target) {
  if (!doc || !doc.body || !target) return null;
  if (Array.isArray(target.path)) {
    let curr = doc.body;
    for (const index of target.path) {
      const siblings = getCleanChildren(curr);
      curr = siblings[index] || null;
      if (!curr) break;
    }
    if (curr) return curr;
  }
  if (target.selector) {
    try {
      return doc.querySelector(target.selector);
    } catch {
      return null;
    }
  }
  return null;
}

function sanitizeFragment(doc, html) {
  const tpl = doc.createElement("template");
  tpl.innerHTML = html;
  tpl.content.querySelectorAll("script").forEach((s) => s.remove());
  tpl.content.querySelectorAll("*").forEach((node) => {
    for (const attr of Array.from(node.attributes)) {
      const lower = attr.name.toLowerCase();
      if (lower.startsWith("on")) node.removeAttribute(attr.name);
      if ((lower === "href" || lower === "src") && /^\s*javascript:/i.test(attr.value)) {
        node.removeAttribute(attr.name);
      }
    }
  });
  return tpl.content;
}

function ensureGoogleFontInDoc(doc, fontName) {
  const clean = String(fontName || "").trim();
  if (!clean) return;
  const head = doc.head || doc.documentElement;
  if (!head) return;
  const selector = `link[data-vc-font="${clean.replace(/"/g, '\\"')}"]`;
  if (head.querySelector(selector)) return;
  const link = doc.createElement("link");
  link.rel = "stylesheet";
  link.setAttribute("data-vc-font", clean);
  link.href =
    "https://fonts.googleapis.com/css2?family=" +
    encodeURIComponent(clean).replace(/%20/g, "+") +
    ":wght@300;400;500;600;700;800&display=swap";
  head.appendChild(link);
}

/**
 * Apply a targeted element edit patch to the canonical HTML source string
 * so undo/redo, code drawer, persistence, and ZIP export stay in sync without
 * regenerating the entire document.
 *
 * @param {string} rawHtml
 * @param {{ path?: number[], selector?: string }} target
 * @param {object} patch
 * @returns {string}
 */
export function applyPatchToHtmlString(rawHtml, target, patch) {
  const html = String(rawHtml || "");
  if (!html.trim() || !target || !patch) return html;

  const hasDoctype = /^\s*<!doctype\s+html[^>]*>/i.test(html);
  const doctypeMatch = hasDoctype ? html.match(/^\s*(<!doctype\s+html[^>]*>)/i)?.[1] || "<!DOCTYPE html>" : "";

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");
  let el = resolveElementInDoc(doc, target);
  if (!el) return html;

  if (patch.googleFont) {
    ensureGoogleFontInDoc(doc, patch.googleFont);
  }

  if (patch.outerHTML) {
    const frag = sanitizeFragment(doc, patch.outerHTML);
    const replacement = frag.firstElementChild;
    if (replacement && el.parentNode) {
      el.parentNode.replaceChild(replacement, el);
      el = replacement;
    }
  } else if (patch.innerHTML) {
    const innerFrag = sanitizeFragment(doc, patch.innerHTML);
    el.innerHTML = "";
    el.appendChild(innerFrag);
  } else if (typeof patch.textContent === "string") {
    el.textContent = patch.textContent;
  }

  if (patch.attributes && typeof patch.attributes === "object") {
    for (const [name, rawVal] of Object.entries(patch.attributes)) {
      const lower = name.toLowerCase();
      const val = String(rawVal);
      if (lower.startsWith("on")) continue;
      if ((lower === "href" || lower === "src") && /^\s*javascript:/i.test(val)) continue;
      el.setAttribute(name, val);
    }
  }

  if (Array.isArray(patch.removeAttributes)) {
    for (const name of patch.removeAttributes) {
      el.removeAttribute(String(name));
    }
  }

  if (patch.styles && typeof patch.styles === "object") {
    for (const [prop, rawVal] of Object.entries(patch.styles)) {
      const val = String(rawVal);
      if (prop.includes("-")) {
        el.style.setProperty(prop, val);
      } else {
        el.style[prop] = val;
      }
    }
  }

  // Ensure no inspector nodes ever leak into the saved document.
  doc.querySelectorAll(`[${INSPECTOR_ATTR}]`).forEach((node) => node.remove());
  doc.documentElement.classList.remove("__vc_inspect_active");

  const serialized = doc.documentElement.outerHTML;
  return hasDoctype ? `${doctypeMatch}\n${serialized}` : serialized;
}

/**
 * Format a compact display label for a selected element (e.g. "<h1#hero-title>").
 * @param {{ tag?: string, id?: string, className?: string } | null} elementInfo
 * @returns {string}
 */
export function formatElementLabel(elementInfo) {
  if (!elementInfo || !elementInfo.tag) return "<element>";
  let label = elementInfo.tag;
  if (elementInfo.id) {
    label += `#${elementInfo.id}`;
  } else if (elementInfo.className) {
    const firstClasses = elementInfo.className.trim().split(/\s+/).slice(0, 2).join(".");
    if (firstClasses) label += `.${firstClasses}`;
  }
  return `<${label}>`;
}
