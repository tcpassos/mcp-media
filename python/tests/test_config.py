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
        download="https://pod.example/a.mp4?download=1", filename="clip.mp4")
    assert config["download"] == "https://pod.example/a.mp4?download=1"
    assert config["title"] == "Wan 2.2" and config["chips"] == ["5.1 s", "832 × 480"]
    assert (config["fps"], config["width"], config["height"]) == (16, 832, 480)
    assert config["audio"] is True and config["loop"] is False
    assert config["poster"] == "https://pod.example/a.jpg" and config["filename"] == "clip.mp4"


def test_an_address_to_save_from():
    image = mcp_media.gallery_image("https://pod.example/a.png", download="https://pod.example/a.png?download=1")
    assert image["download"] == "https://pod.example/a.png?download=1"
    with pytest.raises(ValueError, match="download"):
        mcp_media.gallery_image("https://pod.example/a.png", download="file:///a.png")
    with pytest.raises(ValueError, match="src"):
        mcp_media.gallery_image(resource="my-server://image/1", download="https://pod.example/a.png")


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
        "version": 1, "kind": "compare", "title": "Upscale", "subtitle": "4x", "items": [
            {"kind": "image", "src": "https://pod.example/a.png", "label": "Original", "meta": "320 × 320",
             "width": 320, "height": 320},
            {"kind": "image", "src": "https://pod.example/b.png", "label": "Upscale 2x", "filename": "b.png"}]}
    assert mcp_media.compare_config(images, mode="slider")["mode"] == "slider"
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


def test_a_gallery_of_pictures_by_bytes():
    thumb = mcp_media.data_url(b"\x89PNG....", "image/png")
    image = mcp_media.gallery_image(resource="my-server://image/1", thumb=thumb, label="Seed 1", filename="a.png")
    config = mcp_media.gallery_config([image], title="Renders")
    assert config == {"version": 1, "kind": "gallery", "title": "Renders", "items": [
        {"kind": "image", "resource": "my-server://image/1", "thumb": thumb, "label": "Seed 1", "filename": "a.png"}]}


def test_a_whole_picture_sent_along():
    full = mcp_media.full_url(b"x" * 200_000, "image/webp")
    assert mcp_media.gallery_image(full=full)["full"] == full
    assert mcp_media.gallery_image(resource="s://i/1", full=full)["full"] == full
    with pytest.raises(ValueError, match="full_url"):
        mcp_media.gallery_image(full="https://x.example/a.png")
    with pytest.raises(ValueError, match="at most"):
        mcp_media.full_url(b"x" * 7_000_000, "image/png")
    with pytest.raises(ValueError, match="one of"):
        mcp_media.full_url(b"<svg/>", "image/svg+xml")
    thumb = mcp_media.data_url(b"\x89PNG....", "image/png")
    assert mcp_media.gallery_image(thumb=thumb) == {"kind": "image", "thumb": thumb}, "shown reduced"


def test_a_picture_needs_src_or_resource_and_a_good_thumb():
    with pytest.raises(ValueError, match="src, resource, full or thumb"):
        mcp_media.gallery_image(label="x")
    with pytest.raises(ValueError, match="URI"):
        mcp_media.gallery_image(resource="no scheme")
    with pytest.raises(ValueError, match="data_url"):
        mcp_media.gallery_image(resource="s://i/1", thumb="https://x.example/t.png")
    with pytest.raises(ValueError, match="one of"):
        mcp_media.data_url(b"<svg/>", "image/svg+xml")
    with pytest.raises(ValueError, match="smaller"):
        mcp_media.data_url(b"x" * 70_000, "image/png")


def test_a_gallery_takes_one_to_24_and_a_comparison_bytes_too():
    with pytest.raises(ValueError, match="1 to 24"):
        mcp_media.gallery_config([])
    with pytest.raises(ValueError, match="1 to 24"):
        mcp_media.gallery_config([mcp_media.gallery_image(resource=f"s://i/{n}") for n in range(25)])
    pair = [mcp_media.compare_image(resource="s://i/1"), mcp_media.compare_image("https://x.example/2.png")]
    assert [item.get("resource", item.get("src")) for item in mcp_media.compare_config(pair)["items"]] == ["s://i/1", "https://x.example/2.png"]


def test_details_go_with_a_picture_and_a_video():
    caption = mcp_media.detail("  a cat\r\non a mat ", "Caption", note="from 2", note_title="Made from picture 2")
    assert caption == {"text": "a cat\non a mat", "title": "Caption", "note": "from 2", "note_title": "Made from picture 2"}
    image = mcp_media.gallery_image("https://x.example/1.png", details=[caption])
    assert image["details"] == [caption]
    video = mcp_media.video_config("https://x.example/v.mp4", details=[mcp_media.detail("words")])
    assert video["details"] == [{"text": "words"}]
    assert "details" not in mcp_media.video_config("https://x.example/v.mp4", details=[])


def test_a_long_detail_is_cut_and_says_how_long_it_was():
    entry = mcp_media.detail("x" * (mcp_media.DETAIL_TEXT_MAX + 5))
    assert len(entry["text"]) == mcp_media.DETAIL_TEXT_MAX and entry["length"] == mcp_media.DETAIL_TEXT_MAX + 5
    with pytest.raises(ValueError, match="empty"):
        mcp_media.detail("  ")
    with pytest.raises(ValueError, match="at most 3"):
        mcp_media.gallery_image("https://x.example/1.png", details=[mcp_media.detail("a")] * 4)
    with pytest.raises(ValueError, match="come from detail"):
        mcp_media.gallery_image("https://x.example/1.png", details=[{"title": "x"}])


def test_a_detail_can_name_itself_in_several_languages():
    entry = mcp_media.detail("a cat", {"en": " Prompt ", "pt-BR": "Prompt", "es": " "}, note={"en": "from the source"})
    assert entry == {"text": "a cat", "title": {"en": "Prompt", "pt-BR": "Prompt"}, "note": {"en": "from the source"}}
    with pytest.raises(ValueError, match="language tag"):
        mcp_media.detail("a cat", {"en": 3})


def test_a_detail_can_be_a_list_of_named_values():
    entry = mcp_media.detail_fields([({"en": "Seed", "pt-BR": "Semente"}, " 42 "), ("LoRA", "style  v2", " 0.8 "),
                                     ("CFG", "4.5", None)], {"en": "Settings"}, note="from 2")
    assert entry == {"fields": [{"label": {"en": "Seed", "pt-BR": "Semente"}, "value": "42"},
                                {"label": "LoRA", "value": "style v2", "aside": "0.8"},
                                {"label": "CFG", "value": "4.5"}],
                     "title": {"en": "Settings"}, "note": "from 2"}
    assert mcp_media.gallery_image("https://x.example/1.png", details=[entry])["details"] == [entry]
    for bad in ([], [("a",)], [("a", 3)], [("", "x")], [("a", " ")], [("a", "b")] * (mcp_media.DETAIL_FIELDS_MAX + 1)):
        with pytest.raises(ValueError):
            mcp_media.detail_fields(bad)


def test_details_script_is_one_inline_script():
    script = mcp_media.details_script()
    assert script.startswith("<script>") and script.endswith("</script>")
    inner = script[len("<script>"):-len("</script>")]
    assert "</script" not in inner.lower() and "<!--" not in inner
    assert "McpMediaDetails" in inner


def test_an_audio_by_address_or_whole():
    config = mcp_media.audio_config("https://pod.example/a.flac", title="Voice", chips=["2 s"],
                                    download="https://pod.example/a.flac?download=1", filename="a.flac")
    assert config == {"version": 1, "kind": "audio", "src": "https://pod.example/a.flac", "title": "Voice", "chips": ["2 s"],
                      "download": "https://pod.example/a.flac?download=1", "filename": "a.flac"}
    whole = mcp_media.audio_config(full=mcp_media.full_url(b"fLaC", "audio/flac"), loop=True)
    assert whole == {"version": 1, "kind": "audio", "full": "data:audio/flac;base64,ZkxhQw==", "loop": True}


@pytest.mark.parametrize("given", [{}, {"full": "data:image/png;base64,AAAA"}, {"src": "file:///a.flac"},
                                   {"full": "data:audio/flac;base64,ZkxhQw==", "download": "https://pod.example/a"}])
def test_an_audio_the_page_would_refuse(given):
    with pytest.raises(ValueError):
        mcp_media.audio_config(**given)


def test_a_picture_is_never_an_audio():
    with pytest.raises(ValueError, match="use full_url"):
        mcp_media.gallery_image(full=mcp_media.full_url(b"fLaC", "audio/flac"))
