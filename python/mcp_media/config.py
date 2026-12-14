"""What the server tells the page: see `schema/config.schema.json`."""
from __future__ import annotations

import json
import math
from typing import Any
from urllib.parse import urlsplit

#: The key the config travels under, in `_meta`.
CONFIG_KEY = "mcp-media"
#: Most chips the page shows.
CHIPS_MAX = 6


def _web_url(value: str, field: str) -> str:
    parts = urlsplit(value)
    if parts.scheme not in ("https", "http") or not parts.netloc:
        raise ValueError(f"{field} must be an http or https URL")
    return value


def _positive(value: float | int | None, field: str, most: float) -> float | int | None:
    """The page's own limits, so a mistake shows here and not as a refused config."""
    if value is None:
        return None
    if (isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value)
            or not 0 < value <= most):
        raise ValueError(f"{field} must be a number above 0 and at most {most:g}")
    return value


def video_config(
    src: str,
    *,
    title: str | None = None,
    subtitle: str | None = None,
    chips: list[str] | None = None,
    fps: float | None = None,
    width: int | None = None,
    height: int | None = None,
    audio: bool = False,
    loop: bool = True,
    poster: str | None = None,
    filename: str | None = None,
) -> dict[str, Any]:
    """A config for the page to play a video.

    `src` is the video, at an http or https URL the user's browser can reach; name its
    origin in the resource's `_meta` with `resource_meta`. `poster` is a picture shown
    before it plays.

    `title` and `subtitle` go under the video, `chips` (a few short labels, such as the
    length and the size) over its top. `fps` lets the user step frame by frame and see
    the frame number. `width` and `height` give the page the video's shape before it
    loads. `audio` says the video has sound: only then is there a sound button (a
    browser cannot tell). `loop` (on by default) starts the video again at its end.
    `filename` is the name offered on download (default: the last part of the URL).
    """
    _web_url(src, "src")
    config: dict[str, Any] = {"version": 1, "kind": "video", "src": src}
    if poster is not None:
        config["poster"] = _web_url(poster, "poster")
    for key, value in (("title", title), ("subtitle", subtitle), ("filename", filename)):
        if value is not None and not isinstance(value, str):
            raise ValueError(f"{key} must be text")
        if value and value.strip():
            config[key] = value.strip()
    if chips:
        if any(not isinstance(chip, str) for chip in chips):
            raise ValueError("chips must be text")
        kept = [chip.strip() for chip in chips if chip.strip()]
        if len(kept) > CHIPS_MAX:
            raise ValueError(f"at most {CHIPS_MAX} chips")
        if kept:
            config["chips"] = kept
    if _positive(fps, "fps", 1000) is not None:
        config["fps"] = fps
    if (width is None) != (height is None):
        raise ValueError("give width and height together")
    if width is not None and height is not None:
        _positive(width, "width", 100_000)
        _positive(height, "height", 100_000)
        config["width"], config["height"] = width, height
    if audio:
        config["audio"] = True
    if not loop:
        config["loop"] = False
    return config


def tool_result(config: dict[str, Any], **told: Any) -> tuple[str, dict[str, Any]]:
    """The two halves of the answer of the tool that opens the page: the JSON text of
    its result and its `_meta`.

    The config goes in `_meta` only, which a chat program shows the page and not the
    language model. The text is `told` (a `message`, an id), for the model to read.
    Not `structuredContent`: some chat programs hand that to the model as well.
    """
    return json.dumps(told, ensure_ascii=False), {CONFIG_KEY: config}
