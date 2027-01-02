"""Unit and HTTP integration tests for server.py."""

from __future__ import annotations

from http.server import ThreadingHTTPServer
import json
from types import SimpleNamespace
import threading
import unittest
from unittest.mock import patch
import urllib.error
import urllib.request

import server


class ExtractRenderableHtmlTests(unittest.TestCase):
    def test_single_html_fence(self) -> None:
        raw = "```html\n<!DOCTYPE html><html><head></head><body><h1>Hi</h1></body></html>\n```"
        result = server.extract_renderable_html(raw)
        self.assertIn("<h1>Hi</h1>", result)

    def test_case_insensitive_head_body_injection(self) -> None:
        raw = (
            "```html\n<!DOCTYPE html><HTML><HEAD></HEAD><BODY><p>Test</p></BODY></HTML>\n```\n"
            "```css\nbody { color: gold; }\n```\n"
            "```js\nconsole.log('ok');\n```"
        )
        result = server.extract_renderable_html(raw)
        self.assertIn("<style>\nbody { color: gold; }\n</style>\n</HEAD>", result)
        self.assertIn("<script>\nconsole.log('ok');\n</script>\n</BODY>", result)

    def test_multiple_full_docs_picks_last(self) -> None:
        raw = (
            "Broken:\n```html\n<!DOCTYPE html><html><body>old</body></html>\n```\n"
            "Fixed:\n```html\n<!DOCTYPE html><html><body>fixed</body></html>\n```"
        )
        result = server.extract_renderable_html(raw)
        self.assertEqual(result.count("<!DOCTYPE html>"), 1)
        self.assertIn("fixed", result)
        self.assertNotIn("old", result)

    def test_unclosed_html_fence(self) -> None:
        raw = "Here is the page:\n```html\n<!DOCTYPE html><html><body><main>Partial</main></body></html>"
        result = server.extract_renderable_html(raw)
        self.assertIn("<main>Partial</main>", result)

    def test_plain_text_returns_empty(self) -> None:
        self.assertEqual(server.extract_renderable_html("Just an explanation."), "")


class ExtractEditPatchTests(unittest.TestCase):
    def test_parses_json_fence_and_sanitizes_attributes(self) -> None:
        raw = (
            "```json\n"
            '{"styles": {"color": "#D9FF00", "fontFamily": "Playfair Display, serif"}, '
            '"attributes": {"aria-label": "Hero title", "onclick": "alert(1)", "href": "javascript:void(0)"}, '
            '"googleFont": "Playfair Display", '
            '"summary": "Updated header font and color."}\n'
            "```"
        )
        patch = server.extract_edit_patch(raw)
        self.assertEqual(patch["styles"]["color"], "#D9FF00")
        self.assertEqual(patch["googleFont"], "Playfair Display")
        self.assertEqual(patch["attributes"], {"aria-label": "Hero title"})
        self.assertNotIn("onclick", patch["attributes"])
        self.assertNotIn("href", patch["attributes"])
        self.assertEqual(patch["summary"], "Updated header font and color.")

    def test_rejects_empty_or_non_applicable_patch(self) -> None:
        with self.assertRaises(ValueError):
            server.extract_edit_patch('{"summary": "Nothing changed"}')


class ExtractRemixPresetsTests(unittest.TestCase):
    def test_parses_three_presets_and_sanitizes_css(self) -> None:
        raw = (
            "```json\n"
            + json.dumps(
                {
                    "presets": [
                        {
                            "id": "a",
                            "name": "Neon Alley",
                            "tagline": "Electric cyan and magenta accents.",
                            "palette": ["#050510", "#111122", "#00F5FF", "#FFFFFF"],
                            "googleFonts": ["Orbitron", "Inter"],
                            "css": ":root { --accent: #00F5FF; } body { background: #050510; } <script>alert(1)</script>",
                        },
                        {
                            "id": "b",
                            "name": "Swiss Brutalist",
                            "tagline": "Hard borders and stark contrast.",
                            "palette": ["#FFFFFF", "#F2F2F2", "#FF3B30", "#000000"],
                            "googleFonts": ["Space Grotesk"],
                            "css": "body { color: #000; background: #fff; }",
                        },
                        {
                            "id": "c",
                            "name": "Apple Minimal",
                            "tagline": "Airy glass and soft shadows.",
                            "palette": ["#F5F5F7", "#FFFFFF", "#0071E3", "#1D1D1F"],
                            "googleFonts": ["Inter"],
                            "css": "button { border-radius: 999px; }",
                        },
                    ]
                }
            )
            + "\n```"
        )
        presets = server.extract_remix_presets(raw)
        self.assertEqual(len(presets), 3)
        self.assertEqual([p["id"] for p in presets], ["a", "b", "c"])
        self.assertNotIn("<script>", presets[0]["css"])
        self.assertEqual(presets[0]["googleFonts"], ["Orbitron", "Inter"])

    def test_rejects_empty_presets(self) -> None:
        with self.assertRaises(ValueError):
            server.extract_remix_presets('{"presets": []}')


class ExtractPagesTests(unittest.TestCase):
    def test_extracts_multiple_named_pages(self) -> None:
        raw = (
            "```html file=index.html\n<!DOCTYPE html><html><body><h1>Home</h1><a href=\"about.html\">About</a></body></html>\n```\n"
            "```html file=about.html\n<!DOCTYPE html><html><body><h1>About</h1></body></html>\n```"
        )
        pages = server.extract_pages(raw)
        self.assertEqual(list(pages.keys()), ["index.html", "about.html"])
        self.assertIn("<h1>Home</h1>", pages["index.html"])
        self.assertIn("<h1>About</h1>", pages["about.html"])

    def test_falls_back_to_single_index_page(self) -> None:
        raw = "```html\n<!DOCTYPE html><html><body><h1>Solo</h1></body></html>\n```"
        pages = server.extract_pages(raw)
        self.assertEqual(list(pages.keys()), ["index.html"])
        self.assertIn("<h1>Solo</h1>", pages["index.html"])

    def test_normalizes_unsafe_page_filenames(self) -> None:
        self.assertEqual(server.normalize_page_filename("../Pricing Page.HTML?x=1"), "pricing-page.html")
        self.assertEqual(server.normalize_page_filename("about"), "about.html")


class ParseImagePayloadTests(unittest.TestCase):
    SAMPLE_PNG_B64 = (
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
    )

    def test_accepts_raw_base64_and_data_url(self) -> None:
        parsed = server.parse_image_payload(
            {"data": self.SAMPLE_PNG_B64, "mimeType": "image/png"}
        )
        self.assertEqual(parsed["type"], "image")
        self.assertEqual(parsed["mime_type"], "image/png")
        self.assertEqual(parsed["data"], self.SAMPLE_PNG_B64)

        parsed_url = server.parse_image_payload(
            {"data": f"data:image/png;base64,{self.SAMPLE_PNG_B64}"}
        )
        self.assertEqual(parsed_url["mime_type"], "image/png")
        self.assertEqual(parsed_url["data"], self.SAMPLE_PNG_B64)

    def test_rejects_unsupported_mime_and_invalid_base64(self) -> None:
        with self.assertRaises(ValueError):
            server.parse_image_payload({"data": self.SAMPLE_PNG_B64, "mimeType": "image/svg+xml"})
        with self.assertRaises(ValueError):
            server.parse_image_payload({"data": "not-valid-base64!!!", "mimeType": "image/png"})


class StaticPathSecurityTests(unittest.TestCase):
    def test_allows_public_assets(self) -> None:
        self.assertTrue(server.is_allowed_static_path("/"))
        self.assertTrue(server.is_allowed_static_path("/index.html"))
        self.assertTrue(server.is_allowed_static_path("/canvas/styles.css"))
        self.assertTrue(server.is_allowed_static_path("/canvas/js/app.js"))

    def test_blocks_sensitive_and_traversal_paths(self) -> None:
        self.assertFalse(server.is_allowed_static_path("/.env"))
        self.assertFalse(server.is_allowed_static_path("/server.py"))
        self.assertFalse(server.is_allowed_static_path("/voice_website_builder_reference.json"))
        self.assertFalse(server.is_allowed_static_path("/canvas/../.env"))
        self.assertFalse(server.is_allowed_static_path("/canvas/%2e%2e/.env"))
        self.assertFalse(server.is_allowed_static_path("/canvas/.secret"))


class ServerHttpTests(unittest.TestCase):
    def setUp(self) -> None:
        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.VoiceBuilderHandler)
        self.port = self.httpd.server_address[1]
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self) -> None:
        self.httpd.shutdown()
        self.httpd.server_close()
        self.thread.join(timeout=2)

    def _url(self, path: str) -> str:
        return f"http://127.0.0.1:{self.port}{path}"

    def test_health_endpoint_with_query_string(self) -> None:
        with urllib.request.urlopen(self._url("/api/health?v=1"), timeout=3) as resp:
            self.assertEqual(resp.status, 200)
            payload = json.loads(resp.read().decode("utf-8"))
            self.assertEqual(payload["status"], "ok")
            self.assertEqual(payload["model"], server.MODEL_ID)

    def test_blocks_env_and_server_py(self) -> None:
        for path in ("/.env", "/server.py"):
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                urllib.request.urlopen(self._url(path), timeout=3)
            self.assertEqual(ctx.exception.code, 403)
            ctx.exception.close()

    def test_serves_index_and_js(self) -> None:
        with urllib.request.urlopen(self._url("/index.html"), timeout=3) as resp:
            self.assertEqual(resp.status, 200)
            html = resp.read().decode("utf-8")
            self.assertIn("Vocal Canvas", html)

        with urllib.request.urlopen(self._url("/canvas/js/app.js"), timeout=3) as resp:
            self.assertEqual(resp.status, 200)

    def test_chat_header_api_key_override_and_mocked_response(self) -> None:
        fake_interaction = SimpleNamespace(
            id="int-123",
            output_text="```html\n<!DOCTYPE html><html><body><h1>Dream</h1></body></html>\n```",
        )

        class FakeClient:
            def __init__(self) -> None:
                self.interactions = SimpleNamespace(create=lambda **kwargs: fake_interaction)

        with patch.object(server, "get_server_api_key", return_value="server-key"), patch.object(
            server, "get_genai_client", return_value=FakeClient()
        ) as mock_get_client:
            req = urllib.request.Request(
                self._url("/api/chat"),
                data=json.dumps({"message": "Build a dream card"}).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "X-Gemini-Api-Key": "client-override-key",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=3) as resp:
                self.assertEqual(resp.status, 200)
                body = json.loads(resp.read().decode("utf-8"))
                self.assertEqual(body["interactionId"], "int-123")
                self.assertIn("<h1>Dream</h1>", body["html"])
            mock_get_client.assert_called_once_with("client-override-key")

    def test_chat_sse_streaming_response(self) -> None:
        fake_events = [
            SimpleNamespace(event_type="interaction.created", interaction=SimpleNamespace(id="int-stream-1")),
            SimpleNamespace(event_type="step.delta", delta=SimpleNamespace(type="text", text="```html\n<!DOCTYPE html><html><body>")),
            SimpleNamespace(event_type="step.delta", delta=SimpleNamespace(type="text", text="<h1>Live</h1></body></html>\n```")),
            SimpleNamespace(event_type="interaction.completed", interaction=SimpleNamespace(id="int-stream-1")),
        ]

        class FakeStreamingClient:
            def __init__(self) -> None:
                self.interactions = SimpleNamespace(create=lambda **kwargs: iter(fake_events))

        with patch.object(server, "get_server_api_key", return_value="server-key"), patch.object(
            server, "get_genai_client", return_value=FakeStreamingClient()
        ):
            req = urllib.request.Request(
                self._url("/api/chat"),
                data=json.dumps({"message": "Build live page", "stream": True}).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "Accept": "text/event-stream",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=3) as resp:
                self.assertEqual(resp.status, 200)
                self.assertIn("text/event-stream", resp.headers.get("Content-Type", ""))
                raw_sse = resp.read().decode("utf-8")

        self.assertIn("event: chunk", raw_sse)
        self.assertIn("event: done", raw_sse)
        done_block = raw_sse.split("event: done\ndata: ", 1)[1].split("\n\n", 1)[0]
        done_payload = json.loads(done_block)
        self.assertEqual(done_payload["interactionId"], "int-stream-1")
        self.assertIn("<h1>Live</h1>", done_payload["html"])
        self.assertIn("index.html", done_payload["pages"])

    def test_edit_endpoint_returns_targeted_patch(self) -> None:
        fake_interaction = SimpleNamespace(
            id="int-edit-1",
            output_text=json.dumps(
                {
                    "styles": {"color": "#D9FF00", "fontFamily": "Space Grotesk, sans-serif"},
                    "googleFont": "Space Grotesk",
                    "summary": "Changed header font and color.",
                }
            ),
        )

        class FakeClient:
            def __init__(self) -> None:
                self.interactions = SimpleNamespace(create=lambda **kwargs: fake_interaction)

        with patch.object(server, "get_genai_client", return_value=FakeClient()):
            req = urllib.request.Request(
                self._url("/api/edit"),
                data=json.dumps(
                    {
                        "instruction": "change this header font and color",
                        "element": {
                            "tag": "h1",
                            "selector": "header > h1",
                            "outerHTML": "<h1>Welcome</h1>",
                            "computedStyle": {"color": "rgb(0, 0, 0)"},
                        },
                    }
                ).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "X-Gemini-Api-Key": "test-key",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=3) as resp:
                self.assertEqual(resp.status, 200)
                body = json.loads(resp.read().decode("utf-8"))
                self.assertEqual(body["patch"]["styles"]["color"], "#D9FF00")
                self.assertEqual(body["patch"]["googleFont"], "Space Grotesk")

    def test_edit_endpoint_rejects_missing_element(self) -> None:
        req = urllib.request.Request(
            self._url("/api/edit"),
            data=json.dumps({"instruction": "make it red"}).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "X-Gemini-Api-Key": "test-key",
            },
            method="POST",
        )
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            urllib.request.urlopen(req, timeout=3)
        self.assertEqual(ctx.exception.code, 400)
        ctx.exception.close()

    def test_chat_accepts_multimodal_image_without_text(self) -> None:
        captured: dict[str, object] = {}
        fake_interaction = SimpleNamespace(
            id="int-img-1",
            output_text="```html\n<!DOCTYPE html><html><body><header>Sketch</header></body></html>\n```",
        )

        class FakeClient:
            def __init__(self) -> None:
                def create(**kwargs):
                    captured.update(kwargs)
                    return fake_interaction

                self.interactions = SimpleNamespace(create=create)

        png_b64 = (
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
        )
        with patch.object(server, "get_genai_client", return_value=FakeClient()):
            req = urllib.request.Request(
                self._url("/api/chat"),
                data=json.dumps(
                    {
                        "message": "",
                        "image": {"data": png_b64, "mimeType": "image/png"},
                    }
                ).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "X-Gemini-Api-Key": "test-key",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=3) as resp:
                self.assertEqual(resp.status, 200)
                body = json.loads(resp.read().decode("utf-8"))
                self.assertIn("<header>Sketch</header>", body["html"])

        model_input = captured["input"]
        self.assertIsInstance(model_input, list)
        self.assertEqual(model_input[0]["type"], "text")
        self.assertEqual(model_input[1], {"type": "image", "data": png_b64, "mime_type": "image/png"})

    def test_chat_rejects_invalid_image_payload(self) -> None:
        req = urllib.request.Request(
            self._url("/api/chat"),
            data=json.dumps(
                {"message": "rebuild this", "image": {"data": "###", "mimeType": "image/png"}}
            ).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "X-Gemini-Api-Key": "test-key",
            },
            method="POST",
        )
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            urllib.request.urlopen(req, timeout=3)
        self.assertEqual(ctx.exception.code, 400)
        ctx.exception.close()

    def test_chat_returns_multi_page_map(self) -> None:
        fake_interaction = SimpleNamespace(
            id="int-multi-1",
            output_text=(
                "```html file=index.html\n<!DOCTYPE html><html><body><h1>Home</h1></body></html>\n```\n"
                "```html file=pricing.html\n<!DOCTYPE html><html><body><h1>Pricing</h1></body></html>\n```"
            ),
        )

        class FakeClient:
            def __init__(self) -> None:
                self.interactions = SimpleNamespace(create=lambda **kwargs: fake_interaction)

        with patch.object(server, "get_genai_client", return_value=FakeClient()):
            req = urllib.request.Request(
                self._url("/api/chat"),
                data=json.dumps({"message": "Build home and pricing pages"}).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "X-Gemini-Api-Key": "test-key",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=3) as resp:
                self.assertEqual(resp.status, 200)
                body = json.loads(resp.read().decode("utf-8"))
                self.assertEqual(sorted(body["pages"].keys()), ["index.html", "pricing.html"])
                self.assertIn("<h1>Home</h1>", body["html"])

    def test_remix_endpoint_returns_presets(self) -> None:
        fake_interaction = SimpleNamespace(
            id="int-remix-1",
            output_text=json.dumps(
                {
                    "presets": [
                        {
                            "id": "a",
                            "name": "Cyber Dusk",
                            "tagline": "Neon cyan on deep indigo.",
                            "palette": ["#07071A", "#121233", "#00F5FF", "#F6F3EA"],
                            "googleFonts": ["Space Grotesk"],
                            "css": ":root { --bg: #07071A; } body { background: #07071A; }",
                        },
                        {
                            "id": "b",
                            "name": "Acid Grid",
                            "tagline": "Brutalist volt borders.",
                            "palette": ["#0A0A0A", "#171717", "#D9FF00", "#FFFFFF"],
                            "googleFonts": ["JetBrains Mono"],
                            "css": "body { background: #0A0A0A; color: #FFFFFF; }",
                        },
                        {
                            "id": "c",
                            "name": "Paper Clean",
                            "tagline": "Minimal alabaster light.",
                            "palette": ["#FAFAFA", "#FFFFFF", "#111111", "#111111"],
                            "googleFonts": ["Inter"],
                            "css": "body { background: #FAFAFA; color: #111111; }",
                        },
                    ]
                }
            ),
        )

        class FakeClient:
            def __init__(self) -> None:
                self.interactions = SimpleNamespace(create=lambda **kwargs: fake_interaction)

        with patch.object(server, "get_genai_client", return_value=FakeClient()):
            req = urllib.request.Request(
                self._url("/api/remix"),
                data=json.dumps(
                    {
                        "vibe": "cyberpunk",
                        "cssContext": ":root { --bg: #fff; }",
                        "pageNames": ["index.html", "pricing.html"],
                    }
                ).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "X-Gemini-Api-Key": "test-key",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=3) as resp:
                self.assertEqual(resp.status, 200)
                body = json.loads(resp.read().decode("utf-8"))
                self.assertEqual(len(body["presets"]), 3)
                self.assertEqual(body["presets"][0]["name"], "Cyber Dusk")
                self.assertEqual(body["vibe"], "cyberpunk")

    def test_share_routes_allowed_and_served(self) -> None:
        self.assertTrue(server.is_allowed_static_path("/share.html"))
        self.assertTrue(server.is_allowed_static_path("/s/AbCd1234EfGh"))
        self.assertTrue(server.is_allowed_static_path("/s/demo-slug_99/"))
        self.assertFalse(server.is_allowed_static_path("/s/../server.py"))
        self.assertFalse(server.is_allowed_static_path("/s/a/b"))

        with urllib.request.urlopen(self._url("/s/AbCd1234EfGh"), timeout=3) as resp:
            self.assertEqual(resp.status, 200)
            html = resp.read().decode("utf-8")
            self.assertIn("Shared Snapshot", html)
            self.assertIn("shareView.js", html)


if __name__ == "__main__":
    unittest.main()
