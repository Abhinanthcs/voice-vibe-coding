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
  html.__vc_reorder_active, html.__vc_reorder_active * {
    cursor: grab !important;
    user-select: none !important;
    -webkit-user-select: none !important;
  }
  html.__vc_reorder_dragging, html.__vc_reorder_dragging * {
    cursor: grabbing !important;
  }
  #__vc_reorder_box {
    position: fixed;
    pointer-events: none;
    z-index: 2147483646;
    box-sizing: border-box;
    display: none;
    border-radius: 4px;
    border: 2px dashed #D9FF00;
    background: rgba(217, 255, 0, 0.06);
    box-shadow: 0 0 0 1px rgba(7, 7, 11, 0.55);
  }
  .__vc_reorder_bar {
    position: absolute;
    top: -26px;
    left: -2px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 6px;
    border-radius: 5px;
    background: #07070B;
    color: #D9FF00;
    border: 1px solid rgba(217, 255, 0, 0.75);
    font-family: "JetBrains Mono", Consolas, monospace;
    font-size: 10px;
    font-weight: 600;
    line-height: 1.3;
    white-space: nowrap;
    pointer-events: auto;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.5);
  }
  .__vc_reorder_bar button {
    all: unset;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    border-radius: 3px;
    background: rgba(217, 255, 0, 0.14);
    color: #D9FF00;
    font-size: 10px;
    cursor: pointer !important;
  }
  .__vc_reorder_bar button:hover {
    background: #D9FF00;
    color: #07070B;
  }
  #__vc_drop_line {
    position: fixed;
    pointer-events: none;
    z-index: 2147483647;
    display: none;
    background: #D9FF00;
    border-radius: 999px;
    box-shadow: 0 0 12px rgba(217, 255, 0, 0.9), 0 0 3px #07070B;
  }
  .__vc_dragging_source {
    opacity: 0.42 !important;
    outline: 2px solid #D9FF00 !important;
    outline-offset: 2px !important;
  }
  html.__vc_text_edit_active, html.__vc_text_edit_active * {
    cursor: text !important;
  }
  [data-vc-text-hover="true"] {
    outline: 1.5px dashed rgba(217, 255, 0, 0.75) !important;
    outline-offset: 2px !important;
  }
  [data-vc-text-editing="true"] {
    outline: 2px solid #D9FF00 !important;
    outline-offset: 3px !important;
    border-radius: 3px !important;
    box-shadow: 0 0 0 3px rgba(217, 255, 0, 0.16) !important;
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
  var reorderEnabled = false;
  var reorderHoveredEl = null;
  var dragSourceEl = null;
  var dragParentEl = null;
  var dragFromIndex = -1;
  var dragTargetIndex = -1;
  var dragMoved = false;
  var textEditEnabled = false;
  var textHoveredEl = null;
  var editingEl = null;
  var editingOriginalText = "";
  var editingPath = null;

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

  var reorderBox = document.createElement("div");
  reorderBox.id = "__vc_reorder_box";
  reorderBox.setAttribute(ATTR, "overlay");
  var reorderBar = document.createElement("div");
  reorderBar.className = "__vc_reorder_bar";
  reorderBar.setAttribute(ATTR, "overlay");
  var reorderLabel = document.createElement("span");
  reorderLabel.setAttribute(ATTR, "overlay");
  var reorderUpBtn = document.createElement("button");
  reorderUpBtn.type = "button";
  reorderUpBtn.title = "Move before previous sibling";
  reorderUpBtn.textContent = "↑";
  reorderUpBtn.setAttribute(ATTR, "overlay");
  var reorderDownBtn = document.createElement("button");
  reorderDownBtn.type = "button";
  reorderDownBtn.title = "Move after next sibling";
  reorderDownBtn.textContent = "↓";
  reorderDownBtn.setAttribute(ATTR, "overlay");
  reorderBar.appendChild(reorderLabel);
  reorderBar.appendChild(reorderUpBtn);
  reorderBar.appendChild(reorderDownBtn);
  reorderBox.appendChild(reorderBar);

  var dropLine = document.createElement("div");
  dropLine.id = "__vc_drop_line";
  dropLine.setAttribute(ATTR, "overlay");

  function ensureOverlays() {
    if (!document.body) return;
    if (!hoverBox.parentNode) document.body.appendChild(hoverBox);
    if (!selectBox.parentNode) document.body.appendChild(selectBox);
    if (!reorderBox.parentNode) document.body.appendChild(reorderBox);
    if (!dropLine.parentNode) document.body.appendChild(dropLine);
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

  function isReorderableCandidate(el) {
    if (!el || isInspectorNode(el)) return false;
    if (el === document.body || el === document.documentElement) return false;
    var tag = (el.tagName || "").toLowerCase();
    if (tag === "script" || tag === "style" || tag === "meta" || tag === "link" || tag === "head") return false;
    var parent = el.parentElement;
    if (!parent) return false;
    return getCleanChildren(parent).length >= 2;
  }

  function findReorderableElement(startEl) {
    var curr = startEl;
    while (curr && curr !== document.body && curr !== document.documentElement) {
      if (isReorderableCandidate(curr)) return curr;
      curr = curr.parentElement;
    }
    return null;
  }

  function positionReorderBox(el) {
    if (!el || !reorderEnabled) {
      reorderBox.style.display = "none";
      return;
    }
    ensureOverlays();
    var rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      reorderBox.style.display = "none";
      return;
    }
    reorderBox.style.display = "block";
    reorderBox.style.top = Math.max(2, rect.top) + "px";
    reorderBox.style.left = Math.max(2, rect.left) + "px";
    reorderBox.style.width = rect.width + "px";
    reorderBox.style.height = rect.height + "px";
    var topBarOffset = rect.top < 30 ? 4 : -26;
    reorderBar.style.top = topBarOffset + "px";
    var tag = (el.tagName || "").toLowerCase();
    reorderLabel.textContent = "⋮⋮ <" + tag + ">";
  }

  function performSiblingMove(parent, fromIdx, toIdx, el) {
    if (!parent || fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return false;
    var siblings = getCleanChildren(parent);
    if (fromIdx >= siblings.length || toIdx >= siblings.length) return false;
    var node = siblings[fromIdx];
    var parentPath = getElementPath(parent);
    if (parentPath === null) return false;

    if (toIdx > fromIdx) {
      var afterNode = siblings[toIdx];
      parent.insertBefore(node, afterNode ? afterNode.nextSibling : null);
    } else {
      var beforeNode = siblings[toIdx];
      parent.insertBefore(node, beforeNode || null);
    }

    window.parent.postMessage({
      type: "vc:reorder-element",
      payload: {
        parentPath: parentPath,
        fromIndex: fromIdx,
        toIndex: toIdx,
        tag: (el.tagName || "").toLowerCase()
      }
    }, "*");
    return true;
  }

  function setReorder(enabled) {
    reorderEnabled = Boolean(enabled);
    document.documentElement.classList.toggle("__vc_reorder_active", reorderEnabled);
    if (!reorderEnabled) {
      endDragCleanup();
      reorderHoveredEl = null;
      reorderBox.style.display = "none";
      dropLine.style.display = "none";
    }
  }

  var SINGLE_LINE_TEXT_TAGS = {
    h1: true, h2: true, h3: true, h4: true, h5: true, h6: true,
    a: true, button: true, span: true, label: true, li: true,
    td: true, th: true, dt: true, summary: true, strong: true, em: true
  };
  var TEXT_BLOCKED_TAGS = {
    html: true, body: true, head: true, script: true, style: true,
    meta: true, link: true, svg: true, path: true, img: true,
    input: true, textarea: true, select: true, option: true,
    iframe: true, video: true, audio: true, canvas: true
  };

  function hasDirectTextNode(el) {
    for (var i = 0; i < el.childNodes.length; i++) {
      var n = el.childNodes[i];
      if (n.nodeType === 3 && n.nodeValue && n.nodeValue.trim().length > 0) {
        return true;
      }
    }
    return false;
  }

  function findTextEditableElement(startEl) {
    var curr = startEl;
    while (curr && curr !== document.body && curr !== document.documentElement) {
      if (isInspectorNode(curr)) return null;
      var tag = (curr.tagName || "").toLowerCase();
      if (!TEXT_BLOCKED_TAGS[tag] && hasDirectTextNode(curr) && curr.children.length === 0) {
        return curr;
      }
      if (!TEXT_BLOCKED_TAGS[tag] && hasDirectTextNode(curr) && SINGLE_LINE_TEXT_TAGS[tag]) {
        return curr;
      }
      curr = curr.parentElement;
    }
    return null;
  }

  function clearTextHover() {
    if (textHoveredEl) {
      textHoveredEl.removeAttribute("data-vc-text-hover");
      textHoveredEl = null;
    }
  }

  function commitTextEdit() {
    if (!editingEl) return;
    var el = editingEl;
    var path = editingPath;
    var original = editingOriginalText;
    var nextText = el.textContent;
    editingEl = null;
    editingPath = null;
    editingOriginalText = "";
    el.removeAttribute("contenteditable");
    el.removeAttribute("data-vc-text-editing");
    if (path && nextText !== original) {
      window.parent.postMessage({
        type: "vc:text-edited",
        payload: {
          path: path,
          text: nextText,
          tag: (el.tagName || "").toLowerCase()
        }
      }, "*");
    }
  }

  function cancelTextEdit() {
    if (!editingEl) return;
    var el = editingEl;
    el.textContent = editingOriginalText;
    el.removeAttribute("contenteditable");
    el.removeAttribute("data-vc-text-editing");
    editingEl = null;
    editingPath = null;
    editingOriginalText = "";
  }

  function startTextEdit(el) {
    if (!el || el === editingEl) return;
    if (editingEl) commitTextEdit();
    var path = getElementPath(el);
    if (!path) return;
    clearTextHover();
    editingEl = el;
    editingPath = path;
    editingOriginalText = el.textContent;
    el.setAttribute("contenteditable", "plaintext-only");
    if (!el.isContentEditable) {
      el.setAttribute("contenteditable", "true");
    }
    el.setAttribute("data-vc-text-editing", "true");
    el.focus();
  }

  function setTextEdit(enabled) {
    textEditEnabled = Boolean(enabled);
    document.documentElement.classList.toggle("__vc_text_edit_active", textEditEnabled);
    if (!textEditEnabled) {
      if (editingEl) commitTextEdit();
      clearTextHover();
    }
  }

  document.addEventListener("mousemove", function (e) {
    if (!textEditEnabled || editingEl) return;
    var candidate = findTextEditableElement(e.target);
    if (!candidate) {
      clearTextHover();
      return;
    }
    if (candidate !== textHoveredEl) {
      clearTextHover();
      textHoveredEl = candidate;
      candidate.setAttribute("data-vc-text-hover", "true");
    }
  }, true);

  document.addEventListener("blur", function (e) {
    if (editingEl && e.target === editingEl) {
      commitTextEdit();
    }
  }, true);

  function endDragCleanup() {
    if (dragSourceEl) {
      dragSourceEl.classList.remove("__vc_dragging_source");
    }
    dragSourceEl = null;
    dragParentEl = null;
    dragFromIndex = -1;
    dragTargetIndex = -1;
    dragMoved = false;
    dropLine.style.display = "none";
    document.documentElement.classList.remove("__vc_reorder_dragging");
  }

  function isHorizontalContainer(parent) {
    if (!parent || !window.getComputedStyle) return false;
    var cs = window.getComputedStyle(parent);
    if (cs.display === "flex" || cs.display === "inline-flex") {
      return cs.flexDirection.indexOf("row") === 0;
    }
    if (cs.display === "grid" || cs.display === "inline-grid") {
      var cols = (cs.gridTemplateColumns || "").trim().split(/\s+/).filter(Boolean);
      return cols.length > 1;
    }
    return false;
  }

  function updateDropTarget(clientX, clientY) {
    if (!dragParentEl || !dragSourceEl) return;
    var siblings = getCleanChildren(dragParentEl);
    if (siblings.length < 2) return;

    var horizontal = isHorizontalContainer(dragParentEl);
    var bestIdx = -1;
    var bestDist = Infinity;
    var chosenRect = null;
    var insertBefore = true;

    for (var i = 0; i < siblings.length; i++) {
      var sib = siblings[i];
      if (sib === dragSourceEl) continue;
      var rect = sib.getBoundingClientRect();
      var cx = rect.left + rect.width / 2;
      var cy = rect.top + rect.height / 2;
      var dist = horizontal
        ? Math.hypot(clientX - cx, clientY - cy)
        : Math.abs(clientY - cy);
      if (dist < bestDist) {
        bestDist = dist;
        chosenRect = rect;
        if (horizontal) {
          insertBefore = clientX < cx;
          bestIdx = insertBefore ? i : i + 1;
        } else {
          insertBefore = clientY < cy;
          bestIdx = insertBefore ? i : i + 1;
        }
      }
    }

    if (!chosenRect || bestIdx < 0) {
      dropLine.style.display = "none";
      dragTargetIndex = -1;
      return;
    }

    // Convert insertion slot to final array index after removing dragFromIndex
    var finalIndex = dragFromIndex < bestIdx ? bestIdx - 1 : bestIdx;
    finalIndex = Math.max(0, Math.min(siblings.length - 1, finalIndex));
    dragTargetIndex = finalIndex;

    dropLine.style.display = "block";
    if (horizontal) {
      var lineX = insertBefore ? chosenRect.left - 2 : chosenRect.right - 2;
      dropLine.style.top = chosenRect.top + "px";
      dropLine.style.left = Math.max(0, lineX) + "px";
      dropLine.style.width = "4px";
      dropLine.style.height = Math.max(16, chosenRect.height) + "px";
    } else {
      var lineY = insertBefore ? chosenRect.top - 2 : chosenRect.bottom - 2;
      dropLine.style.top = Math.max(0, lineY) + "px";
      dropLine.style.left = chosenRect.left + "px";
      dropLine.style.width = Math.max(24, chosenRect.width) + "px";
      dropLine.style.height = "4px";
    }
  }

  reorderUpBtn.addEventListener("click", function (e) {
    e.preventDefault();
    e.stopPropagation();
    if (!reorderHoveredEl || !reorderHoveredEl.parentElement) return;
    var parent = reorderHoveredEl.parentElement;
    var idx = getCleanChildren(parent).indexOf(reorderHoveredEl);
    if (idx > 0 && performSiblingMove(parent, idx, idx - 1, reorderHoveredEl)) {
      positionReorderBox(reorderHoveredEl);
    }
  });

  reorderDownBtn.addEventListener("click", function (e) {
    e.preventDefault();
    e.stopPropagation();
    if (!reorderHoveredEl || !reorderHoveredEl.parentElement) return;
    var parent = reorderHoveredEl.parentElement;
    var siblings = getCleanChildren(parent);
    var idx = siblings.indexOf(reorderHoveredEl);
    if (idx >= 0 && idx < siblings.length - 1 && performSiblingMove(parent, idx, idx + 1, reorderHoveredEl)) {
      positionReorderBox(reorderHoveredEl);
    }
  });

  document.addEventListener("pointerdown", function (e) {
    if (!reorderEnabled || e.button !== 0) return;
    if (e.target && e.target.closest && e.target.closest(".__vc_reorder_bar")) return;
    var candidate = findReorderableElement(e.target);
    if (!candidate || !candidate.parentElement) return;

    e.preventDefault();
    e.stopPropagation();
    dragSourceEl = candidate;
    dragParentEl = candidate.parentElement;
    dragFromIndex = getCleanChildren(dragParentEl).indexOf(candidate);
    dragTargetIndex = dragFromIndex;
    dragMoved = false;
    reorderHoveredEl = candidate;
    dragSourceEl.classList.add("__vc_dragging_source");
    document.documentElement.classList.add("__vc_reorder_dragging");
    reorderBox.style.display = "none";
  }, true);

  document.addEventListener("pointermove", function (e) {
    if (!reorderEnabled) return;
    if (dragSourceEl) {
      dragMoved = true;
      updateDropTarget(e.clientX, e.clientY);
      // Gentle edge auto-scroll during drag
      if (e.clientY < 48) window.scrollBy(0, -10);
      else if (e.clientY > window.innerHeight - 48) window.scrollBy(0, 10);
      return;
    }
    var candidate = findReorderableElement(e.target);
    if (!candidate) {
      reorderHoveredEl = null;
      reorderBox.style.display = "none";
      return;
    }
    if (candidate !== reorderHoveredEl) {
      reorderHoveredEl = candidate;
      positionReorderBox(candidate);
    }
  }, true);

  document.addEventListener("pointerup", function () {
    if (!reorderEnabled || !dragSourceEl) return;
    var el = dragSourceEl;
    var parent = dragParentEl;
    var fromIdx = dragFromIndex;
    var toIdx = dragTargetIndex;
    var didMove = dragMoved && toIdx >= 0 && toIdx !== fromIdx;
    endDragCleanup();
    if (didMove) {
      performSiblingMove(parent, fromIdx, toIdx, el);
    }
    reorderHoveredEl = el;
    positionReorderBox(el);
  }, true);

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
    if (reorderEnabled) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (textEditEnabled) {
      if (editingEl && (target === editingEl || editingEl.contains(target))) {
        return;
      }
      var editable = findTextEditableElement(target);
      if (editable) {
        e.preventDefault();
        e.stopPropagation();
        startTextEdit(editable);
      } else if (editingEl) {
        commitTextEdit();
      }
      return;
    }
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
    if (textEditEnabled && editingEl) {
      var tag = (editingEl.tagName || "").toLowerCase();
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        cancelTextEdit();
        return;
      }
      if (e.key === "Enter" && !e.shiftKey && SINGLE_LINE_TEXT_TAGS[tag]) {
        e.preventDefault();
        e.stopPropagation();
        editingEl.blur();
        return;
      }
    }
    if (e.key === "Escape" && textEditEnabled) {
      setTextEdit(false);
      window.parent.postMessage({ type: "vc:text-edit-exit" }, "*");
      return;
    }
    if (e.key === "Escape" && reorderEnabled) {
      setReorder(false);
      window.parent.postMessage({ type: "vc:reorder-exit" }, "*");
      return;
    }
    if (e.key === "Escape" && (inspectEnabled || selectedEl)) {
      setInspect(false);
      clearSelection();
      window.parent.postMessage({ type: "vc:inspect-exit" }, "*");
    }
  }, true);

  window.addEventListener("scroll", function () {
    if (hoveredEl && inspectEnabled) positionBox(hoverBox, hoverBadge, hoveredEl);
    if (selectedEl) positionBox(selectBox, selectBadge, selectedEl);
    if (reorderHoveredEl && reorderEnabled && !dragSourceEl) positionReorderBox(reorderHoveredEl);
  }, true);

  window.addEventListener("resize", function () {
    if (hoveredEl && inspectEnabled) positionBox(hoverBox, hoverBadge, hoveredEl);
    if (selectedEl) positionBox(selectBox, selectBadge, selectedEl);
    if (reorderHoveredEl && reorderEnabled && !dragSourceEl) positionReorderBox(reorderHoveredEl);
  });

  function applyRemixLive(preset) {
    var existingStyle = document.getElementById("__vc_remix_style");
    var existingFont = document.querySelector("link[data-vc-remix-font]");
    if (!preset || !preset.css) {
      if (existingStyle && existingStyle.parentNode) existingStyle.parentNode.removeChild(existingStyle);
      if (existingFont && existingFont.parentNode) existingFont.parentNode.removeChild(existingFont);
      return;
    }
    var head = document.head || document.documentElement;
    if (preset.fontsUrl) {
      if (!existingFont) {
        existingFont = document.createElement("link");
        existingFont.setAttribute("data-vc-remix-font", "true");
        existingFont.rel = "stylesheet";
        head.appendChild(existingFont);
      }
      if (existingFont.getAttribute("href") !== preset.fontsUrl) {
        existingFont.setAttribute("href", preset.fontsUrl);
      }
    } else if (existingFont && existingFont.parentNode) {
      existingFont.parentNode.removeChild(existingFont);
    }
    if (!existingStyle) {
      existingStyle = document.createElement("style");
      existingStyle.id = "__vc_remix_style";
      existingStyle.setAttribute("data-vc-remix", String(preset.id || "custom"));
      head.appendChild(existingStyle);
    } else {
      existingStyle.setAttribute("data-vc-remix", String(preset.id || "custom"));
    }
    existingStyle.textContent = String(preset.css);
  }

  window.addEventListener("message", function (e) {
    var data = e.data;
    if (!data || typeof data !== "object") return;
    if (data.type === "vc:set-inspect") {
      setInspect(data.enabled);
    } else if (data.type === "vc:set-reorder") {
      setReorder(data.enabled);
    } else if (data.type === "vc:set-text-edit") {
      setTextEdit(data.enabled);
    } else if (data.type === "vc:clear-selection") {
      clearSelection();
    } else if (data.type === "vc:apply-patch") {
      applyPatchLive(data.target, data.patch);
    } else if (data.type === "vc:apply-remix") {
      applyRemixLive(data.preset || null);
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
 * Apply a drag-and-drop sibling reorder move to the canonical HTML source string
 * so undo/redo, code drawer, persistence, and ZIP export stay in sync.
 *
 * @param {string} rawHtml
 * @param {{ parentPath?: number[], fromIndex?: number, toIndex?: number }} payload
 * @returns {string}
 */
export function applyReorderToHtmlString(rawHtml, payload) {
  const html = String(rawHtml || "");
  if (!html.trim() || !payload || !Array.isArray(payload.parentPath)) return html;

  const { parentPath, fromIndex, toIndex } = payload;
  if (
    typeof fromIndex !== "number" ||
    typeof toIndex !== "number" ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex === toIndex
  ) {
    return html;
  }

  const hasDoctype = /^\s*<!doctype\s+html[^>]*>/i.test(html);
  const doctypeMatch = hasDoctype
    ? html.match(/^\s*(<!doctype\s+html[^>]*>)/i)?.[1] || "<!DOCTYPE html>"
    : "";

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");
  const parent =
    parentPath.length === 0 ? doc.body : resolveElementInDoc(doc, { path: parentPath });
  if (!parent) return html;

  const siblings = getCleanChildren(parent);
  if (fromIndex >= siblings.length || toIndex >= siblings.length) return html;

  const node = siblings[fromIndex];
  if (toIndex > fromIndex) {
    const afterNode = siblings[toIndex];
    parent.insertBefore(node, afterNode ? afterNode.nextSibling : null);
  } else {
    const beforeNode = siblings[toIndex];
    parent.insertBefore(node, beforeNode || null);
  }

  doc.querySelectorAll(`[${INSPECTOR_ATTR}]`).forEach((n) => n.remove());
  doc.documentElement.classList.remove(
    "__vc_inspect_active",
    "__vc_reorder_active",
    "__vc_reorder_dragging"
  );

  const serialized = doc.documentElement.outerHTML;
  return hasDoctype ? `${doctypeMatch}\n${serialized}` : serialized;
}

/**
 * Apply an inline text edit to the canonical HTML source string so undo/redo,
 * code drawer, persistence, and ZIP export stay in sync with zero API calls.
 *
 * @param {string} rawHtml
 * @param {{ path?: number[], text?: string }} payload
 * @returns {string}
 */
export function applyTextEditToHtmlString(rawHtml, payload) {
  const html = String(rawHtml || "");
  if (!html.trim() || !payload || !Array.isArray(payload.path) || typeof payload.text !== "string") {
    return html;
  }

  const hasDoctype = /^\s*<!doctype\s+html[^>]*>/i.test(html);
  const doctypeMatch = hasDoctype
    ? html.match(/^\s*(<!doctype\s+html[^>]*>)/i)?.[1] || "<!DOCTYPE html>"
    : "";

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");
  const el = resolveElementInDoc(doc, { path: payload.path });
  if (!el) return html;

  el.textContent = payload.text;

  doc.querySelectorAll(`[${INSPECTOR_ATTR}]`).forEach((n) => n.remove());
  doc.querySelectorAll("[data-vc-text-hover], [data-vc-text-editing]").forEach((n) => {
    n.removeAttribute("data-vc-text-hover");
    n.removeAttribute("data-vc-text-editing");
    n.removeAttribute("contenteditable");
  });
  doc.documentElement.classList.remove(
    "__vc_inspect_active",
    "__vc_reorder_active",
    "__vc_reorder_dragging",
    "__vc_text_edit_active"
  );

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
