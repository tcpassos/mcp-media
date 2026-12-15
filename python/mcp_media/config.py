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


#: Fewest and most pictures a comparison shows.
COMPARE_MIN, COMPARE_MAX = 2, 4
#: How a comparison opens, and what is seen through transparent parts of a picture.
COMPARE_MODES = ("slider", "side", "blink", "grid")
BACKGROUNDS = ("checker", "dark", "light")
_LABEL_LENGTH, _META_LENGTH = 60, 40


def _text(value: str | None, field: str, most: int) -> str | None:
    if value is None:
        return None
    if not isinstance(value, str):
        raise ValueError(f"{field} must be text")
    value = value.strip()
    if len(value) > most:
        raise ValueError(f"{field} is longer than {most} characters")
    return value or None


def compare_image(
    src: str,
    label: str | None = None,
    *,
    meta: str | None = None,
    width: int | None = None,
    height: int | None = None,
    filename: str | None = None,
) -> dict[str, Any]:
    """One picture of a comparison, for `compare_config`.

    `src` is the picture, at an http or https URL the user's browser can reach (name its
    origin with `resource_meta`). `label` tells it from the others ("Original",
    "Seed 42"); the page also numbers every picture, so the user can answer "the 2" in
    the chat. `meta` is a short, quieter text beside the label, such as the size.
    `width` and `height` give the page its shape before it loads. `filename` is the name
    offered on download.
    """
    _web_url(src, "src")
    image: dict[str, Any] = {"kind": "image", "src": src}
    for key, value, most in (("label", label, _LABEL_LENGTH), ("meta", meta, _META_LENGTH), ("filename", filename, 200)):
        kept = _text(value, key, most)
        if kept:
            image[key] = kept
    if (width is None) != (height is None):
        raise ValueError("give width and height together")
    if width is not None and height is not None:
        _positive(width, "width", 100_000)
        _positive(height, "height", 100_000)
        image["width"], image["height"] = width, height
    return image


def compare_config(
    images: list[dict[str, Any]],
    *,
    title: str | None = None,
    subtitle: str | None = None,
    mode: str | None = None,
    background: str = "checker",
) -> dict[str, Any]:
    """A config for the page to compare two to four pictures, each made with
    `compare_image`: one zoom and one centre for all of them, so the same spot is seen
    in each.

    `mode` is how it opens: `slider` (one picture over the other, with a bar to drag;
    the default for two), `side` (side by side), `blink` (one at a time, swapped with a
    click) or `grid` (the default, and the only one, for three or four). `background`
    is what shows through transparent parts: `checker` (default), `dark` or `light`.

    The page only shows the pictures. Which one the user keeps, they say in the chat;
    tell the model in the tool's text which picture each number is.
    """
    if not isinstance(images, (list, tuple)) or not COMPARE_MIN <= len(images) <= COMPARE_MAX:
        raise ValueError(f"give {COMPARE_MIN} to {COMPARE_MAX} pictures")
    for index, image in enumerate(images):
        if not isinstance(image, dict) or image.get("kind") != "image":
            raise ValueError(f"images[{index}] must come from compare_image")
    count = len(images)
    if mode is None:
        mode = "slider" if count == 2 else "grid"
    if mode not in COMPARE_MODES:
        raise ValueError(f"mode must be one of {', '.join(COMPARE_MODES)}")
    if (mode == "grid") != (count > 2):
        raise ValueError("two pictures open in slider, side or blink; three or four in grid")
    if background not in BACKGROUNDS:
        raise ValueError(f"background must be one of {', '.join(BACKGROUNDS)}")
    config: dict[str, Any] = {"version": 1, "kind": "compare", "items": [dict(image) for image in images], "mode": mode}
    if background != "checker":
        config["background"] = background
    for key, value in (("title", title), ("subtitle", subtitle)):
        kept = _text(value, key, 200)
        if kept:
            config[key] = kept
    return config


def tool_result(config: dict[str, Any], **told: Any) -> tuple[str, dict[str, Any]]:
    """The two halves of the answer of the tool that opens the page: the JSON text of
    its result and its `_meta`.

    The config goes in `_meta` only, which a chat program shows the page and not the
    language model. The text is `told` (a `message`, an id), for the model to read.
    Not `structuredContent`: some chat programs hand that to the model as well.
    """
    return json.dumps(told, ensure_ascii=False), {CONFIG_KEY: config}
