"""The example server, driven over stdio the way a chat program drives it."""
import asyncio
import json
import sys
from pathlib import Path

import pytest

pytest.importorskip("mcp")
from mcp import ClientSession, StdioServerParameters  # noqa: E402
from mcp.client.stdio import stdio_client  # noqa: E402

EXAMPLE = Path(__file__).resolve().parents[2] / "examples" / "server.py"


def run(body):
    async def main():
        params = StdioServerParameters(command=sys.executable, args=[str(EXAMPLE), "https://media.example/clips"])
        async with stdio_client(params) as (read, write), ClientSession(read, write) as session:
            await session.initialize()
            return await body(session)
    return asyncio.run(main())


def test_play_video_opens_the_page_with_the_video():
    async def body(session):
        tools = {tool.name: tool for tool in (await session.list_tools()).tools}
        assert tools["play_video"].meta["ui"]["resourceUri"] == "ui://mcp-media/media"
        opened = await session.call_tool("play_video", {"name": "a clip.mp4", "fps": 16})
        assert not opened.is_error
        config = opened.meta["mcp-media"]
        assert config["src"] == "https://media.example/clips/a%20clip.mp4" and config["fps"] == 16
        assert "src" not in json.loads(opened.content[0].text)
        page = await session.read_resource("ui://mcp-media/media")
        content = page.contents[0]
        assert content.mime_type == "text/html;profile=mcp-app"
        assert content.text.lstrip().lower().startswith("<!doctype html>")
        listed = {r.uri: r for r in (await session.list_resources()).resources}
        csp = {"resourceDomains": ["https://media.example"]}
        assert listed["ui://mcp-media/media"].meta["ui"]["csp"] == csp
        assert content.meta["ui"]["csp"] == csp
    run(body)


def test_a_path_is_refused():
    async def body(session):
        assert (await session.call_tool("play_video", {"name": "../x.mp4"})).is_error
    run(body)
