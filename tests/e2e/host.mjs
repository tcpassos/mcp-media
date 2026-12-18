// A stand-in for a chat program: it frames the built page and answers the MCP Apps
// messages the page sends, recording them for the test to read. `options.sandbox` frames
// the page as a chat program does, with no origin of its own; `options.csp` is the
// policy such a frame gives the page.
export function hostHtml(pageHtml, options) {
  if (options.csp) pageHtml = pageHtml.replace("<head>", `<head><meta http-equiv="Content-Security-Policy" content="${options.csp}">`);
  const script = `
    const options = ${JSON.stringify(options)};
    const frame = document.getElementById("app");
    window.calls = []; window.mode = "inline"; window.sizes = [];
    const send = (message) => frame.contentWindow.postMessage({ jsonrpc: "2.0", ...message }, "*");
    window.changeContext = (params) => send({ method: "ui/notifications/host-context-changed", params });
    window.sendResult = (result) => send({ method: "ui/notifications/tool-result", params: result });
    window.addEventListener("message", (event) => {
      const msg = event.data;
      if (!msg || !msg.method) return;
      window.calls.push({ method: msg.method, params: msg.params });
      const answer = (result) => send({ id: msg.id, result });
      if (msg.method === "ui/initialize") {
        answer({ hostCapabilities: options.capabilities || {}, hostContext: { displayMode: "inline", availableDisplayModes: options.modes || ["inline"], ...(options.context || {}) } });
      } else if (msg.method === "ui/notifications/initialized") {
        if (options.toolResult) send({ method: "ui/notifications/tool-result", params: options.toolResult });
      } else if (msg.method === "ui/request-display-mode") {
        window.mode = msg.params.mode;
        frame.className = msg.params.mode;
        answer({ mode: msg.params.mode });
        window.changeContext({ displayMode: msg.params.mode });
      } else if (msg.method === "ui/notifications/size-changed") {
        window.sizes.push(msg.params);
        if (window.mode === "inline") frame.style.height = msg.params.height + "px";
      } else if (msg.method === "resources/read") {
        if (options.ignoreReads) return;
        // As the Code tab of the Claude app does: no resource but the page's own.
        if (options.refuseReads) return send({ id: msg.id, error: { code: -32603, message: "Resource unavailable: read_failed" } });
        const found = (options.resources || {})[msg.params.uri];
        if (found) answer({ contents: [{ uri: msg.params.uri, ...found }] });
        else send({ id: msg.id, error: { code: -32002, message: "no such resource" } });
      } else if (msg.method === "tools/call" && options.pictureTool && msg.params.name === options.pictureTool) {
        const found = (options.resources || {})[msg.params.arguments.uri];
        answer(found ? { content: [{ type: "image", data: found.blob, mimeType: found.mimeType }] }
                     : { isError: true, content: [{ type: "text", text: "no such picture" }] });
      } else if (msg.id !== undefined) {
        answer({});
      }
    });
    frame.srcdoc = ${JSON.stringify(pageHtml).replaceAll("</", "<\\/")};
  `;
  return `<!doctype html><html><body style="margin:0;background:#1f2937">
    <style>#app{width:${options.width ?? 700}px;height:300px;border:0;display:block}
           #app.fullscreen{position:fixed;inset:0;width:100vw;height:100vh !important}</style>
    <iframe id="app"${options.sandbox ? ' sandbox="allow-scripts"' : ""}></iframe><script>${script}</script></body></html>`;
}
