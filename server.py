"""Local backend server for the Voice Website Builder powered by Gemini."""

from __future__ import annotations

import base64
import binascii
from collections import OrderedDict
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path, PurePosixPath
import re
import sys
import threading
from typing import Any
from urllib.parse import unquote, urlsplit

from google import genai

BASE_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = BASE_DIR / "public"
KB_PATH = BASE_DIR / "voice_website_builder_reference.json"
MODEL_ID = "gemini-3.5-flash-lite"
MAX_BODY_BYTES = 8_000_000
MAX_MESSAGE_CHARS = 20_000
MAX_INSTRUCTION_CHARS = 4_000
MAX_ELEMENT_HTML_CHARS = 16_000
MAX_CSS_CONTEXT_CHARS = 18_000
MAX_REMIX_VIBE_CHARS = 500
MAX_REMIX_CSS_CHARS = 12_000
MAX_IMAGE_BYTES = 4_500_000
ALLOWED_IMAGE_MIME_TYPES = {"image/png", "image/jpeg", "image/webp", "image/gif"}
DEFAULT_IMAGE_PROMPT = (
    "Rebuild the attached screenshot, wireframe, or rough sketch as a complete, clean, "
    "responsive HTML5 webpage with embedded CSS and JavaScript. Match the layout hierarchy, "
    "sections, typography, spacing, and visual style closely, while turning rough sketch "
    "elements into polished production-ready UI components."
)
ALLOWED_STATIC_ROOT_FILES = {"/", "/index.html", "/login.html", "/share.html"}
ALLOWED_STATIC_PREFIX = "/canvas/"
SHARE_ROUTE_PATTERN = re.compile(r"^/s/[A-Za-z0-9_-]{4,64}/?$")

_CLIENT_CACHE: OrderedDict[str, genai.Client] = OrderedDict()
_CLIENT_CACHE_LOCK = threading.Lock()
_MAX_CACHED_CLIENTS = 4


def load_env_file(env_path: Path) -> None:
    """Load simple KEY=VALUE pairs from a .env file into os.environ if unset."""
    if not env_path.is_file():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


def load_knowledge_base() -> str:
    """Read and compact the voice website builder JSON reference as UTF-8 text."""
    raw = KB_PATH.read_text(encoding="utf-8")
    try:
        return json.dumps(json.loads(raw), separators=(",", ":"))
    except json.JSONDecodeError:
        return raw


def build_system_prompt(kb: str) -> str:
    """Build the system instruction using the JSON knowledge base."""
    return (
        "You are a front-end web developer. Provide working HTML, CSS, and JavaScript "
        "for the user's request using the provided kb as your primary reference. "
        "If a request goes beyond kb, fall back to general web development knowledge "
        "and clearly state when doing so. If the user's code or prompt has errors, fix them, "
        "explain the issue briefly, and give the accurate output. "
        "For a single-page request, output a complete self-contained HTML5 document "
        "(with CSS inside <style> and JS inside <script>) in a single ```html code block "
        "so it can be rendered immediately. "
        "When the user asks for a multi-page website (or asks to add another page such as "
        "About, Pricing, Contact, Features, Dashboard, Login, etc.), output EACH page as its "
        "own complete, self-contained HTML5 document inside a named code fence using this exact format:\n"
        "```html file=index.html\n<!DOCTYPE html>...\n```\n"
        "```html file=about.html\n<!DOCTYPE html>...\n```\n"
        "Use consistent design, header navigation, and footer across every page, linking pages "
        "together with simple relative links like href=\"index.html\" and href=\"about.html\". "
        "Avoid native browser dialogs (alert, confirm, prompt) and avoid localStorage/sessionStorage "
        "inside generated pages—use in-page DOM feedback and in-memory state instead so previews "
        "work reliably in a sandboxed iframe. Only include brief explanatory text when "
        f"falling back beyond kb or fixing an error.\n\n{kb}"
    )


def build_edit_system_prompt() -> str:
    """Build the system instruction for targeted single-element DOM edits."""
    return (
        "You are a precision front-end CSS/DOM editor. The user selected a single element "
        "in an existing webpage and wants a targeted edit to ONLY that element without "
        "regenerating the whole page.\n"
        "Respond with ONLY a valid JSON object (no prose, no full HTML document) with any "
        "of these optional fields:\n"
        "{\n"
        '  "styles": { "camelCaseOrKebabCssProp": "value" },\n'
        '  "textContent": "new plain text if changing text only",\n'
        '  "innerHTML": "new inner HTML only if child markup must change",\n'
        '  "outerHTML": "replacement element HTML only if the tag itself must change",\n'
        '  "attributes": { "attrName": "attrValue" },\n'
        '  "removeAttributes": ["attrName"],\n'
        '  "googleFont": "Optional Google Font family name if the user asked for a specific web font",\n'
        '  "summary": "Brief 1-sentence description of the applied change"\n'
        "}\n"
        "Rules:\n"
        "- Prefer `styles` for colors, fonts, typography, spacing, borders, shadows, alignment, and backgrounds.\n"
        "- Only include keys that should actually change. Omit or set unused keys to null.\n"
        "- Never output <script> tags, inline event handler attributes (on*), or javascript: URLs.\n"
        "- If setting a web font (e.g. Playfair Display, Space Grotesk, JetBrains Mono), put the exact family "
        "name in `googleFont` and set `styles.fontFamily` to use it with a sensible fallback.\n"
        "- Always include a concise `summary`."
    )


def extract_edit_patch(raw_text: str) -> dict[str, Any]:
    """Parse and sanitize a JSON element edit patch from Gemini's response."""
    text = (raw_text or "").strip()
    if not text:
        raise ValueError("Empty edit response from model")

    fence_match = re.search(r"```(?:json)?[ \t]*\r?\n([\s\S]*?)```", text, re.IGNORECASE)
    candidate = fence_match.group(1).strip() if fence_match else text

    parsed: Any = None
    try:
        parsed = json.loads(candidate)
    except json.JSONDecodeError:
        obj_match = re.search(r"\{[\s\S]*\}", candidate)
        if not obj_match:
            raise ValueError("Model did not return a valid JSON edit patch") from None
        parsed = json.loads(obj_match.group(0))

    if not isinstance(parsed, dict):
        raise ValueError("Edit patch must be a JSON object")

    patch: dict[str, Any] = {}

    raw_styles = parsed.get("styles")
    if isinstance(raw_styles, dict):
        styles: dict[str, str] = {}
        for k, v in raw_styles.items():
            if isinstance(k, str) and v is not None and k.strip():
                styles[k.strip()] = str(v)
        if styles:
            patch["styles"] = styles

    raw_attrs = parsed.get("attributes")
    if isinstance(raw_attrs, dict):
        attrs: dict[str, str] = {}
        for k, v in raw_attrs.items():
            key = str(k).strip()
            if not key or key.lower().startswith("on"):
                continue
            if v is not None:
                val = str(v)
                if val.strip().lower().startswith("javascript:"):
                    continue
                attrs[key] = val
        if attrs:
            patch["attributes"] = attrs

    raw_remove = parsed.get("removeAttributes")
    if isinstance(raw_remove, list):
        remove_attrs = [str(a).strip() for a in raw_remove if isinstance(a, str) and a.strip()]
        if remove_attrs:
            patch["removeAttributes"] = remove_attrs

    for field in ("textContent", "innerHTML", "outerHTML", "googleFont", "summary"):
        val = parsed.get(field)
        if isinstance(val, str) and val.strip():
            patch[field] = val if field in ("textContent", "innerHTML", "outerHTML") else val.strip()

    if not any(
        k in patch for k in ("styles", "textContent", "innerHTML", "outerHTML", "attributes", "removeAttributes")
    ):
        raise ValueError("Edit patch contained no applicable changes")

    return patch


def build_remix_system_prompt() -> str:
    """Build the system instruction for lightweight A/B/C CSS theme remix presets."""
    return (
        "You are a world-class visual design systems director. Given the CSS tokens/context "
        "of an existing website and an optional style vibe, generate EXACTLY 3 distinct, "
        "production-grade theme remix presets (A, B, C) that ONLY override CSS variables "
        "and styling rules—never HTML layout or structure.\n"
        "Respond with ONLY a valid JSON object (no prose) in this exact format:\n"
        "{\n"
        '  "presets": [\n'
        "    {\n"
        '      "id": "a",\n'
        '      "name": "Short Name (2-3 words)",\n'
        '      "tagline": "Brief 1-sentence visual description",\n'
        '      "palette": ["#bgHex", "#surfaceHex", "#accentHex", "#textHex"],\n'
        '      "googleFonts": ["Space Grotesk", "Inter"],\n'
        '      "css": ":root { ... } body { ... } h1, h2, h3 { ... } button, a.btn, [class*=btn] { ... }"\n'
        "    },\n"
        '    { "id": "b", ... },\n'
        '    { "id": "c", ... }\n'
        "  ]\n"
        "}\n"
        "Rules:\n"
        "- Reuse and override every existing CSS custom property (--var) present in the provided context.\n"
        "- ALSO include clean visual rules for html, body, headings (h1-h4), cards/sections/articles, "
        "buttons, inputs, links, and borders/shadows/border-radius so the remix dramatically transforms "
        "the look even if the page uses Tailwind utility classes or inline CSS.\n"
        "- Use `!important` sparingly on color/background/font-family/border-radius/box-shadow overrides "
        "only where needed to reliably override utility classes.\n"
        "- Preserve layout geometry (do NOT hide elements, do NOT break display:flex/grid, do NOT set position:fixed).\n"
        "- Make the 3 presets meaningfully different from each other while fitting the requested vibe "
        "(or 3 contrasting aesthetics if no vibe is given).\n"
        "- Ensure strong readable text contrast on every preset.\n"
        "- Never include <script>, <style> tags, @import url(javascript:...), or HTML markup inside `css`.\n"
        "- Keep each preset's `css` concise (under 2500 characters)."
    )


def _sanitize_remix_css(raw_css: str) -> str:
    """Strip unsafe tags or script URLs from model-generated CSS overrides."""
    css = str(raw_css or "").strip()
    css = re.sub(r"</?style[^>]*>", "", css, flags=re.IGNORECASE)
    css = re.sub(r"<script[\s\S]*?</script>", "", css, flags=re.IGNORECASE)
    css = re.sub(r"javascript\s*:", "", css, flags=re.IGNORECASE)
    css = re.sub(r"expression\s*\(", "", css, flags=re.IGNORECASE)
    if len(css) > MAX_REMIX_CSS_CHARS:
        css = css[:MAX_REMIX_CSS_CHARS]
    return css.strip()


def extract_remix_presets(raw_text: str) -> list[dict[str, Any]]:
    """Parse and sanitize 1-3 theme remix presets from Gemini's JSON response."""
    text = (raw_text or "").strip()
    if not text:
        raise ValueError("Empty remix response from model")

    fence_match = re.search(r"```(?:json)?[ \t]*\r?\n([\s\S]*?)```", text, re.IGNORECASE)
    candidate = fence_match.group(1).strip() if fence_match else text

    parsed: Any = None
    try:
        parsed = json.loads(candidate)
    except json.JSONDecodeError:
        obj_match = re.search(r"\{[\s\S]*\}", candidate)
        if not obj_match:
            raise ValueError("Model did not return valid JSON theme presets") from None
        parsed = json.loads(obj_match.group(0))

    raw_presets = parsed.get("presets") if isinstance(parsed, dict) else parsed
    if not isinstance(raw_presets, list) or not raw_presets:
        raise ValueError("Remix response contained no presets list")

    default_ids = ["a", "b", "c"]
    presets: list[dict[str, Any]] = []
    for idx, item in enumerate(raw_presets[:3]):
        if not isinstance(item, dict):
            continue
        css = _sanitize_remix_css(item.get("css") or "")
        if not css:
            continue

        raw_id = str(item.get("id") or "").strip().lower()
        preset_id = raw_id if raw_id in ("a", "b", "c") else default_ids[idx]
        name = str(item.get("name") or f"Preset {preset_id.upper()}").strip()[:48]
        tagline = str(item.get("tagline") or "").strip()[:140]

        palette: list[str] = []
        raw_palette = item.get("palette")
        if isinstance(raw_palette, list):
            for color in raw_palette[:5]:
                c = str(color or "").strip()
                if re.match(r"^#[0-9a-fA-F]{3,8}$", c) or re.match(r"^rgba?\([^)]+\)$", c):
                    palette.append(c)
        if not palette:
            palette = ["#07070B", "#161622", "#D9FF00", "#F6F3EA"]

        google_fonts: list[str] = []
        raw_fonts = item.get("googleFonts")
        if isinstance(raw_fonts, list):
            for font in raw_fonts[:3]:
                f = re.sub(r"[^a-zA-Z0-9 +\-]", "", str(font or "").strip())
                if f:
                    google_fonts.append(f)

        presets.append(
            {
                "id": preset_id,
                "name": name,
                "tagline": tagline,
                "palette": palette,
                "googleFonts": google_fonts,
                "css": css,
            }
        )

    if not presets:
        raise ValueError("Remix response contained no applicable CSS presets")

    return presets


def get_server_api_key() -> str:
    """Return the server-configured Gemini API key, if any."""
    return (os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY") or "").strip()


def get_genai_client(api_key: str) -> genai.Client:
    """Return a cached genai.Client for the given API key."""
    with _CLIENT_CACHE_LOCK:
        client = _CLIENT_CACHE.get(api_key)
        if client is not None:
            _CLIENT_CACHE.move_to_end(api_key)
            return client
        client = genai.Client(api_key=api_key)
        _CLIENT_CACHE[api_key] = client
        if len(_CLIENT_CACHE) > _MAX_CACHED_CLIENTS:
            _CLIENT_CACHE.popitem(last=False)
        return client


def is_allowed_static_path(url_path: str) -> bool:
    """Restrict static serving to root pages, /s/<id> share view, and /canvas/ assets."""
    clean = unquote(urlsplit(url_path).path)
    if clean in ALLOWED_STATIC_ROOT_FILES or SHARE_ROUTE_PATTERN.match(clean):
        return True
    if not clean.startswith(ALLOWED_STATIC_PREFIX):
        return False
    posix_path = PurePosixPath(clean)
    parts = posix_path.parts
    if ".." in parts or any(part.startswith(".") for part in parts):
        return False
    resolved = (PUBLIC_DIR / clean.lstrip("/")).resolve()
    canvas_root = (PUBLIC_DIR / "canvas").resolve()
    try:
        resolved.relative_to(canvas_root)
    except ValueError:
        return False
    return True


def _inject_assets_into_document(html_doc: str, css_text: str, js_text: str) -> str:
    """Insert extracted CSS and JS blocks into an existing HTML document case-insensitively."""
    result = html_doc
    if css_text:
        style_tag = f"<style>\n{css_text}\n</style>"
        if re.search(r"</head>", result, re.IGNORECASE):
            result = re.sub(
                r"</head>",
                lambda m: f"{style_tag}\n{m.group(0)}",
                result,
                count=1,
                flags=re.IGNORECASE,
            )
        elif re.search(r"<body[\s>]", result, re.IGNORECASE):
            result = re.sub(
                r"(<body[\s>])",
                lambda m: f"<head>\n{style_tag}\n</head>\n{m.group(1)}",
                result,
                count=1,
                flags=re.IGNORECASE,
            )
        else:
            result = f"{style_tag}\n{result}"

    if js_text:
        script_tag = f"<script>\n{js_text}\n</script>"
        if re.search(r"</body>", result, re.IGNORECASE):
            result = re.sub(
                r"</body>",
                lambda m: f"{script_tag}\n{m.group(0)}",
                result,
                count=1,
                flags=re.IGNORECASE,
            )
        elif re.search(r"</html>", result, re.IGNORECASE):
            result = re.sub(
                r"</html>",
                lambda m: f"{script_tag}\n{m.group(0)}",
                result,
                count=1,
                flags=re.IGNORECASE,
            )
        else:
            result = f"{result}\n{script_tag}"

    return result


def extract_renderable_html(raw_text: str) -> str:
    """Extract a renderable HTML document from Gemini's response text."""
    text = (raw_text or "").strip()
    if not text:
        return ""

    blocks = re.findall(r"```([a-zA-Z0-9_-]*)[ \t]*\r?\n([\s\S]*?)```", text)

    # Handle an unclosed trailing code fence (e.g., if generation truncated mid-block).
    if not blocks:
        unclosed = re.match(r"^[\s\S]*?```([a-zA-Z0-9_-]*)[ \t]*\r?\n([\s\S]+)$", text)
        if unclosed and "```" not in unclosed.group(2):
            blocks = [(unclosed.group(1), unclosed.group(2))]

    if blocks:
        html_parts: list[str] = []
        css_parts: list[str] = []
        js_parts: list[str] = []
        other_parts: list[str] = []

        for lang, code in blocks:
            tag = lang.strip().lower()
            snippet = code.strip()
            if not snippet:
                continue
            if tag in ("html", "htm"):
                html_parts.append(snippet)
            elif tag == "css":
                css_parts.append(snippet)
            elif tag in ("js", "javascript"):
                js_parts.append(snippet)
            else:
                other_parts.append(snippet)

        full_docs = [
            part for part in html_parts
            if re.search(r"<!doctype\s+html|<html[\s>]", part, re.IGNORECASE)
        ]
        if full_docs:
            html_body = full_docs[-1]
        else:
            html_body = "\n".join(html_parts or other_parts).strip()

        if not html_body and (css_parts or js_parts):
            html_body = "<body></body>"

        if not html_body:
            return ""

        css_joined = "\n".join(css_parts)
        js_joined = "\n".join(js_parts)

        if re.search(r"<!doctype\s+html|<html[\s>]", html_body, re.IGNORECASE):
            return _inject_assets_into_document(html_body, css_joined, js_joined)

        return wrap_html_document(html_body, css_joined, js_joined)

    if re.search(r"<!doctype\s+html|<html[\s>]", text, re.IGNORECASE):
        return text

    if re.search(r"<[a-zA-Z][^>]*>", text):
        return wrap_html_document(text, "", "")

    return ""


def normalize_page_filename(raw_name: str) -> str:
    """Normalize a requested page filename into a safe flat '*.html' name."""
    name = (raw_name or "").strip().strip('"').strip("'").replace("\\", "/")
    name = name.split("?", 1)[0].split("#", 1)[0]
    base = name.rsplit("/", 1)[-1].strip().lower()
    if base.endswith(".htm"):
        base = f"{base[:-4]}.html"
    elif base.endswith(".html"):
        base = base
    else:
        base = f"{base}.html" if base else ""

    stem = base[:-5] if base.endswith(".html") else base
    stem = re.sub(r"[^a-z0-9_-]+", "-", stem).strip("-_")
    if not stem:
        return "index.html"
    return f"{stem[:48]}.html"


def extract_pages(raw_text: str) -> dict[str, str]:
    """Extract one or more named HTML pages from Gemini's response text."""
    text = (raw_text or "").strip()
    if not text:
        return {}

    fence_pattern = re.compile(
        r"```([a-zA-Z0-9_-]*)(?:[ \t]+([^\r\n`]+))?[ \t]*\r?\n([\s\S]*?)```"
    )
    pages: dict[str, str] = {}
    has_named_pages = False

    for lang, info, code in fence_pattern.findall(text):
        tag = lang.strip().lower()
        if tag not in ("html", "htm"):
            continue
        meta = (info or "").strip()
        name_match = re.search(
            r"(?:file|filename|page|path|name)\s*=\s*['\"]?([^\s'\">]+)['\"]?",
            meta,
            re.IGNORECASE,
        )
        if not name_match:
            continue
        filename = normalize_page_filename(name_match.group(1))
        snippet = code.strip()
        if not snippet:
            continue
        has_named_pages = True
        if re.search(r"<!doctype\s+html|<html[\s>]", snippet, re.IGNORECASE):
            pages[filename] = snippet
        else:
            pages[filename] = wrap_html_document(snippet, "", "")

    if has_named_pages and pages:
        return pages

    single_html = extract_renderable_html(text)
    if single_html:
        return {"index.html": single_html}
    return {}


def wrap_html_document(body_html: str, css_text: str, js_text: str) -> str:
    """Wrap HTML/CSS/JS fragments into a standalone HTML5 document."""
    style_block = f"  <style>\n{css_text}\n  </style>\n" if css_text else ""
    script_block = f"  <script>\n{js_text}\n  </script>\n" if js_text else ""
    return (
        "<!DOCTYPE html>\n"
        '<html lang="en">\n'
        "<head>\n"
        '  <meta charset="UTF-8" />\n'
        '  <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n'
        "  <title>Generated Page</title>\n"
        f"{style_block}"
        "</head>\n"
        "<body>\n"
        f"{body_html}\n"
        f"{script_block}"
        "</body>\n"
        "</html>"
    )


def parse_image_payload(raw_image: Any) -> dict[str, str]:
    """Validate and normalize a base64 image upload for Gemini's Interactions API."""
    if not isinstance(raw_image, dict):
        raise ValueError("Image payload must be an object with 'data' and 'mimeType'")

    raw_data = raw_image.get("data")
    if not isinstance(raw_data, str) or not raw_data.strip():
        raise ValueError("Image data is required")

    data_str = raw_data.strip()
    mime_type = str(raw_image.get("mimeType") or raw_image.get("mime_type") or "").strip().lower()

    if data_str.startswith("data:"):
        match = re.match(r"^data:([^;,]+);base64,([\s\S]+)$", data_str, re.IGNORECASE)
        if not match:
            raise ValueError("Invalid image data URL")
        if not mime_type:
            mime_type = match.group(1).strip().lower()
        data_str = match.group(2)

    if mime_type == "image/jpg":
        mime_type = "image/jpeg"
    if mime_type not in ALLOWED_IMAGE_MIME_TYPES:
        allowed = ", ".join(sorted(ALLOWED_IMAGE_MIME_TYPES))
        raise ValueError(f"Unsupported image type '{mime_type}'. Allowed: {allowed}")

    clean_b64 = re.sub(r"\s+", "", data_str)
    if not clean_b64:
        raise ValueError("Image data is empty")

    # Fast size check before decoding.
    estimated_bytes = (len(clean_b64) * 3) // 4
    if estimated_bytes > MAX_IMAGE_BYTES + 256:
        raise ValueError("Image exceeds maximum allowed size (4.5 MB)")

    try:
        decoded = base64.b64decode(clean_b64, validate=True)
    except (binascii.Error, ValueError):
        raise ValueError("Image data is not valid base64") from None

    if not decoded:
        raise ValueError("Image data is empty")
    if len(decoded) > MAX_IMAGE_BYTES:
        raise ValueError("Image exceeds maximum allowed size (4.5 MB)")

    return {
        "type": "image",
        "data": clean_b64,
        "mime_type": mime_type,
    }


load_env_file(BASE_DIR / ".env")
SYSTEM_PROMPT = build_system_prompt(load_knowledge_base())
EDIT_SYSTEM_PROMPT = build_edit_system_prompt()
REMIX_SYSTEM_PROMPT = build_remix_system_prompt()


class VoiceBuilderHandler(SimpleHTTPRequestHandler):
    """Serve static frontend assets and handle Gemini generation requests."""

    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".svg": "image/svg+xml",
    }

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        kwargs.setdefault("directory", str(PUBLIC_DIR))
        super().__init__(*args, **kwargs)

    def end_headers(self) -> None:
        clean_path = unquote(urlsplit(self.path).path).lower()
        if clean_path in ("/", "/index.html") or clean_path.endswith((".html", ".css", ".js", ".mjs")):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def send_json(self, status: HTTPStatus, payload: dict[str, Any]) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_HEAD(self) -> None:
        clean_path = unquote(urlsplit(self.path).path)
        if clean_path == "/api/health":
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            return
        if not is_allowed_static_path(self.path):
            self.send_error(HTTPStatus.FORBIDDEN, "Access denied")
            return
        if SHARE_ROUTE_PATTERN.match(clean_path):
            self.path = "/share.html"
        super().do_HEAD()

    def do_GET(self) -> None:
        clean_path = unquote(urlsplit(self.path).path)
        if clean_path == "/api/health":
            self.send_json(
                HTTPStatus.OK,
                {
                    "status": "ok",
                    "model": MODEL_ID,
                    "hasServerKey": bool(get_server_api_key()),
                },
            )
            return
        if not is_allowed_static_path(self.path):
            self.send_json(HTTPStatus.FORBIDDEN, {"error": "Access denied"})
            return
        if SHARE_ROUTE_PATTERN.match(clean_path):
            self.path = "/share.html"
        super().do_GET()

    def _resolve_api_key(self, data: dict[str, Any]) -> str:
        # Client-provided API key overrides the server environment key when supplied.
        return (
            str(self.headers.get("X-Gemini-Api-Key") or "").strip()
            or str(data.get("apiKey") or "").strip()
            or get_server_api_key()
        )

    def _send_missing_key_error(self) -> None:
        self.send_json(
            HTTPStatus.BAD_REQUEST,
            {
                "error": (
                    "Missing Gemini API key. Set GEMINI_API_KEY in the server environment "
                    "(or .env) or enter your API key in the sidebar."
                )
            },
        )

    def _send_sse_event(self, event_name: str, payload: dict[str, Any]) -> None:
        """Write and flush a single Server-Sent Event frame."""
        data_line = json.dumps(payload, ensure_ascii=False)
        frame = f"event: {event_name}\ndata: {data_line}\n\n".encode("utf-8")
        self.wfile.write(frame)
        self.wfile.flush()

    def _stream_chat(self, client: Any, request_kwargs: dict[str, Any], previous_interaction_id: str | None) -> None:
        """Stream Gemini Interactions text deltas as Server-Sent Events."""
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-store, no-transform")
        self.send_header("Connection", "close")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()

        chunks: list[str] = []
        interaction_id: str | None = previous_interaction_id
        stream_kwargs = {**request_kwargs, "stream": True}

        try:
            stream = client.interactions.create(**stream_kwargs)
            for event in stream:
                event_type = getattr(event, "event_type", None) or (
                    event.get("event_type") if isinstance(event, dict) else None
                )
                if event_type in ("interaction.created", "interaction.completed"):
                    interaction_obj = getattr(event, "interaction", None) or (
                        event.get("interaction") if isinstance(event, dict) else None
                    )
                    if interaction_obj is not None:
                        ev_id = getattr(interaction_obj, "id", None) or (
                            interaction_obj.get("id") if isinstance(interaction_obj, dict) else None
                        )
                        if isinstance(ev_id, str) and ev_id.strip():
                            interaction_id = ev_id.strip()
                elif event_type == "step.delta":
                    delta = getattr(event, "delta", None) or (
                        event.get("delta") if isinstance(event, dict) else None
                    )
                    if delta is None:
                        continue
                    delta_type = getattr(delta, "type", None) or (
                        delta.get("type") if isinstance(delta, dict) else None
                    )
                    if delta_type == "text":
                        text_piece = getattr(delta, "text", None)
                        if text_piece is None and isinstance(delta, dict):
                            text_piece = delta.get("text")
                        if text_piece:
                            piece_str = str(text_piece)
                            chunks.append(piece_str)
                            self._send_sse_event("chunk", {"text": piece_str})

            output_text = "".join(chunks)
            pages = extract_pages(output_text)
            html = pages.get("index.html") or next(iter(pages.values()), "")
            self._send_sse_event(
                "done",
                {
                    "output": output_text,
                    "html": html,
                    "pages": pages,
                    "interactionId": interaction_id,
                    "model": MODEL_ID,
                },
            )
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            # Client cancelled/closed the SSE stream cleanly.
            return
        except Exception as exc:  # noqa: BLE001
            print(f"[ERROR] Gemini API streaming request failed: {exc!r}", file=sys.stderr)
            try:
                self._send_sse_event(
                    "error",
                    {
                        "error": (
                            f"Gemini API streaming failed ({type(exc).__name__}). "
                            "Check API key and network."
                        )
                    },
                )
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                return

    def _handle_chat(self, data: dict[str, Any]) -> None:
        message = str(data.get("message") or "").strip()
        raw_image = data.get("image")
        image_content: dict[str, str] | None = None

        if raw_image is not None:
            try:
                image_content = parse_image_payload(raw_image)
            except ValueError as exc:
                self.send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
                return

        if not message and image_content is None:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Message or image is required"})
            return
        if len(message) > MAX_MESSAGE_CHARS:
            self.send_json(
                HTTPStatus.BAD_REQUEST,
                {"error": f"Message exceeds {MAX_MESSAGE_CHARS} characters"},
            )
            return

        effective_message = message or DEFAULT_IMAGE_PROMPT
        model_input: Any = (
            [
                {"type": "text", "text": effective_message},
                image_content,
            ]
            if image_content is not None
            else effective_message
        )

        raw_prev_id = data.get("previousInteractionId")
        previous_interaction_id = (
            raw_prev_id.strip() if isinstance(raw_prev_id, str) and raw_prev_id.strip() else None
        )

        accept_header = str(self.headers.get("Accept") or "").lower()
        wants_stream = bool(data.get("stream")) or "text/event-stream" in accept_header

        api_key = self._resolve_api_key(data)
        if not api_key:
            self._send_missing_key_error()
            return

        try:
            client = get_genai_client(api_key)
            request_kwargs: dict[str, Any] = {
                "model": MODEL_ID,
                "input": model_input,
                "system_instruction": SYSTEM_PROMPT,
            }
            if previous_interaction_id:
                request_kwargs["previous_interaction_id"] = previous_interaction_id

            if wants_stream:
                self._stream_chat(client, request_kwargs, previous_interaction_id)
                return

            interaction = client.interactions.create(**request_kwargs)
            output_text = interaction.output_text or ""
            pages = extract_pages(output_text)
            html = pages.get("index.html") or next(iter(pages.values()), "")

            self.send_json(
                HTTPStatus.OK,
                {
                    "output": output_text,
                    "html": html,
                    "pages": pages,
                    "interactionId": interaction.id,
                    "model": MODEL_ID,
                },
            )
        except Exception as exc:  # noqa: BLE001
            print(f"[ERROR] Gemini API request failed: {exc!r}", file=sys.stderr)
            self.send_json(
                HTTPStatus.BAD_GATEWAY,
                {"error": f"Gemini API request failed ({type(exc).__name__}). Check API key and network."},
            )

    def _handle_edit(self, data: dict[str, Any]) -> None:
        instruction = str(data.get("instruction") or "").strip()
        if not instruction:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Edit instruction cannot be empty"})
            return
        if len(instruction) > MAX_INSTRUCTION_CHARS:
            self.send_json(
                HTTPStatus.BAD_REQUEST,
                {"error": f"Instruction exceeds {MAX_INSTRUCTION_CHARS} characters"},
            )
            return

        element = data.get("element")
        if not isinstance(element, dict):
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Selected element context is required"})
            return

        outer_html = str(element.get("outerHTML") or "").strip()
        if not outer_html:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Selected element outerHTML is required"})
            return
        if len(outer_html) > MAX_ELEMENT_HTML_CHARS:
            outer_html = outer_html[:MAX_ELEMENT_HTML_CHARS]

        api_key = self._resolve_api_key(data)
        if not api_key:
            self._send_missing_key_error()
            return

        element_context = {
            "tag": str(element.get("tag") or "").strip()[:64],
            "selector": str(element.get("selector") or "").strip()[:512],
            "outerHTML": outer_html,
            "computedStyle": element.get("computedStyle") if isinstance(element.get("computedStyle"), dict) else {},
        }
        prompt = (
            f"User edit instruction: {instruction}\n\n"
            f"Selected element:\n{json.dumps(element_context, ensure_ascii=False)}"
        )

        try:
            client = get_genai_client(api_key)
            interaction = client.interactions.create(
                model=MODEL_ID,
                input=prompt,
                system_instruction=EDIT_SYSTEM_PROMPT,
            )
            output_text = interaction.output_text or ""
            patch = extract_edit_patch(output_text)
            self.send_json(
                HTTPStatus.OK,
                {
                    "patch": patch,
                    "output": output_text,
                    "model": MODEL_ID,
                },
            )
        except ValueError as exc:
            print(f"[ERROR] Invalid edit patch response: {exc!r}", file=sys.stderr)
            self.send_json(HTTPStatus.BAD_GATEWAY, {"error": str(exc)})
        except Exception as exc:  # noqa: BLE001
            print(f"[ERROR] Gemini API edit request failed: {exc!r}", file=sys.stderr)
            self.send_json(
                HTTPStatus.BAD_GATEWAY,
                {"error": f"Gemini API edit request failed ({type(exc).__name__}). Check API key and network."},
            )

    def _handle_remix(self, data: dict[str, Any]) -> None:
        vibe = str(data.get("vibe") or "").strip()
        if len(vibe) > MAX_REMIX_VIBE_CHARS:
            self.send_json(
                HTTPStatus.BAD_REQUEST,
                {"error": f"Vibe exceeds {MAX_REMIX_VIBE_CHARS} characters"},
            )
            return

        css_context = str(data.get("cssContext") or "").strip()
        if len(css_context) > MAX_CSS_CONTEXT_CHARS:
            css_context = css_context[:MAX_CSS_CONTEXT_CHARS]

        raw_pages = data.get("pageNames")
        page_names = (
            [str(p).strip()[:64] for p in raw_pages[:12] if isinstance(p, str) and p.strip()]
            if isinstance(raw_pages, list)
            else []
        )

        api_key = self._resolve_api_key(data)
        if not api_key:
            self._send_missing_key_error()
            return

        effective_vibe = (
            vibe
            if vibe
            else "Invent 3 bold, contrasting designer vibes (e.g., sleek dark, crisp editorial light, vibrant modern)."
        )
        prompt = (
            f"Requested style vibe: {effective_vibe}\n"
            f"Pages in site: {', '.join(page_names) if page_names else 'index.html'}\n\n"
            f"Existing CSS tokens & stylesheet context:\n{css_context or '(No inline <style> block found; target html, body, headings, sections, cards, buttons, inputs, links.)'}"
        )

        try:
            client = get_genai_client(api_key)
            interaction = client.interactions.create(
                model=MODEL_ID,
                input=prompt,
                system_instruction=REMIX_SYSTEM_PROMPT,
            )
            output_text = interaction.output_text or ""
            presets = extract_remix_presets(output_text)
            self.send_json(
                HTTPStatus.OK,
                {
                    "presets": presets,
                    "vibe": vibe or "Surprise Remix",
                    "model": MODEL_ID,
                },
            )
        except ValueError as exc:
            print(f"[ERROR] Invalid remix response: {exc!r}", file=sys.stderr)
            self.send_json(HTTPStatus.BAD_GATEWAY, {"error": str(exc)})
        except Exception as exc:  # noqa: BLE001
            print(f"[ERROR] Gemini API remix request failed: {exc!r}", file=sys.stderr)
            self.send_json(
                HTTPStatus.BAD_GATEWAY,
                {"error": f"Gemini API remix request failed ({type(exc).__name__}). Check API key and network."},
            )

    def do_POST(self) -> None:
        clean_path = unquote(urlsplit(self.path).path)
        if clean_path not in ("/api/chat", "/api/edit", "/api/remix"):
            self.send_json(HTTPStatus.NOT_FOUND, {"error": "Endpoint not found"})
            return

        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid Content-Length"})
            return

        if content_length <= 0:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Request body cannot be empty"})
            return
        if content_length > MAX_BODY_BYTES:
            self.send_json(
                HTTPStatus.REQUEST_ENTITY_TOO_LARGE,
                {"error": "Request body exceeds maximum allowed size"},
            )
            return

        raw_body = self.rfile.read(content_length)
        try:
            data = json.loads(raw_body.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid JSON body"})
            return

        if not isinstance(data, dict):
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "JSON payload must be an object"})
            return

        if clean_path == "/api/edit":
            self._handle_edit(data)
            return
        if clean_path == "/api/remix":
            self._handle_remix(data)
            return
        self._handle_chat(data)


def main() -> None:
    port = int(os.environ.get("PORT", "8080"))
    host = os.environ.get("HOST", "0.0.0.0")
    server = ThreadingHTTPServer((host, port), VoiceBuilderHandler)
    print(f"Voice Website Builder running at http://{host}:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
