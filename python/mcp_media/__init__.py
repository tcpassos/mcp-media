"""mcp-media for a Python MCP server: the page and the config it reads.

    import mcp_media

    @mcp.resource("ui://my-server/media", mime_type=mcp_media.RESOURCE_MIME,
                  meta=mcp_media.resource_meta(["https://media.example"]))
    def media_page() -> str:
        return mcp_media.page()

Answer the tool that opens it with `tool_result(video_config(...))` to play a video,
`tool_result(audio_config(...))` to play an audio,
`tool_result(compare_config([compare_image(...), ...]))` to compare pictures, or
`tool_result(gallery_config([gallery_image(...), ...]))` to show one picture or a grid.
Another page of the server can show the same details panel with `details_script()`.
"""
from mcp_media.config import (BACKGROUNDS, CHIPS_MAX, COMPARE_MAX, COMPARE_MIN, COMPARE_MODES, CONFIG_KEY, DETAIL_FIELDS_MAX,
                              DETAIL_TEXT_MAX, DETAILS_MAX, FULL_MAX, GALLERY_MAX, THUMB_MAX, audio_config, compare_config, compare_image, data_url,
                              detail, detail_fields, full_url, gallery_config, gallery_image, tool_result, video_config)
from mcp_media.page import RESOURCE_MIME, details_script, origin, page, resource_meta

__version__ = "0.11.0"

__all__ = ["BACKGROUNDS", "CHIPS_MAX", "COMPARE_MAX", "COMPARE_MIN", "COMPARE_MODES", "CONFIG_KEY", "DETAIL_FIELDS_MAX",
           "DETAIL_TEXT_MAX", "DETAILS_MAX", "FULL_MAX", "GALLERY_MAX", "RESOURCE_MIME", "THUMB_MAX", "audio_config", "compare_config", "compare_image",
           "data_url", "detail", "detail_fields", "details_script", "full_url", "gallery_config", "gallery_image",
           "origin", "page", "resource_meta", "tool_result", "video_config"]
