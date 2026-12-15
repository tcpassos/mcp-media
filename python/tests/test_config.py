import json

import pytest

import mcp_media


def test_a_video_config_has_only_what_was_given():
    config = mcp_media.video_config("https://pod.example/media/a.mp4?sig=1")
    assert config == {"version": 1, "kind": "video", "src": "https://pod.example/media/a.mp4?sig=1"}


def test_a_full_config():
    config = mcp_media.video_config(
        "https://pod.example/a.mp4", title=" Wan 2.2 ", subtitle="seed 1", chips=["5.1 s", " ", "832 × 480"],
        fps=16, width=832, height=480, audio=True, loop=False, poster="https://pod.example/a.jpg",
        filename="clip.mp4")
    assert config["title"] == "Wan 2.2" and config["chips"] == ["5.1 s", "832 × 480"]
    assert (config["fps"], config["width"], config["height"]) == (16, 832, 480)
    assert config["audio"] is True and config["loop"] is False
    assert config["poster"] == "https://pod.example/a.jpg" and config["filename"] == "clip.mp4"


@pytest.mark.parametrize("src", ["javascript:alert(1)", "file:///x.mp4", "/media/a.mp4", "data:video/mp4;base64,AA"])
def test_only_web_urls(src):
    with pytest.raises(ValueError):
        mcp_media.video_config(src)
    with pytest.raises(ValueError):
        mcp_media.video_config("https://a.example/v.mp4", poster=src)


@pytest.mark.parametrize("bad", [{"fps": 0}, {"fps": -1}, {"fps": True}, {"fps": 1001},
                                 {"width": 200_000, "height": 10}, {"width": 10}, {"width": 0, "height": 5},
                                 {"chips": ["a"] * 7}, {"chips": [1]}, {"title": 3}])
def test_mistakes_show_here(bad):
    with pytest.raises(ValueError):
        mcp_media.video_config("https://a.example/v.mp4", **bad)


def test_the_config_goes_in_meta_and_the_text_is_what_the_model_is_told():
    config = mcp_media.video_config("https://a.example/v.mp4")
    text, meta = mcp_media.tool_result(config, message="The video is on screen.", generation_id="g1")
    assert json.loads(text) == {"message": "The video is on screen.", "generation_id": "g1"}
    assert meta == {"mcp-media": config} and "src" not in text


def test_resource_meta_keeps_origins_only():
    meta = mcp_media.resource_meta(["https://pod.example:8443/media/a.mp4?x=1", "https://pod.example:8443",
                                    "http://user:pw@other.example/"])
    assert meta == {"ui": {"csp": {"resourceDomains": ["https://pod.example:8443", "http://other.example"]}}}
    assert mcp_media.resource_meta([]) == {}
    with pytest.raises(ValueError):
        mcp_media.resource_meta(["ftp://x.example"])


def test_the_page_is_there():
    html = mcp_media.page()
    assert html.lstrip().lower().startswith("<!doctype html>") and "mcp-media" in html


def test_a_comparison_has_what_was_given_and_its_defaults():
    images = [mcp_media.compare_image("https://pod.example/a.png", " Original ", meta="320 × 320", width=320, height=320),
              mcp_media.compare_image("https://pod.example/b.png", "Upscale 2x", filename="b.png")]
    config = mcp_media.compare_config(images, title="Upscale", subtitle="4x")
    assert config == {
        "version": 1, "kind": "compare", "mode": "slider", "title": "Upscale", "subtitle": "4x", "items": [
            {"kind": "image", "src": "https://pod.example/a.png", "label": "Original", "meta": "320 × 320",
             "width": 320, "height": 320},
            {"kind": "image", "src": "https://pod.example/b.png", "label": "Upscale 2x", "filename": "b.png"}]}
    four = [mcp_media.compare_image(f"https://pod.example/{n}.png") for n in range(4)]
    assert mcp_media.compare_config(four, background="light")["mode"] == "grid"
    assert mcp_media.compare_config(four, background="light")["background"] == "light"


@pytest.mark.parametrize("bad", [{"count": 1}, {"count": 5}, {"mode": "grid"}, {"count": 3, "mode": "slider"},
                                 {"mode": "zoom"}, {"background": "pink"}])
def test_comparison_mistakes_show_here(bad):
    images = [mcp_media.compare_image(f"https://pod.example/{n}.png") for n in range(bad.pop("count", 2))]
    with pytest.raises(ValueError):
        mcp_media.compare_config(images, **bad)


@pytest.mark.parametrize("bad", [{"src": "javascript:alert(1)"}, {"label": "x" * 61}, {"meta": 3},
                                 {"width": 10}, {"width": 0, "height": 5}])
def test_picture_mistakes_show_here(bad):
    with pytest.raises(ValueError):
        mcp_media.compare_image(**{"src": "https://pod.example/a.png", **bad})
    with pytest.raises(ValueError):
        mcp_media.compare_config([{"src": "https://pod.example/a.png"}, mcp_media.compare_image("https://pod.example/b.png")])
