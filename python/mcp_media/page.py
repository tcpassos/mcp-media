"""The page itself: one self-contained HTML file, built from the TypeScript sources."""
from __future__ import annotations

from importlib import resources
from typing import Any
from urllib.parse import urlsplit

#: The MIME type an MCP App resource is served with.
RESOURCE_MIME = "text/html;profile=mcp-app"


def page() -> str:
    """The media page, to serve as a `ui://` resource."""
    return resources.files("mcp_media").joinpath("media.html").read_text(encoding="utf-8")


def details_script() -> str:
    """The details panel of the media page on its own, as a `<script>` element to put in
    another page of an MCP App (the page is a single file, so it goes inline). It sets
    `McpMediaDetails` on the page:

        const details = McpMediaDetails.attach(surface, {screen, locale});
        controls.append(details.button);
        details.set(the_details);  // the `details` a server gives a picture: see `detail`

    `attach` returns the button, `set`, `setLocale`, `owns(target)` (a key or click of the
    panel's, for the page to leave alone), `isOpen`, `dismiss` and `destroy`."""
    script = resources.files("mcp_media").joinpath("details.js").read_text(encoding="utf-8")
    return f"<script>{script}</script>"


def origin(url: str) -> str:
    """The origin of an http or https URL (`https://host:port`), which is what a chat
    program's content policy names: no path, no query."""
    parts = urlsplit(url)
    if parts.scheme not in ("https", "http") or not parts.hostname:
        raise ValueError(f"not an http or https URL: {url!r}")
    return f"{parts.scheme}://{parts.netloc.rpartition('@')[2]}"


def resource_meta(media_origins: list[str] | tuple[str, ...] = ()) -> dict[str, Any]:
    """The `_meta` of the page's resource: the origins the page may load a video, a
    poster or a picture from, which a chat program that follows MCP Apps puts in the page's content
    policy. Give origins, or whole URLs: only their origin is kept.

        {"ui": {"csp": {"resourceDomains": ["https://pod.example"]}}}

    With no origins the page can only show media the chat program allows anyway, and
    pictures given as `resource`, which need no origin."""
    origins = list(dict.fromkeys(origin(item) for item in media_origins))
    return {"ui": {"csp": {"resourceDomains": origins}}} if origins else {}
