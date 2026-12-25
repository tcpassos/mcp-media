"""What the server tells the page: see `schema/config.schema.json`."""
from __future__ import annotations

import base64
from collections.abc import Mapping
import json
import re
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


#: Most texts of one picture or video, and the longest text the page shows.
DETAILS_MAX = 3
DETAIL_TEXT_MAX = 16_000
#: Most named values of one detail, and the longest value and second value the page shows.
DETAIL_FIELDS_MAX = 40
DETAIL_FIELD_VALUE_MAX = 300
DETAIL_FIELD_ASIDE_MAX = 40


#: A short text, or the same text by language tag: {"en": "Prompt", "pt-BR": "Prompt"}.
Words = str | Mapping[str, str]


def detail(text: str, title: Words | None = None, *, note: Words | None = None,
           note_title: Words | None = None) -> dict[str, Any]:
    """A text that goes with a picture or a video, for their `details`: shown only when
    the user asks, behind one button, in a panel over the picture with a tab per text and
    a copy button. It can be anything (a long caption, the words a picture was made from,
    notes): the page knows nothing of what it is. `title` names it on the button and its
    tab ("Caption", "Prompt"), in the user's language; without it the page says "Details".
    `note` is a short mark beside the title (where the text comes from), and `note_title`
    what it means, shown on hover. Each of the three is one text, or the same text by
    language tag (`{"en": "Prompt", "pt-BR": "Prompt"}`) when the server does not know the
    user's language: the page shows the one of its own, else English, else the first.

    A text longer than the page shows is cut here, and the page says how long it was.
    """
    if not isinstance(text, str):
        raise ValueError("text must be text")
    full = text.replace("\r\n", "\n").strip()
    if not full:
        raise ValueError("text is empty")
    entry: dict[str, Any] = {"text": full[:DETAIL_TEXT_MAX]}
    if len(full) > DETAIL_TEXT_MAX:
        entry["length"] = len(full)
    for key, value, most in (("title", title, 40), ("note", note, 40), ("note_title", note_title, 200)):
        if value is None:
            continue
        words = _words(value, key, most)
        if words:
            entry[key] = words
    return entry


def detail_fields(fields: list[tuple[Words, str] | tuple[Words, str, str | None]],
                  title: Words | None = None, *, note: Words | None = None,
                  note_title: Words | None = None) -> dict[str, Any]:
    """A detail made of named values in place of a text: the settings a picture was made
    with ("Seed", "42"), shown as a list of name and value, one to a line. Each field is
    (label, value) or (label, value, aside): `label` is a short name, one text or the same
    text by language tag as `title`; `value` is a short text; `aside` a quieter second
    value beside it (a weight, a unit). The copy button writes them one to a line, in the
    user's language. `title`, `note` and `note_title` are as in `detail`.

    At most `DETAIL_FIELDS_MAX` fields; a longer value is cut.
    """
    if not isinstance(fields, (list, tuple)) or not fields:
        raise ValueError("fields must be a list of (label, value)")
    if len(fields) > DETAIL_FIELDS_MAX:
        raise ValueError(f"give at most {DETAIL_FIELDS_MAX} fields")
    rows: list[dict[str, Any]] = []
    for index, field in enumerate(fields):
        if not isinstance(field, (list, tuple)) or len(field) not in (2, 3):
            raise ValueError(f"fields[{index}] must be (label, value) or (label, value, aside)")
        label, value = field[0], field[1]
        aside = field[2] if len(field) == 3 else None
        if not isinstance(value, str) or (aside is not None and not isinstance(aside, str)):
            raise ValueError(f"fields[{index}]: value and aside must be text")
        words = _words(label, f"fields[{index}] label", 40)
        shown = " ".join(value.split())[:DETAIL_FIELD_VALUE_MAX]
        if not words or not shown:
            raise ValueError(f"fields[{index}] needs a label and a value")
        row: dict[str, Any] = {"label": words, "value": shown}
        if aside and aside.strip():
            row["aside"] = " ".join(aside.split())[:DETAIL_FIELD_ASIDE_MAX]
        rows.append(row)
    entry: dict[str, Any] = {"fields": rows}
    for key, value, most in (("title", title, 40), ("note", note, 40), ("note_title", note_title, 200)):
        if value is None:
            continue
        words = _words(value, key, most)
        if words:
            entry[key] = words
    return entry


def _words(value: Words, key: str, most: int) -> str | dict[str, str] | None:
    if isinstance(value, str):
        return value.strip()[:most] or None
    if not isinstance(value, Mapping):
        raise ValueError(f"{key} must be text, or text by language tag")
    out = {}
    for tag, words in value.items():
        if not isinstance(tag, str) or not tag.strip() or not isinstance(words, str):
            raise ValueError(f"{key} must be text, or text by language tag")
        if words.strip():
            out[tag.strip()] = words.strip()[:most]
    if len(out) > 16:
        raise ValueError(f"{key} has more than 16 languages")
    return out or None


def _details(details: list[dict[str, Any]] | None) -> list[dict[str, Any]] | None:
    if not details:
        return None
    if not isinstance(details, (list, tuple)) or len(details) > DETAILS_MAX:
        raise ValueError(f"give at most {DETAILS_MAX} details")
    for index, entry in enumerate(details):
        if not isinstance(entry, dict) or not (isinstance(entry.get("text"), str)
                                               or isinstance(entry.get("fields"), list)):
            raise ValueError(f"details[{index}] must come from detail or detail_fields")
    return [dict(entry) for entry in details]


def _words_around(config: dict[str, Any], title: str | None, subtitle: str | None,
                  filename: str | None, chips: list[str] | None) -> None:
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
    download: str | None = None,
    filename: str | None = None,
    details: list[dict[str, Any]] | None = None,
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
    `download` is where the same file is served to be saved, with `Content-Disposition:
    attachment`: some chat programs only open the link they are given to download, and a
    browser plays a video it opens (default: `src`).
    `filename` is the name offered on download (default: the last part of the URL).
    `details` are texts the user can open over the video, each made with `detail`.
    """
    _web_url(src, "src")
    config: dict[str, Any] = {"version": 1, "kind": "video", "src": src}
    if poster is not None:
        config["poster"] = _web_url(poster, "poster")
    if download is not None:
        config["download"] = _web_url(download, "download")
    _words_around(config, title, subtitle, filename, chips)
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
    kept_details = _details(details)
    if kept_details:
        config["details"] = kept_details
    return config


#: The types an audio may have when it is sent whole.
_AUDIO_TYPES = {"audio/flac", "audio/mpeg", "audio/ogg", "audio/wav"}
_AUDIO = re.compile(r"^data:audio/(flac|mpeg|ogg|wav);base64,[A-Za-z0-9+/]+={0,2}$")


def audio_config(
    src: str | None = None,
    *,
    full: str | None = None,
    title: str | None = None,
    subtitle: str | None = None,
    chips: list[str] | None = None,
    loop: bool = False,
    download: str | None = None,
    filename: str | None = None,
    details: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """A config for the page to play an audio: the controls of a video in a low card, in
    the chat's colours, with no picture.

    `src` is the audio, at an http or https URL the user's browser can reach (name its
    origin with `resource_meta`). A server with no such address gives `full` instead: the
    whole file, from `full_url`, sent in the tool result and kept with the conversation,
    so for short audio only. An audio with `full` alone cannot be downloaded or opened
    from the page: give the model the path in the tool's text.

    Not looped unless `loop` says so. The rest is as in `video_config`; `download` goes
    with `src`.
    """
    if src is None and full is None:
        raise ValueError("give src or full")
    config: dict[str, Any] = {"version": 1, "kind": "audio"}
    if src is not None:
        config["src"] = _web_url(src, "src")
    if full is not None:
        if not isinstance(full, str) or len(full) > FULL_MAX or not _AUDIO.fullmatch(full):
            raise ValueError("full must be a data: URL of a FLAC, MP3, Ogg or WAV: use full_url")
        config["full"] = full
    if download is not None:
        if src is None:
            raise ValueError("download goes with src")
        config["download"] = _web_url(download, "download")
    _words_around(config, title, subtitle, filename, chips)
    if loop:
        config["loop"] = True
    kept_details = _details(details)
    if kept_details:
        config["details"] = kept_details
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


#: Most pictures in a gallery; the longest `thumb`, in characters (about 64 KB of picture).
GALLERY_MAX = 24
THUMB_MAX = 90_000
#: The longest `full`, in characters (about 6 MB of picture or audio).
FULL_MAX = 8_400_000
_THUMB_TYPES = {"image/png", "image/jpeg", "image/webp"}
_THUMB = re.compile(r"^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$")


def full_url(data: bytes, mime_type: str) -> str:
    """A `data:` URL of a whole file, for `full`: a picture (PNG, JPEG or WebP) or an
    audio (FLAC, MP3, Ogg or WAV), at most `FULL_MAX` characters."""
    if mime_type not in _THUMB_TYPES | _AUDIO_TYPES:
        raise ValueError(f"a full file is one of {', '.join(sorted(_THUMB_TYPES | _AUDIO_TYPES))}")
    url = f"data:{mime_type};base64,{base64.b64encode(data).decode('ascii')}"
    if len(url) > FULL_MAX:
        raise ValueError(f"a full file is at most {FULL_MAX} characters as a data: URL")
    return url


def data_url(data: bytes, mime_type: str) -> str:
    """A `data:` URL of a small picture, for `thumb`: PNG, JPEG or WebP, at most about
    64 KB. Make it small (a long side of 320 pixels or so): it travels in the tool
    result, once per picture."""
    if mime_type not in _THUMB_TYPES:
        raise ValueError(f"a thumb is one of {', '.join(sorted(_THUMB_TYPES))}")
    url = f"data:{mime_type};base64,{base64.b64encode(data).decode('ascii')}"
    if len(url) > THUMB_MAX:
        raise ValueError(f"a thumb is at most {THUMB_MAX} characters as a data: URL; make it smaller")
    return url


def compare_image(
    src: str | None = None,
    label: str | None = None,
    *,
    resource: str | None = None,
    thumb: str | None = None,
    full: str | None = None,
    meta: str | None = None,
    width: int | None = None,
    height: int | None = None,
    download: str | None = None,
    filename: str | None = None,
    details: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """One picture of a comparison or a gallery, for `compare_config` and `gallery_config`.

    `src` is the picture, at an http or https URL the user's browser can reach (name its
    origin with `resource_meta`). A server with no such address (one on the user's
    computer) gives `resource` instead: the URI of one of its own resources, which the
    page reads through the chat program (`resources/read`) and which must answer with
    the picture's bytes (`blob`) and an image `mimeType`. `thumb` is a small copy, from
    `data_url`, shown at once and in a gallery's grid; with `resource`, give one.

    `full` is the whole picture, sent in the tool result (from `full_url`): shown at once
    in any chat program, also one that lets the page neither read resources nor call
    tools. It makes the result large and is kept with the conversation, so give it to
    as many pictures as a total you choose allows (the others may go with `thumb` alone,
    shown reduced); with `resource` too, the page may replace it with the file.

    `label` tells it from the others ("Original", "Seed 42"); the page also numbers every
    picture, so the user can answer "the 2" in the chat. `meta` is a short, quieter text
    beside the label, such as the size. `width` and `height` give the page its shape
    before it loads. `download` is where the file of `src` is served to be saved, with
    `Content-Disposition: attachment` (see `video_config`; default: `src`).
    `filename` is the name offered on download, or shown when the
    picture came as bytes. `details` are texts the user can open over the picture, each
    made with `detail` (in a comparison, those of every picture on screen).
    """
    if src is None and resource is None and full is None and thumb is None:
        raise ValueError("give src, resource, full or thumb")
    image: dict[str, Any] = {"kind": "image"}
    if src is not None:
        image["src"] = _web_url(src, "src")
    if download is not None:
        if src is None:
            raise ValueError("download goes with src")
        image["download"] = _web_url(download, "download")
    if resource is not None:
        if not isinstance(resource, str) or not re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*:", resource) or len(resource) > 2048:
            raise ValueError("resource must be a URI")
        image["resource"] = resource
    if full is not None:
        if not isinstance(full, str) or len(full) > FULL_MAX or not _THUMB.fullmatch(full):
            raise ValueError("full must be a data: URL of a PNG, JPEG or WebP: use full_url")
        image["full"] = full
    if thumb is not None:
        if not isinstance(thumb, str) or len(thumb) > THUMB_MAX or not _THUMB.fullmatch(thumb):
            raise ValueError("thumb must be a data: URL of a PNG, JPEG or WebP: use data_url")
        image["thumb"] = thumb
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
    kept_details = _details(details)
    if kept_details:
        image["details"] = kept_details
    return image


#: Another name for `compare_image`, for a gallery.
gallery_image = compare_image


def gallery_config(
    images: list[dict[str, Any]],
    *,
    title: str | None = None,
    subtitle: str | None = None,
    background: str = "checker",
) -> dict[str, Any]:
    """A config for the page to show one picture large, or up to 24 as a grid: a click
    opens one large, with zoom and the arrows to the next. To put some of them side by
    side, send a `compare_config` instead. Each picture comes from `gallery_image`.

    The page numbers the pictures from 1: tell the model in the tool's text which
    picture each number is, as for a comparison.
    """
    if not isinstance(images, (list, tuple)) or not 1 <= len(images) <= GALLERY_MAX:
        raise ValueError(f"give 1 to {GALLERY_MAX} pictures")
    for index, image in enumerate(images):
        if not isinstance(image, dict) or image.get("kind") != "image":
            raise ValueError(f"images[{index}] must come from gallery_image")
    if background not in BACKGROUNDS:
        raise ValueError(f"background must be one of {', '.join(BACKGROUNDS)}")
    config: dict[str, Any] = {"version": 1, "kind": "gallery", "items": [dict(image) for image in images]}
    if background != "checker":
        config["background"] = background
    for key, value in (("title", title), ("subtitle", subtitle)):
        kept = _text(value, key, 200)
        if kept:
            config[key] = kept
    return config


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

    `mode` is how it opens: `slider` (one picture over the other, with a bar to drag),
    `side` (side by side), `blink` (one at a time, swapped with a click) or `grid` (the
    only one for three or four). Without it, two pictures open side by side where that
    shows them about as large as the slider would, as tall ones in a wide chat, and
    otherwise on the slider. `background`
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
    if mode is None and count > 2:
        mode = "grid"
    if mode is not None and mode not in COMPARE_MODES:
        raise ValueError(f"mode must be one of {', '.join(COMPARE_MODES)}")
    if (mode == "grid") != (count > 2):
        raise ValueError("two pictures open in slider, side or blink; three or four in grid")
    if background not in BACKGROUNDS:
        raise ValueError(f"background must be one of {', '.join(BACKGROUNDS)}")
    config: dict[str, Any] = {"version": 1, "kind": "compare", "items": [dict(image) for image in images]}
    if mode is not None:
        config["mode"] = mode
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
