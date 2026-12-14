"""mcp-media for a Python MCP server: the page and the config it reads.

    import mcp_media

    @mcp.resource("ui://my-server/media", mime_type=mcp_media.RESOURCE_MIME,
                  meta=mcp_media.resource_meta(["https://media.example"]))
    def media_page() -> str:
        return mcp_media.page()

Answer the tool that opens it with `tool_result(video_config(...))`.
"""
from mcp_media.config import CHIPS_MAX, CONFIG_KEY, tool_result, video_config
from mcp_media.page import RESOURCE_MIME, origin, page, resource_meta

__version__ = "0.1.0"

__all__ = ["CHIPS_MAX", "CONFIG_KEY", "RESOURCE_MIME", "origin", "page", "resource_meta", "tool_result",
           "video_config"]
