"""A small MCP server that uses mcp-media, to try the page in a chat program and to copy
from. It plays the videos of a web folder: a URL that lists nothing, under which the
videos are, such as a bucket or `python -m http.server`.

    pip install "mcp>=2" ./python
    python examples/server.py https://media.example/clips/          # stdio
    python examples/server.py https://media.example/clips/ --http   # streamable HTTP

The assistant calls `play_video(name)`; the chat program shows the page, which plays
`<folder URL><name>`. The folder's origin is named in the page resource's `_meta`, so
that a chat program that follows MCP Apps lets the page load from it.
"""
from __future__ import annotations

import sys
from urllib.parse import quote

from mcp.server.mcpserver import MCPServer
from mcp.types import CallToolResult, TextContent

import mcp_media

args = [arg for arg in sys.argv[1:] if not arg.startswith("-")]
FOLDER = (args[0] if args else "http://localhost:8000/").rstrip("/") + "/"
URI = "ui://mcp-media/media"

mcp = MCPServer("mcp-media-example")


@mcp.resource(URI, name="media", title="Video player", mime_type=mcp_media.RESOURCE_MIME,
              meta=mcp_media.resource_meta([FOLDER]))
def media_page() -> str:
    return mcp_media.page()


@mcp.tool(meta={"ui": {"resourceUri": URI}, "ui/resourceUri": URI}, structured_output=False)
def play_video(name: str, fps: float | None = None) -> CallToolResult:
    """Play a video of the folder in the chat. `name` is its file name, such as
    `clip.mp4`; give `fps` when you know it, for stepping frame by frame."""
    if not name or "/" in name or "\\" in name or name.startswith("."):
        return CallToolResult(is_error=True, content=[TextContent(type="text", text="give a file name only")])
    config = mcp_media.video_config(FOLDER + quote(name), title=name, fps=fps)
    text, meta = mcp_media.tool_result(config, message="The video is on screen, with a player.")
    return CallToolResult(content=[TextContent(type="text", text=text)], meta=meta)


if __name__ == "__main__":
    if "--http" in sys.argv:
        mcp.run(transport="streamable-http")
    else:
        mcp.run()
