import { McpAppHost } from "./host/mcpAppHost.js";
import { findDom } from "./ui/dom.js";
import { Player } from "./ui/player.js";

declare const __VERSION__: string;

void new Player(new McpAppHost({ name: "mcp-media", version: __VERSION__ }), findDom()).start();
